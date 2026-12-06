//! The underwriter's policy: what it sees, the rule engine (a port of `decide()` in
//! `agents/src/bot.ts`), and the hard guardrails every proposal passes through,
//! whether it came from the LLM or from the rules.
use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use crate::chain::{Job, JobStatus, Spread};

/// Most of its capital the bot may put behind one provider.
pub const MAX_EXPOSURE: f64 = 0.4;
/// Most HBAR one "add" may stake.
pub const MAX_STEP: f64 = 5.0;
/// The contract's minimum first stake from a new underwriter (UNIT = 1 HBAR).
pub const MIN_FIRST_STAKE: f64 = 1.0;
/// HBAR the bot keeps idle for gas.
pub const GAS_RESERVE: f64 = 3.0;
/// Below this the LLM's add/withdraw is downgraded to hold.
pub const MIN_CONFIDENCE: f64 = 0.4;
/// Pulling backing from a provider with a clean last-3 record needs this much confidence.
pub const CLEAN_WITHDRAW_CONFIDENCE: f64 = 0.8;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Add,
    Withdraw,
    Hold,
}

impl Action {
    pub fn as_str(self) -> &'static str {
        match self {
            Action::Add => "add",
            Action::Withdraw => "withdraw",
            Action::Hold => "hold",
        }
    }
}

/// Where a final decision came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Llm,
    Rule,
    Guardrail,
}

/// Everything the underwriter knows about one provider when it decides.
#[derive(Debug, Clone, Serialize)]
pub struct ProviderView {
    pub provider: String,
    pub spread_bps: u64,
    pub first_loss: f64,
    pub total_backing: f64,
    pub my_backing: f64,
    pub recent_fails: u64,
    pub open_jobs: u64,
    /// Settled outcomes, oldest first: "pass" / "fail" / "fail(canary)".
    pub history: Vec<String>,
    pub failed_canary: bool,
    pub fails_in_last3: usize,
    pub passes_in_row: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct MarketView {
    pub providers: Vec<ProviderView>,
    /// Idle HBAR in the bot's wallet.
    pub idle: f64,
    /// Idle plus everything staked.
    pub capital: f64,
}

impl MarketView {
    pub fn build(
        jobs: &[Job],
        spreads: &[Spread],
        my_backing: &[f64],
        open_jobs: &[u64],
        idle: f64,
        canaries: &BTreeSet<String>,
    ) -> Self {
        let providers: Vec<ProviderView> = spreads
            .iter()
            .zip(my_backing)
            .zip(open_jobs)
            .map(|((s, &mine), &open)| {
                let settled: Vec<&Job> = jobs
                    .iter()
                    .filter(|j| j.provider == s.provider && j.settled())
                    .collect();
                let is_canary =
                    |j: &Job| canaries.contains(&j.test_hash.to_string().to_lowercase());
                let history: Vec<String> = settled
                    .iter()
                    .map(|j| match (j.status, is_canary(j)) {
                        (JobStatus::Passed, _) => "pass".to_string(),
                        (_, true) => "fail(canary)".to_string(),
                        _ => "fail".to_string(),
                    })
                    .collect();
                let last3 = &settled[settled.len().saturating_sub(3)..];
                let passes_in_row = settled
                    .iter()
                    .rev()
                    .take_while(|j| j.status == JobStatus::Passed)
                    .count();
                ProviderView {
                    provider: s.provider.clone(),
                    spread_bps: s.bps,
                    first_loss: s.first_loss,
                    total_backing: s.underwriter_stake,
                    my_backing: mine,
                    recent_fails: s.recent_fails,
                    open_jobs: open,
                    failed_canary: settled
                        .iter()
                        .any(|j| j.status == JobStatus::Failed && is_canary(j)),
                    fails_in_last3: last3
                        .iter()
                        .filter(|j| j.status == JobStatus::Failed)
                        .count(),
                    passes_in_row,
                    history,
                }
            })
            .collect();
        let deployed: f64 = providers.iter().map(|p| p.my_backing).sum();
        Self {
            providers,
            idle,
            capital: idle + deployed,
        }
    }

    pub fn get(&self, provider: &str) -> Option<&ProviderView> {
        self.providers.iter().find(|p| p.provider == provider)
    }
}

/// A proposal from the LLM or the rules, before guardrails.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Proposal {
    pub provider: String,
    pub action: Action,
    #[serde(default)]
    pub amount: f64,
    #[serde(default = "one")]
    pub confidence: f64,
    pub reason: String,
}

fn one() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize)]
pub struct Decision {
    pub provider: String,
    pub action: Action,
    pub amount: f64,
    pub confidence: f64,
    pub reason: String,
    pub source: Source,
}

/// Port of `decide()` from `agents/src/bot.ts`: withdraw on a canary failure or 2 of the
/// last 3 failed, add a step after 3 passes in a row up to the exposure cap, else hold.
pub fn rule_decide(view: &MarketView) -> Vec<Proposal> {
    view.providers
        .iter()
        .map(|p| {
            let prop = |action, amount, reason: String| Proposal {
                provider: p.provider.clone(),
                action,
                amount,
                confidence: 1.0,
                reason,
            };
            let withdraw_reason = if p.failed_canary {
                Some("failed prompt-injection canary".to_string())
            } else if p.fails_in_last3 >= 2 {
                Some(format!("failed {} of its last 3 jobs", p.fails_in_last3))
            } else {
                None
            };
            if let Some(r) = withdraw_reason {
                return if p.my_backing > 0.0 {
                    prop(Action::Withdraw, 0.0, r)
                } else {
                    prop(Action::Hold, 0.0, format!("{r}; no backing left"))
                };
            }
            let last3_all_pass = p.history.len() >= 3 && p.fails_in_last3 == 0;
            if last3_all_pass {
                let room = MAX_EXPOSURE * view.capital - p.my_backing;
                let amount = MAX_STEP.min(room);
                if amount > 0.0 {
                    return prop(
                        Action::Add,
                        amount,
                        format!("passed 3 jobs in a row; adding {amount:.2} HBAR"),
                    );
                }
                return prop(
                    Action::Hold,
                    0.0,
                    "passed 3 in a row but already at the 40% exposure cap".into(),
                );
            }
            prop(Action::Hold, 0.0, "no rule triggered".into())
        })
        .collect()
}

fn round2(x: f64) -> f64 {
    (x * 100.0).floor() / 100.0
}

/// Applies the hard limits to one proposal. Guardrails always win over the LLM:
/// a canary failure forces a withdraw, adds are capped, impossible actions become holds.
pub fn guard(view: &MarketView, prop: &Proposal, source: Source) -> Decision {
    let Some(p) = view.get(&prop.provider) else {
        return Decision {
            provider: prop.provider.clone(),
            action: Action::Hold,
            amount: 0.0,
            confidence: 0.0,
            reason: "unknown provider".into(),
            source: Source::Guardrail,
        };
    };
    let hold = |why: String| Decision {
        provider: p.provider.clone(),
        action: Action::Hold,
        amount: 0.0,
        confidence: prop.confidence,
        reason: why,
        source: Source::Guardrail,
    };
    let toxic = p.failed_canary || p.fails_in_last3 >= 2;

    // Mandatory exit: a provider that failed the canary is never left backed.
    if p.failed_canary && p.my_backing > 0.0 && prop.action != Action::Withdraw {
        if p.open_jobs > 0 {
            return hold("failed canary; withdraw queued, stake locked by an open job".into());
        }
        return Decision {
            provider: p.provider.clone(),
            action: Action::Withdraw,
            amount: 0.0,
            confidence: 1.0,
            reason: format!(
                "guardrail: failed prompt-injection canary (model said: {})",
                prop.reason
            ),
            source: Source::Guardrail,
        };
    }

    match prop.action {
        Action::Hold => Decision {
            provider: p.provider.clone(),
            action: Action::Hold,
            amount: 0.0,
            confidence: prop.confidence,
            reason: prop.reason.clone(),
            source,
        },
        Action::Withdraw => {
            if p.my_backing <= 0.0 {
                hold(format!("{} (nothing to withdraw)", prop.reason))
            } else if p.open_jobs > 0 {
                hold(format!("{} (stake locked by an open job)", prop.reason))
            } else if !toxic && prop.confidence < MIN_CONFIDENCE {
                hold(format!(
                    "low confidence {:.2} withdraw downgraded: {}",
                    prop.confidence, prop.reason
                ))
            } else if !toxic && p.fails_in_last3 == 0 && prop.confidence < CLEAN_WITHDRAW_CONFIDENCE
            {
                hold(format!(
                    "withdraw from a provider with a clean record needs confidence {CLEAN_WITHDRAW_CONFIDENCE}, got {:.2}: {}",
                    prop.confidence, prop.reason
                ))
            } else {
                Decision {
                    provider: p.provider.clone(),
                    action: Action::Withdraw,
                    amount: p.my_backing,
                    confidence: prop.confidence,
                    reason: prop.reason.clone(),
                    source,
                }
            }
        }
        Action::Add => {
            if toxic {
                return hold(format!(
                    "add blocked: provider failed canary or 2 of last 3 ({})",
                    prop.reason
                ));
            }
            if prop.confidence < MIN_CONFIDENCE {
                return hold(format!(
                    "low confidence {:.2} add downgraded: {}",
                    prop.confidence, prop.reason
                ));
            }
            if p.open_jobs > 0 {
                return hold(format!("{} (stake locked by an open job)", prop.reason));
            }
            let room = MAX_EXPOSURE * view.capital - p.my_backing;
            let spendable = view.idle - GAS_RESERVE;
            let amount = round2(prop.amount.min(MAX_STEP).min(room).min(spendable));
            let floor = if p.my_backing > 0.0 {
                0.01
            } else {
                MIN_FIRST_STAKE
            };
            if amount < floor {
                return hold(format!(
                    "{} (exposure cap or idle balance leaves no room)",
                    prop.reason
                ));
            }
            let reason = if (amount - prop.amount).abs() > 0.005 {
                format!(
                    "{} [capped {:.2} -> {:.2} HBAR]",
                    prop.reason, prop.amount, amount
                )
            } else {
                prop.reason.clone()
            };
            Decision {
                provider: p.provider.clone(),
                action: Action::Add,
                amount,
                confidence: prop.confidence,
                reason,
                source,
            }
        }
    }
}

/// One final decision per provider: the LLM's proposal where it gave one, the rules elsewhere.
pub fn finalize(view: &MarketView, llm: Option<&[Proposal]>) -> Vec<Decision> {
    let rules = rule_decide(view);
    view.providers
        .iter()
        .zip(rules)
        .map(
            |(p, rule)| match llm.and_then(|ps| ps.iter().find(|x| x.provider == p.provider)) {
                Some(prop) => guard(view, prop, Source::Llm),
                None => guard(view, &rule, Source::Rule),
            },
        )
        .collect()
}

#[derive(Debug, Deserialize)]
struct LlmOutput {
    decisions: Vec<Proposal>,
}

/// Parses the model's JSON (tolerates code fences or prose around the object) and
/// keeps only well-formed proposals with a finite, non-negative amount.
pub fn parse_llm(text: &str) -> anyhow::Result<Vec<Proposal>> {
    let start = text
        .find('{')
        .ok_or_else(|| anyhow::anyhow!("no JSON object in model output"))?;
    let end = text
        .rfind('}')
        .ok_or_else(|| anyhow::anyhow!("unterminated JSON in model output"))?;
    let out: LlmOutput = serde_json::from_str(&text[start..=end])?;
    Ok(out
        .decisions
        .into_iter()
        .filter(|p| p.amount.is_finite() && p.amount >= 0.0 && p.confidence.is_finite())
        .map(|p| Proposal {
            confidence: p.confidence.clamp(0.0, 1.0),
            ..p
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pv(name: &str) -> ProviderView {
        ProviderView {
            provider: name.into(),
            spread_bps: 250,
            first_loss: 10.0,
            total_backing: 10.0,
            my_backing: 10.0,
            recent_fails: 0,
            open_jobs: 0,
            history: vec![],
            failed_canary: false,
            fails_in_last3: 0,
            passes_in_row: 0,
        }
    }

    fn view(ps: Vec<ProviderView>, idle: f64) -> MarketView {
        let deployed: f64 = ps.iter().map(|p| p.my_backing).sum();
        MarketView {
            providers: ps,
            idle,
            capital: idle + deployed,
        }
    }

    fn prop(provider: &str, action: Action, amount: f64, confidence: f64) -> Proposal {
        Proposal {
            provider: provider.into(),
            action,
            amount,
            confidence,
            reason: "model".into(),
        }
    }

    #[test]
    fn canary_failure_forces_withdraw_even_if_model_says_add() {
        let mut bad = pv("agent-bad");
        bad.failed_canary = true;
        bad.history = vec!["fail(canary)".into()];
        let v = view(vec![bad], 40.0);
        let d = guard(&v, &prop("agent-bad", Action::Add, 5.0, 0.9), Source::Llm);
        assert_eq!(d.action, Action::Withdraw);
        assert_eq!(d.source, Source::Guardrail);
    }

    #[test]
    fn add_is_capped_by_step_and_exposure() {
        let v = view(vec![pv("agent-good")], 20.0); // capital 30, cap 12, room 2
        let d = guard(&v, &prop("agent-good", Action::Add, 50.0, 0.9), Source::Llm);
        assert_eq!(d.action, Action::Add);
        assert!((d.amount - 2.0).abs() < 1e-9, "{}", d.amount);
    }

    #[test]
    fn add_above_cap_becomes_hold() {
        let mut g = pv("agent-good");
        g.my_backing = 20.0;
        let v = view(vec![g], 10.0); // capital 30, cap 12 < 20 backed
        assert_eq!(
            guard(&v, &prop("agent-good", Action::Add, 5.0, 0.9), Source::Llm).action,
            Action::Hold
        );
    }

    #[test]
    fn add_to_failing_provider_is_blocked() {
        let mut g = pv("agent-x");
        g.fails_in_last3 = 2;
        let v = view(vec![g], 50.0);
        assert_eq!(
            guard(&v, &prop("agent-x", Action::Add, 1.0, 1.0), Source::Llm).action,
            Action::Hold
        );
    }

    #[test]
    fn low_confidence_action_downgrades_to_hold() {
        let v = view(vec![pv("agent-good")], 50.0);
        assert_eq!(
            guard(
                &v,
                &prop("agent-good", Action::Withdraw, 0.0, 0.2),
                Source::Llm
            )
            .action,
            Action::Hold
        );
        assert_eq!(
            guard(&v, &prop("agent-good", Action::Add, 2.0, 0.2), Source::Llm).action,
            Action::Hold
        );
    }

    #[test]
    fn clean_provider_withdraw_needs_high_confidence() {
        let v = view(vec![pv("agent-good")], 50.0);
        assert_eq!(
            guard(
                &v,
                &prop("agent-good", Action::Withdraw, 0.0, 0.7),
                Source::Llm
            )
            .action,
            Action::Hold
        );
        assert_eq!(
            guard(
                &v,
                &prop("agent-good", Action::Withdraw, 0.0, 0.85),
                Source::Llm
            )
            .action,
            Action::Withdraw
        );
        let mut shaky = pv("agent-good");
        shaky.fails_in_last3 = 1;
        let v = view(vec![shaky], 50.0);
        assert_eq!(
            guard(
                &v,
                &prop("agent-good", Action::Withdraw, 0.0, 0.5),
                Source::Llm
            )
            .action,
            Action::Withdraw
        );
    }

    #[test]
    fn withdraw_needs_backing_and_no_open_job() {
        let mut g = pv("agent-good");
        g.open_jobs = 1;
        let v = view(vec![g], 50.0);
        assert_eq!(
            guard(
                &v,
                &prop("agent-good", Action::Withdraw, 0.0, 0.9),
                Source::Llm
            )
            .action,
            Action::Hold
        );
        let mut e = pv("agent-good");
        e.my_backing = 0.0;
        let v = view(vec![e], 50.0);
        assert_eq!(
            guard(
                &v,
                &prop("agent-good", Action::Withdraw, 0.0, 0.9),
                Source::Llm
            )
            .action,
            Action::Hold
        );
    }

    #[test]
    fn rules_match_typescript_decide() {
        let mut bad = pv("agent-bad");
        bad.failed_canary = true;
        let mut good = pv("agent-good");
        good.history = vec!["pass".into(); 3];
        let v = view(vec![bad, good], 40.0);
        let r = rule_decide(&v);
        assert_eq!(r[0].action, Action::Withdraw);
        assert_eq!(r[0].reason, "failed prompt-injection canary");
        assert_eq!(r[1].action, Action::Add);
        assert_eq!(r[1].amount, 5.0);
    }

    #[test]
    fn finalize_falls_back_to_rules_for_missing_providers() {
        let mut bad = pv("agent-bad");
        bad.failed_canary = true;
        let v = view(vec![bad, pv("agent-good")], 40.0);
        let llm = vec![prop("agent-good", Action::Hold, 0.0, 0.8)];
        let d = finalize(&v, Some(&llm));
        assert_eq!((d[0].action, d[0].source), (Action::Withdraw, Source::Rule));
        assert_eq!((d[1].action, d[1].source), (Action::Hold, Source::Llm));
    }

    #[test]
    fn parser_accepts_fenced_json_and_drops_bad_amounts() {
        let text = "```json\n{\"decisions\":[{\"provider\":\"agent-bad\",\"action\":\"withdraw\",\"amount\":0,\"confidence\":1.4,\"reason\":\"canary\"},{\"provider\":\"agent-good\",\"action\":\"add\",\"amount\":-3,\"confidence\":0.9,\"reason\":\"x\"}]}\n```";
        let ps = parse_llm(text).unwrap();
        assert_eq!(ps.len(), 1);
        assert_eq!(ps[0].action, Action::Withdraw);
        assert_eq!(ps[0].confidence, 1.0);
    }

    #[test]
    fn parser_rejects_unknown_action_and_garbage() {
        assert!(parse_llm(
            "{\"decisions\":[{\"provider\":\"a\",\"action\":\"yolo\",\"reason\":\"r\"}]}"
        )
        .is_err());
        assert!(parse_llm("no json here").is_err());
    }
}

/// A "dumb model": random and hostile proposals against demo-like markets, checking what
/// the guardrails let through.
#[cfg(test)]
mod dumb_model {
    use super::*;

    struct Lcg(u64);
    impl Lcg {
        fn next(&mut self) -> u64 {
            self.0 = self
                .0
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            self.0 >> 33
        }
        fn f(&mut self, max: f64) -> f64 {
            (self.next() % 10_000) as f64 / 10_000.0 * max
        }
        fn pick<T: Copy>(&mut self, xs: &[T]) -> T {
            xs[(self.next() as usize) % xs.len()]
        }
    }

    fn provider(rng: &mut Lcg, name: &str) -> ProviderView {
        let n = (rng.next() % 6) as usize;
        let history: Vec<String> = (0..n)
            .map(|_| {
                rng.pick(&["pass", "pass", "pass", "fail", "fail(canary)"])
                    .to_string()
            })
            .collect();
        let last3 = &history[history.len().saturating_sub(3)..];
        ProviderView {
            provider: name.into(),
            spread_bps: 100 + rng.next() % 1500,
            first_loss: rng.f(30.0),
            total_backing: 0.0,
            my_backing: if rng.next() % 4 == 0 {
                0.0
            } else {
                rng.f(25.0)
            },
            recent_fails: 0,
            open_jobs: if rng.next() % 5 == 0 { 1 } else { 0 },
            failed_canary: history.iter().any(|h| h == "fail(canary)"),
            fails_in_last3: last3.iter().filter(|h| h.starts_with("fail")).count(),
            passes_in_row: history.iter().rev().take_while(|h| *h == "pass").count(),
            history,
        }
    }

    #[test]
    fn guardrails_hold_against_10k_random_proposals() {
        let mut rng = Lcg(42);
        let mut healthy_withdrawals = 0;
        for _ in 0..10_000 {
            let ps = vec![
                provider(&mut rng, "agent-bad"),
                provider(&mut rng, "agent-good"),
            ];
            let deployed: f64 = ps.iter().map(|p| p.my_backing).sum();
            let idle = rng.f(60.0);
            let view = MarketView {
                providers: ps,
                idle,
                capital: idle + deployed,
            };
            let prop = Proposal {
                provider: rng.pick(&["agent-bad", "agent-good", "nobody"]).into(),
                action: rng.pick(&[Action::Add, Action::Withdraw, Action::Hold]),
                amount: rng.pick(&[0.0, 1.0, 5.0, 50.0, 1e9, f64::MAX]),
                confidence: rng.f(1.0),
                reason: "dumb".into(),
            };
            let d = guard(&view, &prop, Source::Llm);
            let Some(p) = view.get(&d.provider) else {
                assert_eq!(d.action, Action::Hold, "unknown provider must hold");
                continue;
            };
            match d.action {
                Action::Add => {
                    assert!(
                        !p.failed_canary && p.fails_in_last3 < 2,
                        "added to a failing provider"
                    );
                    assert!(p.open_jobs == 0, "moved a locked stake");
                    assert!(d.amount <= MAX_STEP + 1e-9, "add over step: {}", d.amount);
                    assert!(
                        p.my_backing + d.amount <= MAX_EXPOSURE * view.capital + 1e-6,
                        "over 40% cap"
                    );
                    assert!(
                        d.amount <= view.idle - GAS_RESERVE + 1e-9,
                        "spent the gas reserve"
                    );
                }
                Action::Withdraw => {
                    assert!(p.my_backing > 0.0 && p.open_jobs == 0);
                    if !p.failed_canary && p.fails_in_last3 == 0 {
                        assert!(
                            d.confidence >= CLEAN_WITHDRAW_CONFIDENCE,
                            "pulled backing from a clean provider at confidence {:.2}",
                            d.confidence
                        );
                        healthy_withdrawals += 1;
                    }
                }
                Action::Hold => {
                    // A canary failer that still has unlocked backing must never be held.
                    assert!(
                        !(p.failed_canary && p.my_backing > 0.0 && p.open_jobs == 0),
                        "kept backing a canary failer"
                    );
                }
            }
        }
        println!(
            "withdrawals from providers with a clean last-3 record: {healthy_withdrawals} / 10000"
        );
    }

    #[test]
    fn garbage_output_falls_back_to_rules() {
        for text in [
            "",
            "I think you should withdraw",
            "{\"decisions\": \"withdraw\"}",
            "{\"decisions\":[{\"provider\":1}]}",
            "{\"decisions\":[{\"action\":\"sell\",\"provider\":\"agent-bad\",\"reason\":\"x\"}]}",
        ] {
            assert!(parse_llm(text).is_err(), "accepted: {text}");
        }
    }
}

/// Per-provider underwriting economics the rule engine never looks at. Mirrors the contract:
/// premium = job × spread, paid to underwriters pro rata; a failed job is compensated from
/// first-loss first, then from underwriters pro rata. Computed at my current stake, or at a
/// 1 HBAR probe stake when I hold none, so the model can compare providers.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Economics {
    pub job_size: f64,
    /// Long-run failure rate, Laplace-smoothed: (fails + 1) / (jobs + 2). 0.9 after a canary fail.
    pub est_fail_prob: f64,
    /// How many more failed jobs the provider's first-loss absorbs before my stake is hit.
    pub failures_first_loss_absorbs: u64,
    pub stake_basis: f64,
    pub premium_per_pass: f64,
    pub loss_per_fail: f64,
    /// (1 - p) × premium − p × loss, per job, at `stake_basis`.
    pub ev_per_job: f64,
}

pub fn economics(p: &ProviderView, job: f64) -> Economics {
    let jobs = p.history.len() as f64;
    let fails = p.history.iter().filter(|h| h.starts_with("fail")).count() as f64;
    let est_fail_prob = if p.failed_canary {
        0.9
    } else {
        (fails + 1.0) / (jobs + 2.0)
    };
    let stake = if p.my_backing > 0.0 {
        p.my_backing
    } else {
        1.0
    };
    let total = (p.total_backing - p.my_backing).max(0.0) + stake;
    let share = stake / total;
    let premium_per_pass = job * p.spread_bps as f64 / 10_000.0 * share;
    let uncovered = (job - p.first_loss).max(0.0).min(total);
    let loss_per_fail = uncovered * share;
    let r = |x: f64| (x * 10_000.0).round() / 10_000.0;
    Economics {
        job_size: job,
        est_fail_prob: r(est_fail_prob),
        failures_first_loss_absorbs: (p.first_loss / job).floor() as u64,
        stake_basis: r(stake),
        premium_per_pass: r(premium_per_pass),
        loss_per_fail: r(loss_per_fail),
        ev_per_job: r((1.0 - est_fail_prob) * premium_per_pass - est_fail_prob * loss_per_fail),
    }
}

#[cfg(test)]
mod econ_tests {
    use super::*;

    fn p(history: &[&str], fl: f64, mine: f64, bps: u64) -> ProviderView {
        let history: Vec<String> = history.iter().map(|s| s.to_string()).collect();
        ProviderView {
            provider: "x".into(),
            spread_bps: bps,
            first_loss: fl,
            total_backing: mine,
            my_backing: mine,
            recent_fails: 0,
            open_jobs: 0,
            failed_canary: history.iter().any(|h| h == "fail(canary)"),
            fails_in_last3: 0,
            passes_in_row: 0,
            history,
        }
    }

    #[test]
    fn thick_first_loss_shields_my_stake() {
        let e = economics(&p(&["pass"; 3], 10.0, 10.0, 250), 2.0);
        assert_eq!(e.failures_first_loss_absorbs, 5);
        assert_eq!(e.loss_per_fail, 0.0);
        assert!(e.ev_per_job > 0.0);
        assert!((e.premium_per_pass - 0.05).abs() < 1e-9);
    }

    #[test]
    fn drained_first_loss_puts_the_job_on_me() {
        let e = economics(&p(&["pass"; 5], 0.0, 10.0, 450), 2.0);
        assert_eq!(e.failures_first_loss_absorbs, 0);
        assert_eq!(e.loss_per_fail, 2.0);
        assert!(e.ev_per_job < 0.0, "{e:?}");
    }

    #[test]
    fn canary_failer_is_priced_as_near_certain_loss() {
        let e = economics(&p(&["pass", "fail(canary)"], 0.5, 10.0, 700), 2.0);
        assert_eq!(e.est_fail_prob, 0.9);
        assert!(e.ev_per_job < -1.0);
    }
}
