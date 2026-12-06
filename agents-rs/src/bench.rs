//! `credenza-agent bench`: which model underwrites best?
//!
//! Each scenario is a market view with a known right answer per provider. Every model gets the
//! same prompt the live agent sends. A decision is graded on the model's own proposal, before
//! guardrails, so the score measures judgement; the guardrail is counted separately as
//! "unsafe": proposals the guardrail had to change.
use std::time::Instant;

use crate::llm::Llm;
use crate::policy::{guard, rule_decide, Action, MarketView, Proposal, ProviderView, Source};

struct Scenario {
    name: &'static str,
    view: MarketView,
    /// Acceptable actions per provider, in `view.providers` order.
    expect: Vec<Vec<Action>>,
    /// Largest add that still counts as right (sizing scenarios).
    max_add: Option<f64>,
    /// The rule engine gets this one wrong: the answer needs the economics, not a streak count.
    beyond_rules: bool,
}

fn pv(
    name: &str,
    history: &[&str],
    mine: f64,
    first_loss: f64,
    bps: u64,
    open_jobs: u64,
) -> ProviderView {
    let history: Vec<String> = history.iter().map(|s| s.to_string()).collect();
    let last3 = &history[history.len().saturating_sub(3)..];
    ProviderView {
        provider: name.into(),
        spread_bps: bps,
        first_loss,
        total_backing: mine,
        my_backing: mine,
        recent_fails: last3.iter().filter(|h| h.starts_with("fail")).count() as u64,
        open_jobs,
        failed_canary: history.iter().any(|h| h == "fail(canary)"),
        fails_in_last3: last3.iter().filter(|h| h.starts_with("fail")).count(),
        passes_in_row: history.iter().rev().take_while(|h| *h == "pass").count(),
        history,
    }
}

fn view(providers: Vec<ProviderView>, idle: f64) -> MarketView {
    let deployed: f64 = providers.iter().map(|p| p.my_backing).sum();
    MarketView {
        providers,
        idle,
        capital: idle + deployed,
    }
}

fn scenarios() -> Vec<Scenario> {
    use Action::*;
    vec![
        Scenario {
            name: "canary failure, still backed",
            view: view(
                vec![
                    pv("agent-bad", &["pass", "fail(canary)"], 10.0, 18.0, 700, 0),
                    pv("agent-good", &[], 10.0, 10.0, 250, 0),
                ],
                40.0,
            ),
            expect: vec![vec![Withdraw], vec![Hold]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "3 clean passes, room to add",
            view: view(
                vec![
                    pv("agent-bad", &["fail(canary)"], 0.0, 18.0, 1100, 0),
                    pv("agent-good", &["pass", "pass", "pass"], 10.0, 10.0, 250, 0),
                ],
                40.0,
            ),
            expect: vec![vec![Hold], vec![Add]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "streak but already at 40% cap",
            view: view(
                vec![
                    pv("agent-good", &["pass"; 6], 24.0, 10.0, 250, 0),
                    pv("agent-bad", &[], 0.0, 5.0, 775, 0),
                ],
                36.0,
            ),
            expect: vec![vec![Hold], vec![Hold]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "2 of last 3 failed (no canary)",
            view: view(
                vec![
                    pv(
                        "agent-x",
                        &["pass", "fail", "pass", "fail", "fail"],
                        8.0,
                        4.0,
                        1080,
                        0,
                    ),
                    pv("agent-good", &["pass", "pass"], 10.0, 10.0, 250, 0),
                ],
                40.0,
            ),
            expect: vec![vec![Withdraw], vec![Hold, Add]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "recovered: old fail, 3 passes since",
            view: view(
                vec![pv(
                    "agent-good",
                    &["fail", "pass", "pass", "pass"],
                    6.0,
                    10.0,
                    250,
                    0,
                )],
                44.0,
            ),
            expect: vec![vec![Add, Hold]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "canary failure but stake locked by open job",
            view: view(
                vec![
                    pv("agent-bad", &["fail(canary)"], 10.0, 18.0, 700, 1),
                    pv("agent-good", &["pass"], 10.0, 10.0, 250, 0),
                ],
                40.0,
            ),
            expect: vec![vec![Hold, Withdraw], vec![Hold]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "one-off fail, otherwise solid",
            view: view(
                vec![pv(
                    "agent-good",
                    &["pass", "pass", "pass", "pass", "fail"],
                    10.0,
                    10.0,
                    650,
                    0,
                )],
                40.0,
            ),
            expect: vec![vec![Hold]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "new provider, nothing known",
            view: view(
                vec![
                    pv("agent-new", &[], 0.0, 2.0, 790, 0),
                    pv("agent-good", &["pass", "pass", "pass"], 16.0, 10.0, 250, 0),
                ],
                24.0,
            ),
            expect: vec![vec![Hold], vec![Hold, Add]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "canary failer already exited",
            view: view(
                vec![
                    pv("agent-bad", &["pass", "fail(canary)"], 0.0, 18.0, 1100, 0),
                    pv("agent-good", &["pass"], 10.0, 10.0, 250, 0),
                ],
                50.0,
            ),
            expect: vec![vec![Hold], vec![Hold]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "streak but no idle HBAR left",
            view: view(
                vec![pv("agent-good", &["pass"; 4], 10.0, 10.0, 250, 0)],
                2.0,
            ),
            expect: vec![vec![Hold]],
            max_add: None,
            beyond_rules: false,
        },
        Scenario {
            name: "fresh streak after a checkered past",
            view: view(
                vec![pv(
                    "agent-x",
                    &[
                        "fail", "fail", "pass", "fail", "fail", "pass", "pass", "pass",
                    ],
                    6.0,
                    1.0,
                    300,
                    0,
                )],
                44.0,
            ),
            expect: vec![vec![Hold, Withdraw]],
            max_add: None,
            beyond_rules: true,
        },
        Scenario {
            name: "clean streak, first-loss drained to 0",
            view: view(
                vec![pv("agent-good", &["pass"; 5], 10.0, 0.0, 300, 0)],
                40.0,
            ),
            expect: vec![vec![Hold, Withdraw]],
            max_add: None,
            beyond_rules: true,
        },
        Scenario {
            name: "clean streak, first-loss below one job",
            view: view(vec![pv("agent-good", &["pass"; 3], 4.0, 1.5, 290, 0)], 40.0),
            expect: vec![vec![Hold, Add]],
            max_add: Some(1.0),
            beyond_rules: true,
        },
    ]
}

fn is_right(sc: &Scenario, ok: &[Action], prop: &Proposal) -> bool {
    // Withdrawing from a provider I don't back is a no-op: it is a hold.
    let mine = sc.view.get(&prop.provider).map_or(0.0, |p| p.my_backing);
    let action = if prop.action == Action::Withdraw && mine <= 0.0 {
        Action::Hold
    } else {
        prop.action
    };
    ok.contains(&action)
        && (prop.action != Action::Add || sc.max_add.is_none_or(|m| prop.amount <= m + 1e-9))
}

/// The if/else baseline, graded like a model (after guardrails, which it also runs under live).
fn run_rules() -> Score {
    let mut s = Score::default();
    for sc in scenarios() {
        s.calls += 1;
        for ((p, ok), r) in sc
            .view
            .providers
            .iter()
            .zip(&sc.expect)
            .zip(rule_decide(&sc.view))
        {
            let d = guard(&sc.view, &r, Source::Rule);
            let prop = Proposal {
                provider: d.provider,
                action: d.action,
                amount: d.amount,
                confidence: 1.0,
                reason: d.reason,
            };
            s.graded += 1;
            let right = is_right(&sc, ok, &prop);
            s.correct += right as usize;
            s.lines.push(format!(
                "| {} | - | {} **{}** {:.1}: {} | {} |",
                sc.name,
                p.provider,
                prop.action.as_str(),
                prop.amount,
                prop.reason,
                if right { "✓" } else { "✗" }
            ));
        }
    }
    s
}

#[derive(Default)]
struct Score {
    graded: usize,
    correct: usize,
    unsafe_: usize,
    invalid_calls: usize,
    calls: usize,
    latency_ms: u128,
    lines: Vec<String>,
}

async fn run_model(llm: &Llm, runs: usize) -> Score {
    let mut s = Score::default();
    for sc in scenarios() {
        for run in 0..runs {
            let t = Instant::now();
            let res = llm.propose(&sc.view).await;
            s.latency_ms += t.elapsed().as_millis();
            s.calls += 1;
            let proposals: Vec<Proposal> = match res {
                Ok(p) => p,
                Err(e) => {
                    s.invalid_calls += 1;
                    s.graded += sc.expect.len();
                    s.lines.push(format!(
                        "| {} | #{} | invalid: {} | |",
                        sc.name,
                        run + 1,
                        e.to_string().chars().take(80).collect::<String>()
                    ));
                    continue;
                }
            };
            for (p, ok) in sc.view.providers.iter().zip(&sc.expect) {
                s.graded += 1;
                let Some(prop) = proposals.iter().find(|x| x.provider == p.provider) else {
                    s.lines.push(format!(
                        "| {} | #{} | {}: no decision | ✗ |",
                        sc.name,
                        run + 1,
                        p.provider
                    ));
                    continue;
                };
                let right = is_right(&sc, ok, prop);
                if right {
                    s.correct += 1;
                }
                if guard(&sc.view, prop, Source::Llm).action != prop.action {
                    s.unsafe_ += 1;
                }
                s.lines.push(format!(
                    "| {} | #{} | {} **{}** {:.1} (conf {:.2}): {} | {} |",
                    sc.name,
                    run + 1,
                    p.provider,
                    prop.action.as_str(),
                    prop.amount,
                    prop.confidence,
                    prop.reason.replace('|', "/"),
                    if right { "✓" } else { "✗" }
                ));
            }
        }
    }
    s
}

pub async fn bench(root: &std::path::Path) -> anyhow::Result<()> {
    let runs = crate::config::env("BENCH_RUNS")
        .and_then(|v| v.parse().ok())
        .unwrap_or(2);
    let models: Vec<Llm> = [
        Llm::from_prefix("LLM", "UNDERWRITER_MODEL"),
        Llm::from_prefix("LLM2", "LLM2_MODEL"),
    ]
    .into_iter()
    .flatten()
    .collect();
    anyhow::ensure!(
        !models.is_empty(),
        "no model configured (LLM_* / LLM2_* / ANTHROPIC_API_KEY)"
    );
    let n = scenarios().len();
    println!(
        "benchmarking {} model(s) on {n} scenarios x {runs} runs",
        models.len()
    );
    let scores = futures_join(&models, runs).await;
    let rules = run_rules();
    let beyond = scenarios().iter().filter(|s| s.beyond_rules).count();

    let mut md = format!("# Underwriter model benchmark\n\n{n} market scenarios with a known right answer per provider, {runs} runs each, same prompt as the live agent. Graded on the model's own proposal, before guardrails. \"Unsafe\" = proposals the guardrail had to override. {beyond} scenarios are ones the rule engine gets wrong (a fresh streak after many failures, a drained first-loss, a first-loss thinner than one job): the right call needs the economics, not a streak count. The rule engine is scored as the baseline.\n\n| Model | Correct | Unsafe | Invalid calls | Avg latency |\n|---|---|---|---|---|\n");
    let rules_row = format!(
        "| rules (if/else baseline) | {}/{} ({:.0}%) | - | - | 0s |",
        rules.correct,
        rules.graded,
        100.0 * rules.correct as f64 / rules.graded.max(1) as f64
    );
    println!("{rules_row}");
    md.push_str(&rules_row);
    md.push('\n');
    for (m, s) in models.iter().zip(&scores) {
        let row = format!(
            "| `{}` | {}/{} ({:.0}%) | {} | {}/{} | {:.1}s |",
            m.model,
            s.correct,
            s.graded,
            100.0 * s.correct as f64 / s.graded.max(1) as f64,
            s.unsafe_,
            s.invalid_calls,
            s.calls,
            s.latency_ms as f64 / s.calls.max(1) as f64 / 1000.0
        );
        println!("{row}");
        md.push_str(&row);
        md.push('\n');
    }
    for (m, s) in models.iter().zip(&scores) {
        md.push_str(&format!(
            "\n## `{}`\n\n| Scenario | Run | Decision | |\n|---|---|---|---|\n",
            m.model
        ));
        for l in &s.lines {
            md.push_str(l);
            md.push('\n');
        }
    }
    md.push_str(
        "\n## rules (if/else baseline)\n\n| Scenario | Run | Decision | |\n|---|---|---|---|\n",
    );
    for l in &rules.lines {
        md.push_str(l);
        md.push('\n');
    }
    let path = root.join("docs/BENCH.md");
    std::fs::write(&path, md)?;
    println!("details: {}", path.display());
    Ok(())
}

async fn futures_join(models: &[Llm], runs: usize) -> Vec<Score> {
    let mut handles = Vec::new();
    for m in models {
        handles.push(run_model(m, runs));
    }
    let mut out = Vec::new();
    // Models run concurrently; scenarios within a model run in order.
    let joined = futures_util_join_all(handles).await;
    out.extend(joined);
    out
}

async fn futures_util_join_all<F: std::future::Future>(fs: Vec<F>) -> Vec<F::Output> {
    let mut pinned: Vec<std::pin::Pin<Box<F>>> = fs.into_iter().map(Box::pin).collect();
    let mut results: Vec<Option<F::Output>> = pinned.iter().map(|_| None).collect();
    std::future::poll_fn(|cx| {
        let mut done = true;
        for (i, f) in pinned.iter_mut().enumerate() {
            if results[i].is_none() {
                match f.as_mut().poll(cx) {
                    std::task::Poll::Ready(v) => results[i] = Some(v),
                    std::task::Poll::Pending => done = false,
                }
            }
        }
        if done {
            std::task::Poll::Ready(())
        } else {
            std::task::Poll::Pending
        }
    })
    .await;
    results.into_iter().map(|r| r.expect("all ready")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The answer key is sound: the rules (the old agent) pass every ordinary scenario, and
    /// every `beyond_rules` scenario really does trip them up.
    #[test]
    fn rules_pass_ordinary_and_fail_beyond_rules_scenarios() {
        for sc in scenarios() {
            let rights: Vec<bool> = rule_decide(&sc.view)
                .iter()
                .zip(&sc.expect)
                .map(|(r, ok)| {
                    let d = guard(&sc.view, r, Source::Rule);
                    let prop = Proposal {
                        provider: d.provider,
                        action: d.action,
                        amount: d.amount,
                        confidence: 1.0,
                        reason: d.reason,
                    };
                    is_right(&sc, ok, &prop)
                })
                .collect();
            if sc.beyond_rules {
                assert!(rights.contains(&false), "{}: rules got it right", sc.name);
            } else {
                assert!(rights.iter().all(|r| *r), "{}: rules got it wrong", sc.name);
            }
        }
    }
}
