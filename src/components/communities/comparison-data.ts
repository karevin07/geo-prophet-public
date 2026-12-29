import type { CommunityComparison } from "../../lib/api";

export function comparisonChart(report: CommunityComparison): Record<string, number | null>[] {
  const years = [...new Set(report.communities.flatMap((item) => item.years.map((point) => point.year)))].sort((a, b) => a - b);
  return years.map((year) => ({ year, ...Object.fromEntries(report.communities.map((item) => {
    const point = item.years.find((value) => value.year === year);
    return [item.community.id, point?.medianPricePerPing == null ? null : point.medianPricePerPing / 10000];
  })) }));
}
