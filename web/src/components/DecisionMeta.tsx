"use client";

// Shows who made an underwriter decision (model, guardrail or rule fallback), how sure it was,
// the HBAR moved, and the evidence it saw (expandable). All fields are optional for old messages.
import type { Decision } from "../data/hedera";

type D = Partial<Pick<Decision, "by" | "model" | "confidence" | "amount" | "inputs">> & { action: string };

// display names for model ids served by the underwriter
const MODEL_NAME: Record<string, string> = { "berryken-main": "qwen 3.8" };

const LABEL = { llm: "LLM", guardrail: "guardrail", rule: "rule" } as const;
const TITLE = {
  llm: "The model made this call",
  guardrail: "Code guardrails overrode the model",
  rule: "Rule fallback (model unreachable)",
} as const;

export default function DecisionMeta({ d }: { d: D }) {
  const hasAmount = d.amount !== undefined && (d.action === "add" || d.action === "withdraw");
  if (!d.by && d.confidence === undefined && !hasAmount && !d.inputs) return null;
  return (
    <span className="dmeta">
      {d.by && (
        <span className={`by ${d.by}`} title={TITLE[d.by]}>
          {LABEL[d.by] ?? d.by}
          {d.model && d.model !== "rules" && <em>{MODEL_NAME[d.model] ?? d.model}</em>}
        </span>
      )}
      {d.confidence !== undefined && <span className="conf" title="model confidence">{Math.round(d.confidence * 100)}%</span>}
      {hasAmount && <span className="amt">{d.action === "withdraw" ? "−" : "+"}{d.amount!.toFixed(2)} HBAR</span>}
      {d.inputs && (
        <details className="inputs">
          <summary>inputs</summary>
          <code>{d.inputs}</code>
        </details>
      )}
    </span>
  );
}
