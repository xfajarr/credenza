//! CredenzaMarket client over the Hedera JSON-RPC relay, signing as one actor.
//!
//! Hedera EVM quirks handled here:
//! - Inside the contract every amount (msg.value, stakes, balances) is in tinybars (8 decimals).
//! - The relay takes and reports value in weibars (18 decimals): 1 tinybar = 1e10 weibar.
//! - Legacy transactions at 1820 gwei; the relay rejects a lower gas price.
//! - The relay answers reads from the mirror node, a few seconds behind consensus, so every
//!   write waits until the relay's latest block has reached the receipt's block.
use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use alloy::network::EthereumWallet;
use alloy::primitives::{Address, B256, U256};
use alloy::providers::{DynProvider, Provider, ProviderBuilder};
use alloy::rpc::types::TransactionReceipt;
use alloy::signers::local::PrivateKeySigner;
use alloy::sol;
use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;

use crate::config::GAS_PRICE_WEI;

sol!(
    #[sol(rpc)]
    #[derive(Debug)]
    CredenzaMarket,
    "../contracts/abi/CredenzaMarket.json"
);

pub const TINYBARS_PER_HBAR: f64 = 100_000_000.0;
const WEIBAR_PER_TINYBAR: u64 = 10_000_000_000;

pub fn hbar_to_tinybar(hbar: f64) -> U256 {
    U256::from((hbar * TINYBARS_PER_HBAR).round() as u128)
}
pub fn tinybar_to_hbar(t: U256) -> f64 {
    t.to::<u128>() as f64 / TINYBARS_PER_HBAR
}
pub fn hbar_to_weibar(hbar: f64) -> U256 {
    hbar_to_tinybar(hbar) * U256::from(WEIBAR_PER_TINYBAR)
}
pub fn weibar_to_hbar(w: U256) -> f64 {
    tinybar_to_hbar(w / U256::from(WEIBAR_PER_TINYBAR))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum JobStatus {
    Open,
    Submitted,
    Passed,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: u64,
    pub hirer: String,
    pub provider: String,
    pub amount: f64,
    pub deadline: u64,
    pub test_hash: B256,
    pub status: JobStatus,
    /// The contract's own `settled` flag: escrow paid out.
    #[serde(skip)]
    pub closed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tx_hash: Option<B256>,
}

impl Job {
    pub fn settled(&self) -> bool {
        matches!(self.status, JobStatus::Passed | JobStatus::Failed)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Spread {
    pub provider: String,
    pub bps: u64,
    pub first_loss: f64,
    pub underwriter_stake: f64,
    pub recent_fails: u64,
}

/// One actor's view of the market. Providers are referred to by name ("agent-good").
#[derive(Clone)]
pub struct Market {
    #[allow(dead_code)]
    pub address: Address,
    pub me: Address,
    provider: DynProvider,
    market: CredenzaMarket::CredenzaMarketInstance<DynProvider>,
    names: BTreeMap<String, Address>,
}

impl Market {
    pub fn new(
        rpc: &str,
        signer: PrivateKeySigner,
        address: Address,
        names: BTreeMap<String, Address>,
    ) -> Result<Self> {
        let me = signer.address();
        // Nonces are fetched per transaction: the default cached manager keeps counting after a
        // send the relay rejected, and every later transaction then fails with WRONG_NONCE.
        let provider = ProviderBuilder::new()
            .disable_recommended_fillers()
            .with_gas_estimation()
            .with_simple_nonce_management()
            .fetch_chain_id()
            .wallet(EthereumWallet::from(signer))
            .connect_http(rpc.parse().context("bad RPC url")?)
            .erased();
        let market = CredenzaMarket::new(address, provider.clone());
        Ok(Self {
            address,
            me,
            provider,
            market,
            names,
        })
    }

    fn contract(&self) -> &CredenzaMarket::CredenzaMarketInstance<DynProvider> {
        &self.market
    }

    pub fn addr(&self, name: &str) -> Result<Address> {
        self.names
            .get(name)
            .copied()
            .ok_or_else(|| anyhow!("unknown actor {name}"))
    }

    fn name_of(&self, a: Address) -> String {
        self.names
            .iter()
            .find(|(_, v)| **v == a)
            .map(|(k, _)| k.clone())
            .unwrap_or_else(|| a.to_string())
    }

    /// Waits until the relay's latest block reaches `block`, so the next read sees the write.
    async fn wait_for_block(&self, block: u64) -> Result<()> {
        let start = Instant::now();
        while self.provider.get_block_number().await? < block {
            if start.elapsed() > Duration::from_secs(30) {
                bail!("relay did not reach block {block} in 30s");
            }
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
        Ok(())
    }

    async fn finish(
        &self,
        what: &str,
        pending: alloy::providers::PendingTransactionBuilder<alloy::network::Ethereum>,
    ) -> Result<TransactionReceipt> {
        let hash = *pending.tx_hash();
        let receipt = match pending
            .with_timeout(Some(Duration::from_secs(90)))
            .get_receipt()
            .await
        {
            Ok(r) => r,
            // The relay answers 5xx under load even when the transaction went through: poll.
            Err(first) => self
                .poll_receipt(hash)
                .await
                .with_context(|| format!("{what} {hash}: no receipt ({first})"))?,
        };
        if !receipt.status() {
            bail!("{what} reverted: {hash}");
        }
        if let Some(b) = receipt.block_number {
            self.wait_for_block(b).await?;
        }
        Ok(receipt)
    }

    async fn poll_receipt(&self, hash: B256) -> Result<TransactionReceipt> {
        for _ in 0..30 {
            if let Ok(Some(r)) = self.provider.get_transaction_receipt(hash).await {
                return Ok(r);
            }
            tokio::time::sleep(Duration::from_secs(3)).await;
        }
        bail!("receipt not found after 90s")
    }

    pub async fn balance_hbar(&self) -> Result<f64> {
        Ok(weibar_to_hbar(self.provider.get_balance(self.me).await?))
    }

    /// Retries a send that failed before it reached consensus (relay 5xx, gas price lookup).
    async fn send_retry<F, Fut>(&self, what: &str, mut f: F) -> Result<TransactionReceipt>
    where
        F: FnMut() -> Fut,
        Fut: std::future::Future<
            Output = Result<
                alloy::providers::PendingTransactionBuilder<alloy::network::Ethereum>,
                alloy::contract::Error,
            >,
        >,
    {
        let mut last = None;
        for attempt in 0..5u64 {
            match f().await {
                Ok(pending) => return self.finish(what, pending).await,
                Err(e) => {
                    let msg = e.to_string();
                    let transient = [
                        "gas price",
                        "503",
                        "504",
                        "502",
                        "-32020",
                        "timed out",
                        "error sending request",
                        "upstream",
                    ]
                    .iter()
                    .any(|k| msg.contains(k));
                    if !transient {
                        return Err(anyhow!("{what}: {msg}"));
                    }
                    tracing::warn!("{what}: relay error, retrying ({msg})");
                    last = Some(msg);
                    tokio::time::sleep(Duration::from_secs(3 * (attempt + 1))).await;
                }
            }
        }
        bail!("{what}: relay kept failing: {}", last.unwrap_or_default())
    }

    pub async fn create_job(
        &self,
        provider: &str,
        amount_hbar: f64,
        deadline: u64,
        test_hash: B256,
    ) -> Result<(u64, B256)> {
        let call = self
            .contract()
            .createJob(self.addr(provider)?, deadline, test_hash)
            .value(hbar_to_weibar(amount_hbar))
            .gas_price(GAS_PRICE_WEI);
        let receipt = self.send_retry("createJob", || call.send()).await?;
        let id = receipt
            .inner
            .logs()
            .iter()
            .find_map(|l| l.log_decode::<CredenzaMarket::JobCreated>().ok())
            .map(|l| l.inner.data.id.to::<u64>())
            .ok_or_else(|| {
                anyhow!(
                    "createJob {} emitted no JobCreated",
                    receipt.transaction_hash
                )
            })?;
        Ok((id, receipt.transaction_hash))
    }

    pub async fn submit_output(&self, id: u64, output_hash: B256) -> Result<B256> {
        let call = self
            .contract()
            .submitOutput(U256::from(id), output_hash)
            .gas_price(GAS_PRICE_WEI);
        Ok(self
            .send_retry("submitOutput", || call.send())
            .await?
            .transaction_hash)
    }

    pub async fn post_result(&self, id: u64, passed: bool) -> Result<B256> {
        let call = self
            .contract()
            .postResult(U256::from(id), passed)
            .gas_price(GAS_PRICE_WEI);
        Ok(self
            .send_retry("postResult", || call.send())
            .await?
            .transaction_hash)
    }

    pub async fn settle(&self, id: u64) -> Result<B256> {
        let call = self
            .contract()
            .settle(U256::from(id))
            .gas_price(GAS_PRICE_WEI);
        Ok(self
            .send_retry("settle", || call.send())
            .await?
            .transaction_hash)
    }

    pub async fn stake_underwriter(&self, provider: &str, amount_hbar: f64) -> Result<B256> {
        let call = self
            .contract()
            .stakeUnderwriter(self.addr(provider)?)
            .value(hbar_to_weibar(amount_hbar))
            .gas_price(GAS_PRICE_WEI);
        Ok(self
            .send_retry("stakeUnderwriter", || call.send())
            .await?
            .transaction_hash)
    }

    pub async fn request_withdraw(&self, provider: &str) -> Result<B256> {
        let call = self
            .contract()
            .requestWithdraw(self.addr(provider)?)
            .gas_price(GAS_PRICE_WEI);
        Ok(self
            .send_retry("requestWithdraw", || call.send())
            .await?
            .transaction_hash)
    }

    pub async fn backing_of(&self, provider: &str, who: Address) -> Result<f64> {
        let b = self
            .contract()
            .backingOf(self.addr(provider)?, who)
            .call()
            .await?;
        Ok(tinybar_to_hbar(b))
    }

    pub async fn open_jobs(&self, provider: &str) -> Result<u64> {
        Ok(self
            .contract()
            .openJobs(self.addr(provider)?)
            .call()
            .await?
            .to::<u64>())
    }

    pub async fn get_spread(&self, provider: &str) -> Result<Spread> {
        let r = self
            .contract()
            .getSpread(self.addr(provider)?)
            .call()
            .await?;
        Ok(Spread {
            provider: provider.to_string(),
            bps: r.bps.to::<u64>(),
            first_loss: tinybar_to_hbar(r.firstLoss),
            underwriter_stake: tinybar_to_hbar(r.backing),
            recent_fails: r.recentFails.to::<u64>(),
        })
    }

    pub async fn list_jobs(&self) -> Result<Vec<Job>> {
        let count = self.contract().jobCount().call().await?.to::<u64>();
        let mut jobs = Vec::with_capacity(count as usize);
        for id in 0..count {
            let j = self.contract().getJob(U256::from(id)).call().await?;
            let status = match j.status {
                0 => JobStatus::Open,
                1 => JobStatus::Submitted,
                2 => JobStatus::Passed,
                _ => JobStatus::Failed,
            };
            jobs.push(Job {
                id,
                hirer: self.name_of(j.hirer),
                provider: self.name_of(j.provider),
                amount: tinybar_to_hbar(j.amount),
                deadline: j.deadline,
                test_hash: j.testHash,
                status,
                closed: j.settled,
                tx_hash: None,
            });
        }
        Ok(jobs)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hbar_units_round_trip() {
        assert_eq!(hbar_to_tinybar(2.0), U256::from(200_000_000u64));
        assert_eq!(hbar_to_weibar(1.0), U256::from(10u128.pow(18)));
        assert_eq!(
            weibar_to_hbar(U256::from(10u128.pow(18)) * U256::from(3u8)),
            3.0
        );
        assert_eq!(tinybar_to_hbar(U256::from(1_005_000_000u64)), 10.05);
    }
}
