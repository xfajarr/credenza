//! `credenza-agent`: the Credenza underwriter agent on Hedera testnet.
//!
//!   credenza-agent live              # traffic + underwriter, every LIVE_INTERVAL seconds
//!   credenza-agent live --no-traffic # underwriter only
//!   credenza-agent once [--traffic]  # one underwriter decision (after one job with --traffic)
mod agent;
mod bench;
mod chain;
mod config;
mod hcs;
mod invoices;
mod llm;
mod policy;
mod traffic;

use std::time::Duration;

use anyhow::Result;
use clap::{Parser, Subcommand};
use tracing::{error, info};

#[derive(Parser)]
#[command(
    name = "credenza-agent",
    about = "LLM underwriter agent for the Credenza market on Hedera"
)]
struct Cli {
    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Loop forever: one job through the market, then one underwriter decision, per tick.
    Live {
        /// Only run the underwriter; post no jobs.
        #[arg(long)]
        no_traffic: bool,
        /// Seconds between ticks (default LIVE_INTERVAL or 20).
        #[arg(long)]
        interval: Option<u64>,
    },
    /// Benchmark the configured models (LLM_*, LLM2_*) on graded market scenarios.
    Bench,
    /// Dry run: show what the model would do on the live market. No transactions, no HCS.
    Ask,
    /// One tick and exit.
    Once {
        /// Run one job through the market before deciding.
        #[arg(long)]
        traffic: bool,
    },
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .with_target(false)
        .init();
    let cli = Cli::parse();
    let root = config::repo_root()?;
    config::load_env(&root);
    if matches!(cli.cmd, Cmd::Bench) {
        return bench::bench(&root).await;
    }
    let mut agent = agent::Agent::new(root).await?;

    match cli.cmd {
        Cmd::Once { traffic } => agent.tick(traffic).await,
        Cmd::Ask => agent.ask().await,
        Cmd::Bench => unreachable!("handled above"),
        Cmd::Live {
            no_traffic,
            interval,
        } => {
            let secs = interval
                .or_else(|| config::env("LIVE_INTERVAL").and_then(|v| v.parse().ok()))
                .unwrap_or(20);
            info!(
                "live: market {} every {secs}s, traffic {}",
                agent.market_address(),
                !no_traffic
            );
            loop {
                if let Err(e) = agent.tick(!no_traffic).await {
                    error!("tick failed: {e:#}");
                }
                tokio::time::sleep(Duration::from_secs(secs)).await;
            }
        }
    }
}
