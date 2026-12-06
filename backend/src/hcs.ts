import { TopicMessageSubmitTransaction, type Client } from "@hashgraph/sdk";
import type { BotDecision } from "@credenza/shared";
import type { DecisionLogger } from "./bot";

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
