//! One tick of the underwriter: optional market traffic, then observe → reason (LLM) →
//! guard → act on-chain → log to HCS.
use std::collections::BTreeSet;
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use alloy::primitives::Address;
use anyhow::Result;
use serde_json::json;
use tracing::{info, warn};

use crate::chain::Market;
use crate::config::{self, MarketFile, HASHSCAN};
use crate::hcs::{HcsDecision, HcsLogger};
use crate::invoices::{self, Invoice};
use crate::llm::Llm;
use crate::policy::{finalize, Action, Decision, MarketView, Proposal, Source};
use crate::traffic::{self, Actors, JOB_AMOUNT};

pub const PROVIDERS: [&str; 2] = ["agent-bad", "agent-good"];
/// How long the agent waits for the model before deciding by rules.
const LLM_TIMEOUT: Duration = Duration::from_secs(45);

pub struct Agent {
    root: PathBuf,
    file: MarketFile,
    bot: Market,
    actors: Option<Actors>,
    hcs: HcsLogger,
    llm: Option<Llm>,
    invoices: Vec<Invoice>,
    canaries: BTreeSet<String>,
    last_job_count: Option<u64>,
    /// Spreads last published to ENS (ENS_KEEPER=1), to publish only on change.
    ens_published: Option<Vec<u64>>,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

impl Agent {
    pub async fn new(root: PathBuf) -> Result<Self> {
        let file = config::read_market(&root)?;
        let rpc = config::env("HEDERA_TESTNET_RPC").unwrap_or_else(|| config::DEFAULT_RPC.into());
        let mk = |var: &str| -> Result<Market> {
            Market::new(&rpc, config::signer(var)?, file.market, file.actors.clone())
        };
        let bot = mk("BOT_KEY")?;
        // Traffic actors are optional: the underwriter alone needs only BOT_KEY.
        let actors = match (
            mk("HIRER_KEY"),
            mk("AGENT_GOOD_KEY"),
            mk("AGENT_BAD_KEY"),
            mk("HEDERA_OPERATOR_KEY"),
        ) {
            (Ok(hirer), Ok(good), Ok(bad), Ok(runner)) => Some(Actors {
                hirer,
                good,
                bad,
                runner,
            }),
            _ => None,
        };
        let invoices = invoices::load(&root)?;
        let canaries = invoices
            .iter()
            .filter(|i| i.canary)
            .map(|i| invoices::test_hash(i).to_string().to_lowercase())
            .collect();
        let llm = Llm::from_env();
        match &llm {
            Some(l) => info!(
                "underwriter reasoning: {} (rules + guardrails as fallback)",
                l.model
            ),
            None => warn!("ANTHROPIC_API_KEY not set: underwriter runs on rules + guardrails only"),
        }
        let hcs = HcsLogger::spawn(&root).await?;
        info!(
            "bot {} on market {}, HCS topic {}",
            bot.me, file.market, hcs.topic
        );
        Ok(Self {
            root,
            file,
            bot,
            actors,
            hcs,
            llm,
            invoices,
            canaries,
            last_job_count: None,
            ens_published: None,
        })
    }

    pub fn market_address(&self) -> Address {
        self.file.market
    }

    async fn observe(&self) -> Result<MarketView> {
        let jobs = self.bot.list_jobs().await?;
        let mut spreads = Vec::new();
        let mut mine = Vec::new();
        let mut open = Vec::new();
        for p in PROVIDERS {
            spreads.push(self.bot.get_spread(p).await?);
            mine.push(self.bot.backing_of(p, self.bot.me).await?);
            open.push(self.bot.open_jobs(p).await?);
        }
        let idle = self.bot.balance_hbar().await?;
        Ok(MarketView::build(
            &jobs,
            &spreads,
            &mine,
            &open,
            idle,
            &self.canaries,
        ))
    }

    async fn reason(&self, view: &MarketView) -> (Option<Vec<Proposal>>, String) {
        let Some(llm) = &self.llm else {
            return (None, "rules".into());
        };
        match tokio::time::timeout(LLM_TIMEOUT, llm.propose(view)).await {
            Ok(Ok(p)) => (Some(p), llm.model.clone()),
            Ok(Err(e)) => {
                warn!("LLM failed, deciding by rules: {e:#}");
                (
                    None,
                    format!("rules (llm error: {})", truncate(&e.to_string(), 60)),
                )
            }
            Err(_) => {
                warn!("LLM timed out after {LLM_TIMEOUT:?}, deciding by rules");
                (None, "rules (llm timeout)".into())
            }
        }
    }

    /// Dry run: what the model proposes on the live market, next to the rules and the
    /// guarded result. Sends no transaction and writes nothing to HCS.
    pub async fn ask(&self) -> Result<()> {
        let view = self.observe().await?;
        println!(
            "market view sent to the model:\n{}",
            serde_json::to_string_pretty(&view)?
        );
        let started = std::time::Instant::now();
        let (llm, model) = self.reason(&view).await;
        println!(
            "\nmodel {model} answered in {:.1}s",
            started.elapsed().as_secs_f64()
        );
        match &llm {
            Some(ps) => {
                for p in ps {
                    println!(
                        "  proposed {} {} amount {:.2} conf {:.2}: {}",
                        p.action.as_str(),
                        p.provider,
                        p.amount,
                        p.confidence,
                        p.reason
                    );
                }
            }
            None => println!("  no usable model answer (rules decide)"),
        }
        for r in crate::policy::rule_decide(&view) {
            println!(
                "  rules    {} {}: {}",
                r.action.as_str(),
                r.provider,
                r.reason
            );
        }
        for d in finalize(&view, llm.as_deref()) {
            println!(
                "  FINAL    {} {} {:.2} [{}]: {}",
                d.action.as_str(),
                d.provider,
                d.amount,
                by(d.source),
                d.reason
            );
        }
        Ok(())
    }

    async fn act(&self, d: &Decision) -> Result<Option<String>> {
        let tx = match d.action {
            Action::Withdraw => self.bot.request_withdraw(&d.provider).await?,
            Action::Add => self.bot.stake_underwriter(&d.provider, d.amount).await?,
            Action::Hold => return Ok(None),
        };
        Ok(Some(format!("{HASHSCAN}/transaction/{tx}")))
    }

    pub async fn tick(&mut self, with_traffic: bool) -> Result<()> {
        if with_traffic {
            self.traffic().await?;
        }
        let view = self.observe().await?;
        let job_count: u64 = view.providers.iter().map(|p| p.history.len() as u64).sum();
        let news = self.last_job_count != Some(job_count);
        self.last_job_count = Some(job_count);

        let (llm, model) = self.reason(&view).await;
        let decisions = finalize(&view, llm.as_deref());
        let baseline = finalize(&view, None);
        let mut logged = Vec::new();
        for d in &decisions {
            let link = match self.act(d).await {
                Ok(l) => l,
                Err(e) => {
                    warn!(
                        "{} {} failed on-chain: {e:#}",
                        d.action.as_str(),
                        d.provider
                    );
                    continue;
                }
            };
            info!(
                "underwriter {} {}{} [{} conf {:.2}]: {}{}",
                d.action.as_str(),
                d.provider,
                if d.action == Action::Add {
                    format!(" {:.2} HBAR", d.amount)
                } else {
                    String::new()
                },
                by(d.source),
                d.confidence,
                d.reason,
                link.map(|l| format!(" {l}")).unwrap_or_default()
            );
            // Holds go on the public log only when there is something new to react to.
            if d.action == Action::Hold && !news {
                continue;
            }
            let mut msg = self.hcs_message(d, &view, &model);
            if d.source != Source::Rule {
                msg.rule =
                    baseline
                        .iter()
                        .find(|r| r.provider == d.provider)
                        .map(|r| match r.action {
                            Action::Add => format!("add {:.2}", r.amount),
                            a => a.as_str().to_string(),
                        });
            }
            match self.hcs.log(&msg).await {
                Ok(seq) => {
                    info!("  logged to HCS topic {} #{seq}", self.hcs.topic);
                    logged.push(json!({ "decision": msg, "sequence": seq }));
                }
                Err(e) => warn!("HCS log failed: {e:#}"),
            }
        }
        let spreads = self.write_market_json(logged).await?;
        if config::env("ENS_KEEPER").is_some_and(|v| v != "0")
            && self.ens_published.as_ref() != Some(&spreads)
        {
            match self.publish_ens().await {
                Ok(()) => self.ens_published = Some(spreads),
                Err(e) => warn!("ENS keeper failed: {e:#}"),
            }
        }
        Ok(())
    }

    async fn traffic(&mut self) -> Result<()> {
        let Some(a) = &self.actors else {
            warn!("traffic skipped: HIRER_KEY / AGENT_GOOD_KEY / AGENT_BAD_KEY / HEDERA_OPERATOR_KEY missing");
            return Ok(());
        };
        let hirer_balance = a.hirer.balance_hbar().await?;
        if hirer_balance < JOB_AMOUNT + 2.0 {
            warn!("traffic paused: hirer has {hirer_balance:.2} HBAR");
            return Ok(());
        }
        let mut spreads = Vec::new();
        for p in PROVIDERS {
            spreads.push(a.hirer.get_spread(p).await?);
        }
        let jobs = a.hirer.list_jobs().await?;
        if traffic::resume(a, &jobs, &self.invoices, now()).await? > 0 {
            return Ok(()); // let the underwriter react to the finished job first
        }
        // TRAFFIC_MAX_JOBS caps jobs per market, so an unattended demo loop can't drain the hirer.
        let cap = config::env("TRAFFIC_MAX_JOBS").and_then(|v| v.parse::<usize>().ok());
        if cap.is_some_and(|c| jobs.len() >= c) {
            return Ok(());
        }
        traffic::run_round(a, &spreads, &self.invoices, jobs.len() as u64, now()).await?;
        Ok(())
    }

    fn hcs_message(&self, d: &Decision, view: &MarketView, model: &str) -> HcsDecision {
        let inputs = view
            .get(&d.provider)
            .map(|p| {
                let last: Vec<&str> = p
                    .history
                    .iter()
                    .rev()
                    .take(5)
                    .rev()
                    .map(String::as_str)
                    .collect();
                let e = crate::policy::economics(p, crate::traffic::JOB_AMOUNT);
                format!(
                    "bps={} fl={:.1} mine={:.2} exp={:.0}% last=[{}] capital={:.1} pfail={:.2} flcover={} ev/job={:+.3}",
                    p.spread_bps,
                    p.first_loss,
                    p.my_backing,
                    if view.capital > 0.0 {
                        100.0 * p.my_backing / view.capital
                    } else {
                        0.0
                    },
                    last.join(","),
                    view.capital,
                    e.est_fail_prob,
                    e.failures_first_loss_absorbs,
                    e.ev_per_job
                )
            })
            .unwrap_or_default();
        HcsDecision {
            t: "decision",
            provider: d.provider.clone(),
            action: d.action.as_str(),
            reason: d.reason.clone(),
            ts: now(),
            amount: (d.amount * 100.0).round() / 100.0,
            confidence: (d.confidence * 100.0).round() / 100.0,
            by: by(d.source),
            model: if d.source == Source::Llm {
                model.to_string()
            } else {
                "rules".into()
            },
            inputs,
            rule: None,
        }
    }

    /// Keeps `web/public/market.json` current for a dashboard redeploy (the live site
    /// reads chain and HCS directly; this file only tells it where to look).
    /// Publishes each provider's spread as `cds.spread` on its ENSv2 name (Sepolia) through the
    /// TS keeper, which reads the `market.json` this tick just wrote.
    async fn publish_ens(&self) -> Result<()> {
        let agents = self.root.join("agents");
        let out = tokio::time::timeout(
            Duration::from_secs(120),
            tokio::process::Command::new(agents.join("node_modules/.bin/tsx"))
                .args(["src/ens.ts", "keeper"])
                .current_dir(&agents)
                .output(),
        )
        .await
        .map_err(|_| anyhow::anyhow!("timed out after 120s"))??;
        let text = String::from_utf8_lossy(&out.stdout);
        for line in text.lines().filter(|l| !l.trim().is_empty()) {
            info!("  ens: {line}");
        }
        anyhow::ensure!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
                .lines()
                .last()
                .unwrap_or("keeper failed")
        );
        Ok(())
    }

    async fn write_market_json(&mut self, logged: Vec<serde_json::Value>) -> Result<Vec<u64>> {
        let jobs = self.bot.list_jobs().await?;
        let mut spreads = Vec::new();
        for p in PROVIDERS {
            spreads.push(self.bot.get_spread(p).await?);
        }
        let rest = &mut self.file.rest;
        rest.insert("updatedAt".into(), json!(chrono_now()));
        rest.insert("spreads".into(), serde_json::to_value(&spreads)?);
        rest.insert("jobs".into(), serde_json::to_value(&jobs)?);
        let mut decisions = rest
            .get("decisions")
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default();
        decisions.extend(logged);
        let keep = decisions.len().saturating_sub(50);
        rest.insert("decisions".into(), json!(decisions[keep..]));
        let path = config::market_path(&self.root);
        std::fs::write(&path, serde_json::to_string_pretty(&self.file)? + "\n")?;
        Ok(spreads.iter().map(|s| s.bps).collect())
    }
}

fn by(s: Source) -> &'static str {
    match s {
        Source::Llm => "llm",
        Source::Rule => "rule",
        Source::Guardrail => "guardrail",
    }
}

fn truncate(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

/// ISO-8601 UTC timestamp without pulling in a date crate.
fn chrono_now() -> String {
    let secs = now();
    let (days, rem) = (secs / 86_400, secs % 86_400);
    let (h, m, s) = (rem / 3600, rem % 3600 / 60, rem % 60);
    // Civil-from-days (Howard Hinnant).
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mo = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(mo <= 2);
    format!("{y:04}-{mo:02}-{d:02}T{h:02}:{m:02}:{s:02}.000Z")
}
