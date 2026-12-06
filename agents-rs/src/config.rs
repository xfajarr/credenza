//! Configuration from the repo-root `.env` and `web/public/market.json`.
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use alloy::primitives::Address;
use alloy::signers::local::PrivateKeySigner;
use anyhow::{anyhow, Context, Result};
use serde::{Deserialize, Serialize};

pub const DEFAULT_RPC: &str = "https://testnet.hashio.io/api";
pub const MIRROR_URL: &str = "https://testnet.mirrornode.hedera.com/api/v1";
pub const HASHSCAN: &str = "https://hashscan.io/testnet";
/// Hedera testnet chain id.
pub const CHAIN_ID: u64 = 296;
/// Legacy gas price the relay accepts on testnet: 1820 gwei, in weibars.
pub const GAS_PRICE_WEI: u128 = 1_820_000_000_000;

/// Finds the repo root (the folder with `pnpm-workspace.yaml`) from the current dir upwards.
pub fn repo_root() -> Result<PathBuf> {
    let mut dir = std::env::current_dir()?;
    loop {
        if dir.join("pnpm-workspace.yaml").exists() {
            return Ok(dir);
        }
        if !dir.pop() {
            return Err(anyhow!("run from inside the credenza repo (no pnpm-workspace.yaml found)"));
        }
    }
}

pub fn load_env(root: &Path) {
    // A missing .env is fine when the variables come from the process environment.
    let _ = dotenvy::from_path(root.join(".env"));
}

pub fn env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.is_empty())
}

pub fn require_env(name: &str) -> Result<String> {
    env(name).ok_or_else(|| anyhow!("missing {name} in .env"))
}

pub fn signer(var: &str) -> Result<PrivateKeySigner> {
    let raw = require_env(var)?;
    let hex = raw.strip_prefix("0x").unwrap_or(&raw);
    hex.parse::<PrivateKeySigner>().with_context(|| format!("{var} is not a valid secp256k1 key"))
}

/// `web/public/market.json`: the live market the dashboard follows.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketFile {
    pub market: Address,
    pub topic_id: String,
    pub actors: BTreeMap<String, Address>,
    #[serde(default)]
    pub deployed_at: Option<u64>,
    #[serde(flatten)]
    pub rest: serde_json::Map<String, serde_json::Value>,
}

pub fn market_path(root: &Path) -> PathBuf {
    root.join("web/public/market.json")
}

pub fn read_market(root: &Path) -> Result<MarketFile> {
    let path = market_path(root);
    let text = std::fs::read_to_string(&path).with_context(|| format!("read {}", path.display()))?;
    serde_json::from_str(&text).with_context(|| format!("parse {}", path.display()))
}
