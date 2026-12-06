import { describe, expect, it } from "vitest";
import { fromTinybars, toTinybars } from "../src/market/hedera";

describe("HBAR unit conversion", () => {
  it("converts HBAR to tinybars, the unit the contract sees as msg.value", () => {
    expect(toTinybars(1)).toBe(100_000_000n);
    expect(toTinybars(0.05)).toBe(5_000_000n);
    expect(fromTinybars(1_950_000_00n)).toBe(1.95);
  });
});
