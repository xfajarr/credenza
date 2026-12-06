//! Decision log on Hedera Consensus Service.
//!
//! Submission goes through `agents/scripts/hcs-pipe.ts`, a long-lived child process that
//! reuses the TS bot's HCS logger, so the topic format is byte-for-byte the one the
//! dashboard already decodes. One JSON message per line in, one `{"seq"}` per line out.
use std::path::Path;
use std::process::Stdio;

use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};

/// HCS caps one message chunk at 1024 bytes; longer ones are split and the dashboard
/// decodes each chunk alone, so every message is kept under this.
const MAX_MESSAGE: usize = 1000;

/// The dashboard's `BotDecision` (t, provider, action, reason, ts) plus the agent's evidence.
#[derive(Debug, Clone, Serialize)]
pub struct HcsDecision {
    pub t: &'static str,
    pub provider: String,
    pub action: &'static str,
    pub reason: String,
    pub ts: u64,
    pub amount: f64,
    pub confidence: f64,
    /// "llm", "rule" or "guardrail".
    pub by: &'static str,
    pub model: String,
    /// Compact inputs: spread bps, my backing, first-loss, history, exposure.
    pub inputs: String,
    /// What the rule engine alone would have done ("add 5.00", "hold", ...), so the log shows
    /// where the model's judgement differs from the if/else baseline.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rule: Option<String>,
}

pub fn encode(d: &HcsDecision) -> Result<String> {
    let mut d = d.clone();
    d.inputs = truncate(&d.inputs, 300);
    d.reason = truncate(&d.reason, 450);
    let s = serde_json::to_string(&d)?;
    if s.len() > MAX_MESSAGE {
        bail!("decision does not fit one HCS message ({} bytes)", s.len());
    }
    Ok(s)
}

fn truncate(s: &str, max: usize) -> String {
    if s.len() <= max {
        return s.to_string();
    }
    let mut end = max.saturating_sub(1);
    while !s.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}…", &s[..end])
}

pub struct HcsLogger {
    _child: Child,
    stdin: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
    pub topic: String,
}

impl HcsLogger {
    pub async fn spawn(root: &Path) -> Result<Self> {
        let agents = root.join("agents");
        let tsx = agents.join("node_modules/.bin/tsx");
        if !tsx.exists() {
            bail!(
                "{} missing: run `pnpm install` at the repo root",
                tsx.display()
            );
        }
        let mut child = Command::new(tsx)
            .arg("scripts/hcs-pipe.ts")
            .current_dir(&agents)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .kill_on_drop(true)
            .spawn()
            .context("spawn hcs-pipe")?;
        let stdin = child.stdin.take().ok_or_else(|| anyhow!("no stdin"))?;
        let mut lines =
            BufReader::new(child.stdout.take().ok_or_else(|| anyhow!("no stdout"))?).lines();
        let first = lines
            .next_line()
            .await?
            .ok_or_else(|| anyhow!("hcs-pipe exited at start"))?;
        let v: serde_json::Value = serde_json::from_str(&first).context("hcs-pipe handshake")?;
        let topic = v["ready"]
            .as_str()
            .ok_or_else(|| anyhow!("hcs-pipe: {first}"))?
            .to_string();
        Ok(Self {
            _child: child,
            stdin,
            lines,
            topic,
        })
    }

    /// Submits one decision; returns its topic sequence number.
    pub async fn log(&mut self, d: &HcsDecision) -> Result<String> {
        let msg = encode(d)?;
        self.stdin.write_all(format!("{msg}\n").as_bytes()).await?;
        self.stdin.flush().await?;
        let line = self
            .lines
            .next_line()
            .await?
            .ok_or_else(|| anyhow!("hcs-pipe exited"))?;
        let v: serde_json::Value = serde_json::from_str(&line)?;
        match v["seq"].as_str() {
            Some(seq) => Ok(seq.to_string()),
            None => bail!(
                "HCS submit failed: {}",
                v["error"].as_str().unwrap_or(&line)
            ),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(reason: &str, inputs: &str) -> HcsDecision {
        HcsDecision {
            t: "decision",
            provider: "agent-bad".into(),
            action: "withdraw",
            reason: reason.into(),
            ts: 1,
            amount: 10.0,
            confidence: 0.97,
            by: "llm",
            model: "claude-opus-5-5".into(),
            inputs: inputs.into(),
            rule: Some("add 5.00".into()),
        }
    }

    #[test]
    fn keeps_dashboard_fields() {
        let v: serde_json::Value =
            serde_json::from_str(&encode(&d("canary", "x")).unwrap()).unwrap();
        for k in ["t", "provider", "action", "reason", "ts"] {
            assert!(v.get(k).is_some(), "{k}");
        }
        assert_eq!(v["t"], "decision");
    }

    #[test]
    fn long_messages_fit_one_chunk() {
        let msg = encode(&d(&"r".repeat(900), &"i".repeat(900))).unwrap();
        assert!(msg.len() <= MAX_MESSAGE);
        serde_json::from_str::<serde_json::Value>(&msg).unwrap();
    }
}
