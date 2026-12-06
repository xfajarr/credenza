/**
 * HCS bridge for the Rust agent (agents-rs): reads one JSON message per stdin line,
 * submits it to HCS_TOPIC_ID as the operator, writes {"seq":"<n>"} or {"error":"..."}
 * per line to stdout. Reuses the same logger the TS bot uses, so the format is identical.
 */
import { createInterface } from "node:readline";
import { TopicMessageSubmitTransaction } from "@hashgraph/sdk";
import { operatorClient, requireEnv } from "../src/config";

const { client } = operatorClient();
const topicId = requireEnv("HCS_TOPIC_ID");

async function submit(message: string): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const resp = await new TopicMessageSubmitTransaction().setTopicId(topicId).setMessage(message).execute(client);
      return (await resp.getReceipt(client)).topicSequenceNumber!.toString();
    } catch (err) {
      lastErr = err; // testnet nodes answer BUSY under load
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  throw lastErr;
}

const out = (o: object) => process.stdout.write(JSON.stringify(o) + "\n");
out({ ready: topicId });
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  try {
    JSON.parse(line); // only valid JSON goes on the topic
    out({ seq: await submit(line) });
  } catch (e) {
    out({ error: (e as Error).message ?? String(e) });
  }
}
client.close();
process.exit(0);
