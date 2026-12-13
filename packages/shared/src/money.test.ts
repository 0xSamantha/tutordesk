import { describe, expect, it } from "vitest";
import { formatUsd, sumCents } from "./money";
import { isValidIanaTimeZone } from "./time";

describe("money", () => {
  it("formats integer cents as USD", () => {
    expect(formatUsd(12345)).toBe("$123.45");
  });

  it("rejects fractional cents", () => {
    expect(() => formatUsd(1.5)).toThrow();
  });

  it("sums cents without floating point drift", () => {
    expect(sumCents([1999, 1, 2500])).toBe(4500);
  });
});

describe("time zones", () => {
  it("accepts an IANA zone", () => {
    expect(isValidIanaTimeZone("America/Los_Angeles")).toBe(true);
  });

  it("rejects an invalid zone", () => {
    expect(isValidIanaTimeZone("Not/AZone")).toBe(false);
  });
});
