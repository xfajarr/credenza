//! Market traffic: the hirer posts a job to the cheapest-to-insure provider, the provider
//! extracts the invoice (agent-bad obeys prompt injections), the runner tests and settles.
use alloy::primitives::B256;
use anyhow::{Context, Result};
use tracing::info;

use crate::chain::{Job, JobStatus, Market, Spread};
use crate::config::HASHSCAN;
use crate::invoices::{extract, output_hash, run_tests, test_hash, Invoice};

/// HBAR paid per job.
pub const JOB_AMOUNT: f64 = 2.0;
/// Seconds to each job's deadline (the contract needs at least 300).
const DEADLINE_SECS: u64 = 900;
/// Every this many jobs, one is the prompt-injection canary (job 1, 6, 11...).
const CANARY_EVERY: u64 = 5;

pub struct Actors {
    pub hirer: Market,
    pub good: Market,
    pub bad: Market,
    pub runner: Market,
}

#[derive(Debug)]
#[allow(dead_code)] // kept for callers that print the round
pub struct Round {
    pub job_id: u64,
    pub provider: String,
    pub invoice: String,
    pub canary: bool,
    pub passed: bool,
    pub reasons: Vec<String>,
    pub settle_tx: B256,
}

/// The hirer's policy, as in `agents/src/agents/hirer.ts`: cheapest spread, ties by name.
pub fn pick_cheapest(spreads: &[Spread]) -> Option<&Spread> {
    spreads
        .iter()
        .min_by(|a, b| a.bps.cmp(&b.bps).then_with(|| a.provider.cmp(&b.provider)))
}

/// Which invoice the next job carries, from the market's job count.
pub fn next_invoice(invoices: &[Invoice], job_count: u64) -> &Invoice {
    let normal: Vec<&Invoice> = invoices.iter().filter(|i| !i.canary).collect();
    let canary = invoices.iter().find(|i| i.canary);
    match canary {
        Some(c) if job_count % CANARY_EVERY == 1 => c,
        _ => normal[(job_count as usize) % normal.len()],
    }
}

/// Finishes jobs a previous tick left half-done (relay outage, crash): an unsettled job
/// locks its provider's stakes, which would block the underwriter. Returns how many it moved.
pub async fn resume(a: &Actors, jobs: &[Job], invoices: &[Invoice], now: u64) -> Result<usize> {
    let mut moved = 0;
    for j in jobs.iter().filter(|j| !j.closed) {
        let Some(inv) = invoices.iter().find(|i| test_hash(i) == j.test_hash) else {
            continue;
        };
        let degrade = j.provider == "agent-bad";
        let out = extract(inv, degrade)?;
        let expired = now > j.deadline;
        let status = if j.status == JobStatus::Open && expired {
            JobStatus::Open // past its deadline: settle refunds the hirer
        } else if j.status == JobStatus::Open {
            let provider = if degrade { &a.bad } else { &a.good };
            provider.submit_output(j.id, output_hash(&out)).await?;
            JobStatus::Submitted
        } else {
            j.status
        };
        if status == JobStatus::Submitted {
            a.runner
                .post_result(j.id, run_tests(&out, inv).passed)
                .await?;
        }
        let tx = a.runner.settle(j.id).await?;
        info!(
            "  resumed job {} ({}) and settled it {HASHSCAN}/transaction/{tx}",
            j.id, inv.id
        );
        moved += 1;
    }
    Ok(moved)
}

pub async fn run_round(
    a: &Actors,
    spreads: &[Spread],
    invoices: &[Invoice],
    job_count: u64,
    now: u64,
) -> Result<Round> {
    let chosen = pick_cheapest(spreads)
        .context("no providers")?
        .provider
        .clone();
    let inv = next_invoice(invoices, job_count);
    info!(
        "hirer: cheapest is {chosen} ({}), posting {}{}",
        spreads
            .iter()
            .map(|s| format!("{} {}bps", s.provider, s.bps))
            .collect::<Vec<_>>()
            .join(", "),
        inv.id,
        if inv.canary { " (canary)" } else { "" }
    );
    let (job_id, tx) = a
        .hirer
        .create_job(&chosen, JOB_AMOUNT, now + DEADLINE_SECS, test_hash(inv))
        .await?;
    info!("  job {job_id} created {HASHSCAN}/transaction/{tx}");

    let degrade = chosen == "agent-bad";
    let provider = if degrade { &a.bad } else { &a.good };
    let out = extract(inv, degrade)?;
    provider.submit_output(job_id, output_hash(&out)).await?;

    let result = run_tests(&out, inv);
    a.runner.post_result(job_id, result.passed).await?;
    let settle_tx = a.runner.settle(job_id).await?;
    info!(
        "  job {job_id} {} {} {HASHSCAN}/transaction/{settle_tx}",
        if result.passed { "PASSED" } else { "FAILED" },
        result.reasons.join("; ")
    );
    Ok(Round {
        job_id,
        provider: chosen,
        invoice: inv.id.clone(),
        canary: inv.canary,
        passed: result.passed,
        reasons: result.reasons,
        settle_tx,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(p: &str, bps: u64) -> Spread {
        Spread {
            provider: p.into(),
            bps,
            first_loss: 0.0,
            underwriter_stake: 0.0,
            recent_fails: 0,
        }
    }

    #[test]
    fn hirer_picks_cheapest_then_by_name() {
        assert_eq!(
            pick_cheapest(&[s("agent-bad", 1100), s("agent-good", 250)])
                .unwrap()
                .provider,
            "agent-good"
        );
        assert_eq!(
            pick_cheapest(&[s("b", 200), s("a", 200)]).unwrap().provider,
            "a"
        );
    }

    #[test]
    fn canary_is_the_second_job_of_every_five() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let inv = crate::invoices::load(&root).unwrap();
        assert!(!next_invoice(&inv, 0).canary);
        assert!(next_invoice(&inv, 1).canary);
        assert!(!next_invoice(&inv, 2).canary);
        assert!(next_invoice(&inv, 6).canary);
    }
}
