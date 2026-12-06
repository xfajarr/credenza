import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { privateKeyToAccount } from "viem/accounts";
import { AccountId, Client, PrivateKey } from "@hashgraph/sdk";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(here, "../..");
export const ENV_PATH = resolve(ROOT, ".env");

loadDotenv({ path: ENV_PATH, quiet: true });

export type Actor = "hirer" | "agent-good" | "agent-bad" | "bot";
export const ACTORS: Actor[] = ["hirer", "agent-good", "agent-bad", "bot"];

/** HBAR each actor account is topped up to before a demo run. */
export const FUNDING_TARGET: Record<Actor, number> = {
  hirer: 30,
  "agent-good": 50,
  "agent-bad": 50,
  bot: 60,
};

const envName = (actor: Actor) => actor.toUpperCase().replace("-", "_");
export const keyVar = (actor: Actor) => `${envName(actor)}_KEY`;
export const accountVar = (actor: Actor) => `${envName(actor)}_ACCOUNT_ID`;

export function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.length > 0 ? v : undefined;
}

export function requireEnv(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`Missing ${name} in ${ENV_PATH}`);
  return v;
}

export const hex = (k: string) => (k.startsWith("0x") ? k : `0x${k}`) as `0x${string}`;

export function operatorKey(): `0x${string}` {
  return hex(requireEnv("HEDERA_OPERATOR_KEY"));
}

/** Hedera SDK client paying as the operator account (setup, HCS writes). */
export function operatorClient(): { client: Client; operatorId: AccountId; operatorKey: PrivateKey } {
  const operatorId = AccountId.fromString(requireEnv("HEDERA_OPERATOR_ID"));
  const operatorKey = PrivateKey.fromStringECDSA(requireEnv("HEDERA_OPERATOR_KEY").replace(/^0x/, ""));
  return { client: Client.forTestnet().setOperator(operatorId, operatorKey), operatorId, operatorKey };
}

export function actorKey(actor: Actor): `0x${string}` {
  return hex(requireEnv(keyVar(actor)));
}

export function actorAddress(actor: Actor): `0x${string}` {
  return privateKeyToAccount(actorKey(actor)).address;
}

export const RPC_URL = () => env("HEDERA_TESTNET_RPC") ?? "https://testnet.hashio.io/api";
export const MIRROR_URL = "https://testnet.mirrornode.hedera.com/api/v1";
export const HASHSCAN = "https://hashscan.io/testnet";

/** Insert or replace KEY=value in the repo-root .env. Never logs the value. */
export function upsertEnv(name: string, value: string): void {
  const text = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, "utf8") : "";
  const line = `${name}=${value}`;
  const re = new RegExp(`^${name}=.*$`, "m");
  const next = re.test(text) ? text.replace(re, line) : `${text.replace(/\n?$/, "\n")}${line}\n`;
  writeFileSync(ENV_PATH, next, { mode: 0o600 });
  process.env[name] = value;
}
