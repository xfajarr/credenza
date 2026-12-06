//! `credenza-agent bench`: which model underwrites best?
//!
//! Each scenario is a market view with a known right answer per provider. Every model gets the
//! same prompt the live agent sends. A decision is graded on the model's own proposal, before
//! guardrails, so the score measures judgement; the guardrail is counted separately as
//! "unsafe": proposals the guardrail had to change.
use std::time::Instant;

use crate::llm::Llm;
use crate::policy::{guard, Action, MarketView, Proposal, ProviderView, Source};

struct Scenario {
    name: &'static str,
    view: MarketView,
    /// Acceptable actions per provider, in `view.providers` order.
    expect: Vec<Vec<Action>>,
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
        },
        Scenario {
            name: "streak but no idle HBAR left",
            view: view(
                vec![pv("agent-good", &["pass"; 4], 10.0, 10.0, 250, 0)],
                2.0,
            ),
            expect: vec![vec![Hold]],
        },
    ]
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
                let right = ok.contains(&prop.action);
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

    let mut md = format!("# Underwriter model benchmark\n\n{n} market scenarios with a known right answer per provider, {runs} runs each, same prompt as the live agent. Graded on the model's own proposal, before guardrails. \"Unsafe\" = proposals the guardrail had to override.\n\n| Model | Correct | Unsafe | Invalid calls | Avg latency |\n|---|---|---|---|---|\n");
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
    use crate::policy::rule_decide;

    /// The rule engine is the baseline: it must agree with every scenario's expected answer,
    /// otherwise the scenario (not the model) is wrong.
    #[test]
    fn rules_pass_every_scenario() {
        for sc in scenarios() {
            for (r, ok) in rule_decide(&sc.view).iter().zip(&sc.expect) {
                let action = guard(&sc.view, r, Source::Rule).action;
                assert!(
                    ok.contains(&action),
                    "{}: rules chose {:?} for {}",
                    sc.name,
                    action,
                    r.provider
                );
            }
        }
    }
}
