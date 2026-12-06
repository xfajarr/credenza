/**
 * Creates and funds the demo actors on Hedera testnet, and the HCS topic the
 * underwriter bot writes to. Safe to re-run: existing accounts are only topped up.
 *
 * Every new key is written to the repo-root .env BEFORE any HBAR is sent to it.
 * Keys are never printed.
 */
import {
  AccountCreateTransaction,
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TopicCreateTransaction,
  TransferTransaction,
} from "@hashgraph/sdk";
import { pathToFileURL } from "node:url";
import {
  ACTORS,
  FUNDING_TARGET,
  HASHSCAN,
  MIRROR_URL,
  accountVar,
  actorAddress,
  env,
  keyVar,
  requireEnv,
  upsertEnv,
} from "../src/config";

export function operatorClient(): { client: Client; operatorId: AccountId; operatorKey: PrivateKey } {
  const operatorId = AccountId.fromString(requireEnv("HEDERA_OPERATOR_ID"));
  const operatorKey = PrivateKey.fromStringECDSA(requireEnv("HEDERA_OPERATOR_KEY").replace(/^0x/, ""));
  const client = Client.forTestnet().setOperator(operatorId, operatorKey);
  return { client, operatorId, operatorKey };
}

async function mirrorBalance(accountId: string): Promise<number> {
  const res = await fetch(`${MIRROR_URL}/accounts/${accountId}`);
  if (!res.ok) throw new Error(`mirror node ${res.status} for ${accountId}`);
  const body = (await res.json()) as { balance: { balance: number } };
  return body.balance.balance / 1e8;
}

async function main() {
  const { client, operatorId, operatorKey } = operatorClient();
  console.log(`Operator ${operatorId.toString()}`);

  for (const actor of ACTORS) {
    let accountId = env(accountVar(actor));
    let created = false;
    if (!env(keyVar(actor)) || !accountId) {
      created = true;
      const key = PrivateKey.generateECDSA();
      upsertEnv(keyVar(actor), key.toStringRaw()); // persisted before funding
      const tx = await new AccountCreateTransaction()
        .setECDSAKeyWithAlias(key)
        .setInitialBalance(new Hbar(FUNDING_TARGET[actor]))
        .freezeWith(client)
        .sign(key);
      const receipt = await (await tx.execute(client)).getReceipt(client);
      accountId = receipt.accountId!.toString();
      upsertEnv(accountVar(actor), accountId);
      console.log(`created ${actor.padEnd(10)} ${accountId}`);
    }

    // Balance from the mirror node: node queries return BUSY under testnet load.
    // A new account was created at its target; the mirror node may not show it yet.
    const have = created ? FUNDING_TARGET[actor] : await mirrorBalance(accountId);
    const target = FUNDING_TARGET[actor];
    if (have < target) {
      const top = Math.ceil((target - have) * 100) / 100;
      await (
        await new TransferTransaction()
          .addHbarTransfer(operatorId, new Hbar(-top))
          .addHbarTransfer(accountId, new Hbar(top))
          .execute(client)
      ).getReceipt(client);
      console.log(`topped up ${actor.padEnd(10)} +${top} HBAR`);
    }
    console.log(`${actor.padEnd(10)} ${accountId} ${actorAddress(actor)} ${HASHSCAN}/account/${accountId}`);
  }

  if (!env("HCS_TOPIC_ID")) {
    const tx = await new TopicCreateTransaction()
      .setTopicMemo("credenza: underwriter bot decisions")
      .setAdminKey(operatorKey.publicKey)
      .setSubmitKey(operatorKey.publicKey)
      .execute(client);
    const topicId = (await tx.getReceipt(client)).topicId!.toString();
    upsertEnv("HCS_TOPIC_ID", topicId);
    console.log(`created HCS topic ${topicId}`);
  }
  console.log(`HCS topic ${env("HCS_TOPIC_ID")} ${HASHSCAN}/topic/${env("HCS_TOPIC_ID")}`);
  client.close();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error("setup failed:", err?.message ?? err);
    process.exit(1);
  });
}
