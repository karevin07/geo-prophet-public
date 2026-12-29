import { describe, expect, it } from "vitest";
import { mortgage } from "./purchase";
import { mortgagePlanProblem, projectedBudget, projectMortgage, type MortgagePlan } from "./mortgage-plan";

const fixed = (): MortgagePlan => ({ principal: 12_000_000, rate: 2.5, years: 30, graceMonths: 0, rateChanges: [] });
const staged = (): MortgagePlan => ({ ...fixed(), graceMonths: 24, rateChanges: [{ fromMonth: 13, rate: 3 }, { fromMonth: 37, rate: 3.5 }] });
const household = { income: 140_000, living: 70_000, housing: 5000, otherDebt: 0 };

describe("mortgage grace and rate resets", () => {
  it("matches the existing fixed-rate formula with no grace or resets", () => {
    const projection = projectMortgage(fixed())!;
    expect(projection.firstPayment).toBeCloseTo(mortgage(12_000_000, 2.5, 30)!.payment, 8);
    expect(projection.periods).toHaveLength(1); expect(projection.months).toHaveLength(360);
    expect(projection.afterGracePayment).toBeNull(); expect(projection.months.at(-1)!.balance).toBe(0);
  });
  it("keeps grace within the original term and recasts on expiry", () => {
    const projection = projectMortgage({ ...fixed(), graceMonths: 24 })!;
    expect(projection.months).toHaveLength(360);
    for (const row of projection.months.slice(0, 24)) {
      expect(row.payment).toBe(25_000); expect(row.principal).toBe(0); expect(row.balance).toBe(12_000_000);
    }
    expect(projection.afterGracePayment).toBeCloseTo(mortgage(12_000_000, 2.5, 28)!.payment, 8);
    expect(projection.months[24].principal).toBeGreaterThan(0);
    expect(projection.periods.map((p) => [p.fromMonth, p.throughMonth, p.phase])).toEqual([[1, 24, "interestOnly"], [25, 360, "repayment"]]);
  });
  it("changes interest during grace and recasts on the exact reset month", () => {
    const projection = projectMortgage(staged())!;
    expect(projection.months[11].payment).toBe(25_000); expect(projection.months[12].payment).toBe(30_000);
    expect(projection.months[23].balance).toBe(12_000_000);
    expect(projection.months[24].payment).toBeCloseTo(mortgage(12_000_000, 3, 28)!.payment, 8);
    const balance = projection.months[35].balance, monthly = 0.035 / 12;
    const expected = balance * monthly / (1 - (1 + monthly) ** -324);
    expect(projection.months[36].payment).toBeCloseTo(expected, 6);
    expect(projection.periods.map((p) => [p.fromMonth, p.throughMonth])).toEqual([[1, 12], [13, 24], [25, 36], [37, 360]]);
  });
  it("applies a coincident grace expiry and reset once", () => {
    const projection = projectMortgage({ ...fixed(), graceMonths: 24, rateChanges: [{ fromMonth: 25, rate: 3 }] })!;
    expect(projection.periods).toHaveLength(2);
    expect(projection.afterGracePayment).toBeCloseTo(mortgage(12_000_000, 3, 28)!.payment, 8);
  });
  it("supports zero rates during grace and repayment, decreases and a final-month reset", () => {
    const zero = projectMortgage({ ...fixed(), rate: 0, graceMonths: 24 })!;
    expect(zero.firstPayment).toBe(0); expect(zero.afterGracePayment).toBe(12_000_000 / 336); expect(zero.totalInterest).toBe(0);
    const down = projectMortgage({ ...fixed(), rateChanges: [{ fromMonth: 13, rate: 0 }, { fromMonth: 360, rate: 5 }] })!;
    expect(down.months[12].payment).toBeCloseTo(down.months[11].balance / 348, 7);
    expect(down.months.at(-1)!.principal).toBeCloseTo(down.months.at(-2)!.balance, 8);
    expect(down.months.at(-1)!.balance).toBe(0);
  });
  it("pays the principal once and reconciles total payments for all supported extremes", () => {
    for (const plan of [fixed(), staged(), { ...fixed(), rate: 1e-12 }, { ...fixed(), years: 1, graceMonths: 11 }, { ...fixed(), years: 50, rate: 100 }]) {
      const p = projectMortgage(plan)!;
      expect(p.months.at(-1)!.balance).toBe(0);
      expect(p.months.reduce((sum, r) => sum + r.principal, 0)).toBeCloseTo(plan.principal!, 4);
      expect(p.totalPaid).toBeCloseTo(plan.principal! + p.totalInterest, 3);
      for (const row of p.months) { expect(row.balance).toBeGreaterThanOrEqual(0); expect(row.payment).toBeCloseTo(row.principal + row.interest, 8); }
      if (!plan.rateChanges.length && plan.graceMonths === 0) expect(p.maxPayment).toBeCloseTo(p.firstPayment, 3);
    }
  });
  it("keeps cash purchases valid without loan assumptions", () => {
    const p = projectMortgage({ principal: 0, years: null, rate: null, graceMonths: null, rateChanges: [] })!;
    expect(p.months).toEqual([]); expect(p.maxPayment).toBe(0); expect(p.totalInterest).toBe(0);
    expect(projectedBudget(p, household)!.lowest).toBe(65_000);
  });
  it("reports all-period peak and worst budget rather than only the low grace payment", () => {
    const p = projectMortgage(staged())!, budget = projectedBudget(p, household)!;
    expect(p.maxPayment).toBeCloseTo(Math.max(...p.months.map((r) => r.payment)), 8);
    expect(budget.first).toBe(40_000); expect(budget.lowest).toBeLessThan(budget.first);
    expect(budget.lowest).toBeCloseTo(65_000 - p.maxPayment, 8);
    expect(budget.afterGrace).toBeCloseTo(65_000 - p.afterGracePayment!, 8);
    expect(projectedBudget(p, { ...household, income: null })).toBeNull();
    expect(projectedBudget(p, { ...household, income: 0 })!.lowest).toBeLessThan(0);
    expect(projectedBudget(null, household)).toBeNull();
  });
  it.each([
    { principal: null }, { principal: -1 }, { rate: null }, { rate: Infinity }, { rate: 101 },
    { years: null }, { years: 0 }, { years: 1.5 }, { years: 51 },
    { graceMonths: null }, { graceMonths: -1 }, { graceMonths: 1.5 }, { graceMonths: 360 },
    { rateChanges: [{ fromMonth: 1, rate: 3 }] }, { rateChanges: [{ fromMonth: null, rate: 3 }] },
    { rateChanges: [{ fromMonth: 361, rate: 3 }] }, { rateChanges: [{ fromMonth: 13.5, rate: 3 }] },
    { rateChanges: [{ fromMonth: 13, rate: null }] }, { rateChanges: [{ fromMonth: 13, rate: -1 }] },
    { rateChanges: [{ fromMonth: 13, rate: 3 }, { fromMonth: 13, rate: 4 }] },
    { rateChanges: [{ fromMonth: 25, rate: 3 }, { fromMonth: 13, rate: 4 }] },
    { rateChanges: Array.from({ length: 6 }, (_, i) => ({ fromMonth: i + 2, rate: 3 })) },
  ])("does not calculate incomplete or invalid terms: %j", (patch) => {
    const plan = { ...fixed(), ...patch };
    expect(mortgagePlanProblem(plan)).not.toBeNull(); expect(projectMortgage(plan)).toBeNull();
  });
});
