import { defineChain } from "viem";
import { sepolia } from "viem/chains";
import { createConfig, http } from "wagmi";
import JobEscrow from "@/abi/JobEscrow.json";
import ProtectionPool from "@/abi/ProtectionPool.json";
import Settlement from "@/abi/Settlement.json";
import type { Abi } from "viem";

export const hederaTestnet = defineChain({
  id: 296, name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } },
  blockExplorers: { default: { name: "HashScan", url: "https://hashscan.io/testnet" } },
});

export const config = createConfig({
  chains: [hederaTestnet, sepolia],
  transports: { [hederaTestnet.id]: http(), [sepolia.id]: http() },
  ssr: true,
});

const env = (v?: string) => (v && v.startsWith("0x") ? (v as `0x${string}`) : undefined);
export const contracts = {
  escrow: { address: env(process.env.NEXT_PUBLIC_JOB_ESCROW), abi: JobEscrow as Abi },
  pool: { address: env(process.env.NEXT_PUBLIC_PROTECTION_POOL), abi: ProtectionPool as Abi },
  settlement: { address: env(process.env.NEXT_PUBLIC_SETTLEMENT), abi: Settlement as Abi },
};
export const isLive = !!contracts.escrow.address;
export const txUrl = (h: string) => `https://hashscan.io/testnet/transaction/${h}`;
