import { describe, expect, it } from "vitest";
import { projectMortgage } from "./mortgage-plan";
import { emptyPurchases, newPurchaseCase, parsePurchases, purchaseSummary } from "./purchase";
import { calculatePurchaseBudget, comparePurchaseCases, createBudgetCase, type PurchaseBudget } from "./purchase-planning";

const budget = (): PurchaseBudget => ({ availableCash: 5_000_000, reserve: 500_000, fees: 300_000, renovation: 200_000, maxMonthlyPayment: 50_000, income: 140_000, living: 70_000, housing: 5000, otherDebt: 0, minimumMonthlyRemaining: 10_000, loanToPriceLimit: null, loan: { rate: 2.5, years: 30, graceMonths: 0, rateChanges: [] } });
function twoCases() {
  const a = newPurchaseCase("Synthetic A", "A"), b = newPurchaseCase("Synthetic B", "B");
  return { cases: [a, b], selections: [a, b].map((home) => ({ caseId: home.id, scenarioId: home.scenarios[0].id })) };
}

describe("saved cross-property comparison", () => {
  it("resolves each explicitly selected saved scenario without mutating private data", () => {
    const { cases, selections } = twoCases(), before = structuredClone(cases);
    const result = comparePurchaseCases(cases, selections);
    expect(result.problem).toBeNull(); expect(result.cases).toHaveLength(2);
    if (result.problem) return;
    expect(result.differentHousehold).toBe(false); expect(result.cases[0].summary.maxPayment).toBeNull();
    expect(cases).toEqual(before);
  });
  it("flags different household and financing assumptions", () => {
    const { cases, selections } = twoCases();
    cases[1].scenarios[0].income = 120_000; cases[1].scenarios[0].graceMonths = 24;
    const result = comparePurchaseCases(cases, selections);
    if (result.problem) throw Error(result.problem);
    expect(result.differentHousehold).toBe(true); expect(result.differentLoanTerms).toBe(true);
  });
  it("refuses duplicate homes, missing homes/scenarios, and unsupported selection counts", () => {
    const { cases, selections } = twoCases();
    expect(comparePurchaseCases(cases, [selections[0], selections[0]]).problem).toBe("duplicate");
    expect(comparePurchaseCases(cases, [selections[0], { ...selections[1], caseId: "missing" }]).problem).toBe("missingCase");
    expect(comparePurchaseCases(cases, [selections[0], { ...selections[1], scenarioId: "missing" }]).problem).toBe("missingScenario");
    expect(comparePurchaseCases(cases, []).problem).toBe("count");
    expect(comparePurchaseCases(cases, [...selections, ...selections]).problem).toBe("count");
  });
});

describe("purchase budget from cash and peak payment", () => {
  it("builds a separate valid draft with the exact assumptions and no writes to saved cases", () => {
    const input = { ...budget(), loan: { ...budget().loan, graceMonths: 24, rateChanges: [{ fromMonth: 13, rate: 3 }] } };
    const before = structuredClone(input), created = createBudgetCase(input, "Synthetic draft", "Budget assumptions");
    if (created.problem) throw Error(created.problem);
    const parsed = parsePurchases(JSON.stringify({ ...emptyPurchases("http"), cases: [created.draft] }), "http");
    expect(purchaseSummary(parsed.cases[0].scenarios[0]).maxPayment).toBe(created.result.maxPayment);
    expect(input).toEqual(before);
    created.draft.scenarios[0].rateChanges[0].rate = 9;
    expect(input.loan.rateChanges[0].rate).toBe(3);
    const second = createBudgetCase(input, "Second draft", "Budget assumptions");
    if (second.problem) throw Error(second.problem);
    expect(second.draft.id).not.toBe(created.draft.id);
    expect(createBudgetCase({ ...input, income: null }, "Incomplete", "Incomplete").problem).toBe("incomplete");
  });
  it("allocates cash once and rounds the maximum loan down to whole TWD", () => {
    const input = budget(), result = calculatePurchaseBudget(input);
    if (result.problem) throw Error(result.problem);
    expect(result.downPayment).toBe(4_000_000); expect(result.price).toBe(result.downPayment + result.principal);
    expect(Number.isInteger(result.principal)).toBe(true); expect(result.constraints).toEqual(["payment"]);
    expect(result.maxPayment).toBeLessThanOrEqual(50_000);
    expect(result.minimumMonthlyRemaining).toBeGreaterThanOrEqual(15_000);
    expect(projectMortgage({ ...input.loan, principal: result.principal + 1 })!.maxPayment).toBeGreaterThan(50_000);
  });
  it("uses the tighter household budget and preserves tied constraints", () => {
    const input = { ...budget(), minimumMonthlyRemaining: 30_000 };
    const result = calculatePurchaseBudget(input);
    if (result.problem) throw Error(result.problem);
    expect(result.effectivePaymentLimit).toBe(35_000); expect(result.constraints).toEqual(["household"]);
    expect(result.minimumMonthlyRemaining).toBeGreaterThanOrEqual(30_000);
    const tied = calculatePurchaseBudget({ ...input, maxMonthlyPayment: 35_000 });
    if (tied.problem) throw Error(tied.problem);
    expect(tied.constraints).toEqual(["payment", "household"]);
  });
  it("solves grace and rate changes using the peak rather than the first payment", () => {
    const input = { ...budget(), loan: { ...budget().loan, graceMonths: 24, rateChanges: [{ fromMonth: 13, rate: 3 }, { fromMonth: 37, rate: 3.5 }] } };
    const result = calculatePurchaseBudget(input);
    if (result.problem) throw Error(result.problem);
    expect(result.firstPayment).toBeLessThan(25_000); expect(result.maxPayment).toBeLessThanOrEqual(50_000);
    expect(projectMortgage({ ...input.loan, principal: result.principal + 1 })!.maxPayment).toBeGreaterThan(50_000);
    expect(result.principal).toBeLessThan(12_000_000);
  });
  it("honours an optional user-defined loan-to-price cap without assuming a bank ratio", () => {
    const input = { ...budget(), loanToPriceLimit: 60 }, result = calculatePurchaseBudget(input);
    if (result.problem) throw Error(result.problem);
    expect(result.principal).toBeLessThanOrEqual(6_000_000); expect(result.loanToPrice).toBeLessThanOrEqual(0.6);
    expect(result.constraints).toEqual(["loanToPrice"]);
    const uncapped = calculatePurchaseBudget(budget());
    if (uncapped.problem) throw Error(uncapped.problem);
    expect(uncapped.principal).toBeGreaterThan(result.principal);
  });
  it("supports cash-only, zero-interest loans, and a zero down payment", () => {
    const cash = calculatePurchaseBudget({ ...budget(), maxMonthlyPayment: 0 });
    if (cash.problem) throw Error(cash.problem);
    expect(cash.principal).toBe(0); expect(cash.price).toBe(4_000_000); expect(cash.totalInterest).toBe(0);
    const zero = calculatePurchaseBudget({ ...budget(), loan: { ...budget().loan, rate: 0 } });
    if (zero.problem) throw Error(zero.problem);
    expect(zero.principal).toBe(18_000_000); expect(zero.totalInterest).toBe(0);
    const capped = calculatePurchaseBudget({ ...budget(), availableCash: 1_000_000, loanToPriceLimit: 80 });
    if (capped.problem) throw Error(capped.problem);
    expect(capped.principal).toBe(0); expect(capped.price).toBe(0); expect(capped.loanToPrice).toBeNull();
  });
  it("distinguishes missing inputs, invalid inputs, cash shortfalls and household shortfalls", () => {
    expect(calculatePurchaseBudget({ ...budget(), income: null }).problem).toBe("incomplete");
    expect(calculatePurchaseBudget({ ...budget(), reserve: -1 }).problem).toBe("invalid");
    expect(calculatePurchaseBudget({ ...budget(), maxMonthlyPayment: NaN }).problem).toBe("invalid");
    expect(calculatePurchaseBudget({ ...budget(), loanToPriceLimit: 101 }).problem).toBe("invalid");
    expect(calculatePurchaseBudget({ ...budget(), availableCash: 1 }).problem).toBe("cashShortfall");
    expect(calculatePurchaseBudget({ ...budget(), income: 1 }).problem).toBe("householdShortfall");
    expect(calculatePurchaseBudget({ ...budget(), loan: { ...budget().loan, rate: null } }).problem).toBe("loanTerms");
  });
  it("never exceeds the application's supported purchase amount", () => {
    const result = calculatePurchaseBudget({ ...budget(), availableCash: 1e10, reserve: 0, fees: 0, renovation: 0 });
    if (result.problem) throw Error(result.problem);
    expect(result.price).toBe(1e10); expect(result.principal).toBe(0); expect(result.constraints).toEqual(["calculationLimit"]);
  });
});
