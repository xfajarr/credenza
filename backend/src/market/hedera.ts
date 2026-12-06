import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hederaTestnet } from "viem/chains";
import type { Job, JobStatus, MarketClient, Spread } from "@credenza/shared";
import { marketAbi } from "./abi";
import { RPC_URL } from "../config";

/** Tinybars per HBAR. Inside the contract msg.value and every amount are tinybars. */
export const TINYBARS = 100_000_000;
/** The JSON-RPC relay takes values in weibars: 1 tinybar = 1e10 weibar. */
const WEIBAR_PER_TINYBAR = 10_000_000_000n;

export const toTinybars = (hbar: number) => BigInt(Math.round(hbar * TINYBARS));
export const fromTinybars = (t: bigint) => Number(t) / TINYBARS;
const toWeibar = (hbar: number) => toTinybars(hbar) * WEIBAR_PER_TINYBAR;

const STATUS: JobStatus[] = ["open", "submitted", "passed", "failed"];

export function publicClient(): PublicClient {
  return createPublicClient({ chain: hederaTestnet, transport: http(RPC_URL(), { retryCount: 4, timeout: 30_000 }) });
}

/**
 * Waits until the relay's latest block has reached `block`. The relay answers reads
 * from the mirror node, which trails consensus by a few seconds, so a read sent right
 * after a receipt can still see the old state.
 */
export async function waitForBlock(pub: PublicClient, block: bigint, timeoutMs = 30_000): Promise<void> {
  const start = Date.now();
  while ((await pub.getBlockNumber({ cacheTime: 0 })) < block) {
    if (Date.now() - start > timeoutMs) throw new Error(`relay did not reach block ${block} in ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

export function walletFor(key: Hex) {
  return createWalletClient({
    account: privateKeyToAccount(key),
    chain: hederaTestnet,
    transport: http(RPC_URL(), { retryCount: 4, timeout: 60_000 }),
  });
}

export interface HederaMarketOptions {
  address: Hex;
  /** Name → EVM address for every actor that can appear as hirer or provider. */
  names: Record<string, Hex>;
  pub?: PublicClient;
}

/**
 * MarketClient over CredenzaMarket on Hedera, signing as one actor. Amounts in and
 * out are HBAR numbers; providers are referred to by name. Every write waits for its
 * receipt and for the relay to reach that block, so the next read sees it.
 */
export class HederaMarketClient implements MarketClient {
  readonly address: Hex;
  readonly account;
  private readonly pub: PublicClient;
  private readonly wallet;
  private readonly byName: Record<string, Hex>;
  private readonly byAddress: Record<string, string>;
  /** Last tx hash seen for each job, shared by every client of the same market. */
  static readonly jobTx = new Map<string, Hex>();

  constructor(key: Hex, opts: HederaMarketOptions) {
    this.address = opts.address;
    this.wallet = walletFor(key);
    this.account = this.wallet.account;
    this.pub = opts.pub ?? publicClient();
    this.byName = opts.names;
    this.byAddress = Object.fromEntries(Object.entries(opts.names).map(([n, a]) => [a.toLowerCase(), n]));
  }

  private addr(name: string): Hex {
    const a = this.byName[name];
    if (!a) throw new Error(`unknown actor ${name}`);
    return a;
  }

  private nameOf(address: string): string {
    return this.byAddress[address.toLowerCase()] ?? address;
  }

  private async write(
    functionName: string,
    args: readonly unknown[],
    valueHbar = 0,
    jobId?: number,
  ): Promise<TransactionReceipt> {
    const hash = await this.wallet.writeContract({
      address: this.address,
      abi: marketAbi,
      functionName: functionName as never,
      args: args as never,
      value: valueHbar ? toWeibar(valueHbar) : undefined,
      chain: hederaTestnet,
      account: this.account,
    });
    const receipt = await this.pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== "success") throw new Error(`${functionName} reverted: ${hash}`);
    if (jobId !== undefined) HederaMarketClient.jobTx.set(`${this.address}:${jobId}`, hash);
    await waitForBlock(this.pub, receipt.blockNumber);
    return receipt;
  }

  async createJob(provider: string, amount: number, deadline: number, testHash: string): Promise<number> {
    const receipt = await this.write("createJob", [this.addr(provider), BigInt(deadline), testHash as Hex], amount);
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== this.address.toLowerCase()) continue;
      try {
        const ev = decodeEventLog({ abi: marketAbi, data: log.data, topics: log.topics });
        if (ev.eventName === "JobCreated") {
          const id = Number(ev.args.id);
          HederaMarketClient.jobTx.set(`${this.address}:${id}`, receipt.transactionHash);
          return id;
        }
      } catch {}
    }
    throw new Error(`createJob ${receipt.transactionHash} emitted no JobCreated`);
  }

  async submitOutput(jobId: number, outputHash: string): Promise<void> {
    await this.write("submitOutput", [BigInt(jobId), outputHash as Hex], 0, jobId);
  }

  async postResult(jobId: number, passed: boolean): Promise<void> {
    await this.write("postResult", [BigInt(jobId), passed], 0, jobId);
  }

  async settle(jobId: number): Promise<void> {
    await this.write("settle", [BigInt(jobId)], 0, jobId);
  }

  async stakeFirstLoss(_provider: string, amount: number): Promise<void> {
    await this.write("stakeFirstLoss", [], amount);
  }

  async stakeUnderwriter(provider: string, amount: number): Promise<void> {
    await this.write("stakeUnderwriter", [this.addr(provider)], amount);
  }

  async requestWithdraw(provider: string): Promise<void> {
    await this.write("requestWithdraw", [this.addr(provider)]);
  }

  async withdrawFirstLoss(): Promise<void> {
    await this.write("withdrawFirstLoss", []);
  }

  async backingOf(provider: string, underwriter: Hex): Promise<number> {
    const b = await this.pub.readContract({
      address: this.address, abi: marketAbi, functionName: "backingOf", args: [this.addr(provider), underwriter],
    });
    return fromTinybars(b);
  }

  async getSpread(provider: string): Promise<Spread> {
    const [bps, firstLoss, backing, fails] = await this.pub.readContract({
      address: this.address, abi: marketAbi, functionName: "getSpread", args: [this.addr(provider)],
    });
    return {
      provider,
      bps: Number(bps),
      firstLoss: fromTinybars(firstLoss),
      underwriterStake: fromTinybars(backing),
      recentFails: Number(fails),
    };
  }

  async listJobs(): Promise<Job[]> {
    const count = Number(
      await this.pub.readContract({ address: this.address, abi: marketAbi, functionName: "jobCount" }),
    );
    const jobs = await Promise.all(
      Array.from({ length: count }, (_, id) =>
        this.pub.readContract({ address: this.address, abi: marketAbi, functionName: "getJob", args: [BigInt(id)] }),
      ),
    );
    return jobs.map((j, id) => ({
      id,
      hirer: this.nameOf(j.hirer),
      provider: this.nameOf(j.provider),
      amount: fromTinybars(j.amount),
      deadline: Number(j.deadline),
      testHash: j.testHash,
      status: STATUS[j.status]!,
      txHash: HederaMarketClient.jobTx.get(`${this.address}:${id}`),
    }));
  }
}
