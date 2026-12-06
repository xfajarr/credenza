import { TopicMessageSubmitTransaction, type Client } from "@hashgraph/sdk";
import type { BotDecision } from "@credenza/shared";
import type { DecisionLogger } from "./bot";
import { MIRROR_URL } from "./config";

/** Writes each bot decision as one JSON message to an HCS topic; returns its sequence number. */
export class HcsDecisionLogger implements DecisionLogger {
  readonly sent: { decision: BotDecision; sequence: string }[] = [];

  constructor(private readonly client: Client, readonly topicId: string) {}

  async log(d: BotDecision): Promise<string> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const resp = await new TopicMessageSubmitTransaction()
          .setTopicId(this.topicId)
          .setMessage(JSON.stringify(d))
          .execute(this.client);
        const receipt = await resp.getReceipt(this.client);
        const sequence = receipt.topicSequenceNumber!.toString();
        this.sent.push({ decision: d, sequence });
        return sequence;
      } catch (err) {
        lastErr = err; // testnet nodes answer BUSY under load
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    throw lastErr;
  }
}

export interface TopicMessage {
  sequence: number;
  consensusTimestamp: string;
  decision: BotDecision;
}

/** Reads bot decisions back from the mirror node, newest last. */
export async function readTopic(topicId: string, limit = 50): Promise<TopicMessage[]> {
  const res = await fetch(`${MIRROR_URL}/topics/${topicId}/messages?limit=${limit}&order=desc`);
  if (!res.ok) throw new Error(`mirror node ${res.status} for topic ${topicId}`);
  const body = (await res.json()) as { messages: { sequence_number: number; consensus_timestamp: string; message: string }[] };
  return body.messages
    .map((m) => {
      try {
        return {
          sequence: m.sequence_number,
          consensusTimestamp: m.consensus_timestamp,
          decision: JSON.parse(Buffer.from(m.message, "base64").toString("utf8")) as BotDecision,
        };
      } catch {
        return undefined;
      }
    })
    .filter((m): m is TopicMessage => !!m)
    .reverse();
}
