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
Each provider carries `economics`, priced from the contract's rules: `est_fail_prob` (long-run, smoothed: a short \
streak after many failures is still a risky provider), `failures_first_loss_absorbs` (0 means the next failure is \
paid from YOUR stake), `premium_per_pass` and `loss_per_fail` at `stake_basis` HBAR, and `ev_per_job`. \
You decide the size of every add: there is no default step. Do not add where `ev_per_job` is negative or the \
first-loss is exhausted, whatever the streak says; size adds down when first-loss covers only one failure; \
size up (to the limit) only when the record is long and clean and first-loss is thick. Explain the numbers you used.\n\n\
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

/// Which API the reasoning step talks to.
enum Backend {
    /// Claude Messages API: api.anthropic.com (ANTHROPIC_API_KEY), or a compatible proxy
    /// (LLM_BASE_URL + LLM_API_KEY with LLM_API=anthropic).
    Anthropic {
        url: String,
        key: String,
        native: bool,
    },
    /// Any OpenAI-compatible `/chat/completions` server (LLM_BASE_URL, optional LLM_API_KEY),
    /// e.g. a self-hosted model.
    OpenAi {
        base: String,
        key: Option<String>,
        json_mode: bool,
    },
}

pub struct Llm {
    http: reqwest::Client,
    backend: Backend,
    pub model: String,
}

fn system_prompt() -> String {
    SYSTEM
        .replace(
            "{MAX_EXPOSURE_PCT}",
            &format!("{}", (MAX_EXPOSURE * 100.0) as u32),
        )
        .replace("{MAX_STEP}", &format!("{MAX_STEP}"))
}

fn user_prompt(view: &MarketView) -> Result<String> {
    let mut v = serde_json::to_value(view)?;
    if let Some(ps) = v["providers"].as_array_mut() {
        for (pj, p) in ps.iter_mut().zip(&view.providers) {
            pj["economics"] = serde_json::to_value(crate::policy::economics(p, JOB_SIZE))?;
        }
    }
    Ok(format!(
        "Market state (HBAR):\n{}",
        serde_json::to_string_pretty(&v)?
    ))
}

/// Size of one hirer job, the unit premium and losses are priced in.
const JOB_SIZE: f64 = crate::traffic::JOB_AMOUNT;

impl Llm {
    /// The underwriter's model: LLM_BASE_URL (+ LLM_API, LLM_API_KEY, UNDERWRITER_MODEL) selects a
    /// self-hosted or routed model, else ANTHROPIC_API_KEY selects Claude. None: rules only.
    pub fn from_env() -> Option<Self> {
        Self::from_prefix("LLM", "UNDERWRITER_MODEL")
    }

    /// A model from `{prefix}_BASE_URL`, `{prefix}_API` ("anthropic" or OpenAI-style),
    /// `{prefix}_API_KEY` and `model_var` (used by `bench` for a second model, prefix LLM2).
    pub fn from_prefix(prefix: &str, model_var: &str) -> Option<Self> {
        use crate::config::env;
        let var = |k: &str| env(&format!("{prefix}_{k}"));
        let (backend, default_model) = match var("BASE_URL") {
            Some(base) => {
                let base = base.trim_end_matches('/').to_string();
                let key = var("API_KEY");
                if var("API").as_deref() == Some("anthropic") {
                    let url = format!("{base}/messages");
                    (
                        Backend::Anthropic {
                            url,
                            key: key?,
                            native: false,
                        },
                        None,
                    )
                } else {
                    let json_mode = var("JSON_MODE").is_some_and(|v| v != "0");
                    (
                        Backend::OpenAi {
                            base,
                            key,
                            json_mode,
                        },
                        None,
                    )
                }
            }
            None if prefix == "LLM" => {
                let key = env("ANTHROPIC_API_KEY")?;
                (
                    Backend::Anthropic {
                        url: API_URL.into(),
                        key,
                        native: true,
                    },
                    Some(DEFAULT_MODEL),
                )
            }
            None => return None,
        };
        let model = env(model_var).or(default_model.map(String::from))?;
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(60))
            .build()
            .ok()?;
        Some(Self {
            http,
            backend,
            model,
        })
    }

    pub async fn propose(&self, view: &MarketView) -> Result<Vec<Proposal>> {
        let text = match &self.backend {
            Backend::Anthropic { url, key, native } => {
                self.anthropic(url, key, *native, view).await?
            }
            Backend::OpenAi {
                base,
                key,
                json_mode,
            } => self.openai(base, key.as_deref(), *json_mode, view).await?,
        };
        if text.trim().is_empty() {
            return Err(anyhow!("model returned no text"));
        }
        parse_llm(&text)
    }

    async fn anthropic(
        &self,
        url: &str,
        key: &str,
        native: bool,
        view: &MarketView,
    ) -> Result<String> {
        let mut body = json!({
            "model": self.model,
            "max_tokens": 4000,
            "messages": [{"role": "user", "content": user_prompt(view)?}]
        });
        if native {
            body["system"] = json!(system_prompt());
            body["output_config"] = json!({
                "effort": "low",
                "format": {"type": "json_schema", "schema": schema()}
            });
        } else {
            // A compatible proxy may not support structured outputs: schema goes in the prompt.
            body["system"] = json!(format!(
                "{}\n\nReply with only a JSON object matching this schema, no other text:\n{}",
                system_prompt(),
                schema()
            ));
        }
        let res = self
            .http
            .post(url)
            .header("x-api-key", key)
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
        Ok(v["content"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|b| b["type"] == "text")
            .filter_map(|b| b["text"].as_str())
            .collect())
    }

    async fn openai(
        &self,
        base: &str,
        key: Option<&str>,
        json_mode: bool,
        view: &MarketView,
    ) -> Result<String> {
        // Not every server supports JSON schemas, so the schema also goes in the prompt and the
        // parser pulls the object out of whatever text comes back.
        let system = format!(
            "{}\n\nReply with only a JSON object matching this schema, no other text:\n{}",
            system_prompt(),
            schema()
        );
        let mut body = json!({
            "model": self.model,
            "max_tokens": 2000,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user_prompt(view)?}
            ]
        });
        if json_mode {
            body["response_format"] = json!({"type": "json_object"});
        }
        let mut req = self
            .http
            .post(format!("{base}/chat/completions"))
            .json(&body);
        if let Some(k) = key {
            req = req.bearer_auth(k);
        }
        let res = req
            .send()
            .await
            .with_context(|| format!("{base} unreachable"))?;
        let status = res.status();
        let raw = res.text().await?;
        if !status.is_success() {
            bail!(
                "{} {status}: {}",
                self.model,
                raw.chars().take(200).collect::<String>()
            );
        }
        let v: Value = serde_json::from_str(&raw).context("model server returned non-JSON")?;
        if v["choices"][0]["finish_reason"] == "length" {
            bail!("model output truncated");
        }
        Ok(v["choices"][0]["message"]["content"]
            .as_str()
            .unwrap_or_default()
            .to_string())
    }
}
