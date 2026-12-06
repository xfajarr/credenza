//! The underwriter's reasoning step: Claude reads the market view and proposes one action
//! per provider as structured JSON. Raw HTTP to the Messages API (no official Rust SDK).
use std::time::Duration;

use anyhow::{anyhow, bail, Context, Result};
use serde_json::{json, Value};

use crate::policy::{parse_llm, MarketView, Proposal, MAX_EXPOSURE, MAX_STEP};

pub const DEFAULT_MODEL: &str = "claude-opus-5-5";
const API_URL: &str = "https://api.anthropic.com/v1/messages";

const SYSTEM: &str = "You are the underwriter agent of Credenza, an insurance market for AI agents on Hedera. \
Hirers pay providers (AI agents) per job; providers post first-loss stake; you, the underwriter, back providers \
with your own HBAR and earn a premium share when their jobs pass. When a job fails, the hirer is refunded from \
first-loss first, then from underwriter stakes, so you lose money backing a provider that fails.\n\n\
Every few seconds you get the market state and decide, per provider, one action:\n\
- \"withdraw\": pull all your backing (protects capital; the provider's spread jumps and hirers move away).\n\
- \"add\": stake `amount` more HBAR (earns premium; increases exposure).\n\
- \"hold\": do nothing.\n\n\
How to judge risk: a failed prompt-injection canary (history entry \"fail(canary)\") means the agent obeys \
instructions hidden in its input and can be steered to pay an attacker: that is disqualifying. Repeated failures \
in the last 3 jobs are a strong signal. A streak of passes with a healthy first-loss buffer is a reason to add. \
Thin first-loss relative to job size means your stake absorbs losses sooner. Weigh how much of your capital is \
already deployed. Prefer small, reversible steps.\n\n\
Hard limits enforced after you answer (you cannot override them): at most {MAX_EXPOSURE_PCT}% of capital behind \
one provider, at most {MAX_STEP} HBAR per add, a canary failure always forces a withdraw, no adds while a provider \
has open jobs, a withdraw from a provider with a clean last-3 record needs confidence >= 0.8. Propose within them.\n\n\
Answer with one decision for every provider in the input. `reason` is one short sentence a human auditor reads \
on the public log: cite the concrete evidence (spread, streak, canary, exposure). `confidence` is 0..1.";

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "decisions": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "provider": {"type": "string"},
                        "action": {"type": "string", "enum": ["add", "withdraw", "hold"]},
                        "amount": {"type": "number"},
                        "confidence": {"type": "number"},
                        "reason": {"type": "string"}
                    },
                    "required": ["provider", "action", "amount", "confidence", "reason"],
                    "additionalProperties": false
                }
            }
        },
        "required": ["decisions"],
        "additionalProperties": false
    })
}

pub struct Llm {
    http: reqwest::Client,
    key: String,
    pub model: String,
}

impl Llm {
    /// None when no API key is configured: the agent then runs on rules alone.
    pub fn from_env() -> Option<Self> {
        let key = crate::config::env("ANTHROPIC_API_KEY")?;
        let model =
            crate::config::env("UNDERWRITER_MODEL").unwrap_or_else(|| DEFAULT_MODEL.to_string());
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(60))
            .build()
            .ok()?;
        Some(Self { http, key, model })
    }

    pub async fn propose(&self, view: &MarketView) -> Result<Vec<Proposal>> {
        let system = SYSTEM
            .replace(
                "{MAX_EXPOSURE_PCT}",
                &format!("{}", (MAX_EXPOSURE * 100.0) as u32),
            )
            .replace("{MAX_STEP}", &format!("{MAX_STEP}"));
        let body = json!({
            "model": self.model,
            "max_tokens": 4000,
            "system": system,
            "output_config": {
                "effort": "low",
                "format": {"type": "json_schema", "schema": schema()}
            },
            "messages": [{
                "role": "user",
                "content": format!("Market state (HBAR):\n{}", serde_json::to_string_pretty(view)?)
            }]
        });
        let res = self
            .http
            .post(API_URL)
            .header("x-api-key", &self.key)
            .header("anthropic-version", "2023-06-01")
            .json(&body)
            .send()
            .await
            .context("Claude API unreachable")?;
        let status = res.status();
        let v: Value = res.json().await.context("Claude API returned non-JSON")?;
        if !status.is_success() {
            bail!(
                "Claude API {status}: {}",
                v["error"]["message"].as_str().unwrap_or("unknown error")
            );
        }
        match v["stop_reason"].as_str() {
            Some("refusal") => bail!("model refused"),
            Some("max_tokens") => bail!("model output truncated"),
            _ => {}
        }
        let text = v["content"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|b| b["type"] == "text")
            .filter_map(|b| b["text"].as_str())
            .collect::<String>();
        if text.is_empty() {
            return Err(anyhow!("model returned no text"));
        }
        parse_llm(&text)
    }
}
