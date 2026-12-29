import { describe, expect, it } from "vitest";
import type { CommunityComparison } from "../../lib/api";
import { comparisonChart } from "./comparison-data";

describe("comparison chart", () => {
  it("aligns years, converts to wan and preserves missing medians", () => {
    const report = { communities: [
      { community: { id: "one" }, years: [{ year: 2026, medianPricePerPing: null }, { year: 2025, medianPricePerPing: 600000 }] },
      { community: { id: "two" }, years: [{ year: 2024, medianPricePerPing: 500000 }, { year: 2025, medianPricePerPing: 0 }] },
    ] } as CommunityComparison;
    expect(comparisonChart(report)).toEqual([{ year: 2024, one: null, two: 50 }, { year: 2025, one: 60, two: 0 }, { year: 2026, one: null, two: null }]);
  });
});
