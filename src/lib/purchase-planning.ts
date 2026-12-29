import { mortgagePlanProblem, projectMortgage, projectedBudget, type HouseholdBudget, type MortgagePlan } from "./mortgage-plan";
import { newPurchaseCase, purchaseSummary, type PurchaseCase, type Scenario } from "./purchase";

export interface CaseSelection { caseId: string; scenarioId: string }
export interface ComparedCase { home: PurchaseCase; scenario: Scenario; summary: ReturnType<typeof purchaseSummary> }
export type ComparisonProblem = "count" | "duplicate" | "missingCase" | "missingScenario";
export type CaseComparison = { problem: ComparisonProblem; cases: [] } | { problem: null; cases: ComparedCase[]; differentHousehold: boolean; differentLoanTerms: boolean };

/** Resolve saved IDs only. Never substitute a scenario after it is removed or edited. */
export function comparePurchaseCases(saved: readonly PurchaseCase[], selections: readonly CaseSelection[]): CaseComparison {
  if (selections.length < 2 || selections.length > 3) return { problem: "count", cases: [] };
  const ids = new Set<string>(), cases: ComparedCase[] = [];
  for (const selection of selections) {
    if (ids.has(selection.caseId)) return { problem: "duplicate", cases: [] };
    ids.add(selection.caseId);
    const home = saved.find((c) => c.id === selection.caseId);
    if (!home) return { problem: "missingCase", cases: [] };
    const scenario = home.scenarios.find((s) => s.id === selection.scenarioId);
    if (!scenario) return { problem: "missingScenario", cases: [] };
    cases.push({ home, scenario, summary: purchaseSummary(scenario) });
  }
  const household = (s: Scenario) => JSON.stringify([s.income, s.living, s.housing, s.otherDebt]);
  const loan = (s: Scenario) => JSON.stringify([s.principal, s.rate, s.years, s.graceMonths, s.rateChanges]);
  return { problem: null, cases, differentHousehold: cases.some((c) => household(c.scenario) !== household(cases[0].scenario)), differentLoanTerms: cases.some((c) => loan(c.scenario) !== loan(cases[0].scenario)) };
}

export interface PurchaseBudget extends HouseholdBudget {
  availableCash: number | null;
  reserve: number | null;
  fees: number | null;
  renovation: number | null;
  maxMonthlyPayment: number | null;
  minimumMonthlyRemaining: number | null;
  /** Optional, user-imposed percent of purchase price. Null means no ratio cap. */
  loanToPriceLimit: number | null;
  loan: Omit<MortgagePlan, "principal">;
}
export type BudgetProblem = "incomplete" | "invalid" | "cashShortfall" | "householdShortfall" | "loanTerms";
export type BudgetConstraint = "payment" | "household" | "loanToPrice" | "calculationLimit";
export interface BudgetResult {
  problem: null;
  price: number;
  principal: number;
  downPayment: number;
  effectivePaymentLimit: number;
  householdPaymentLimit: number;
  firstPayment: number;
  maxPayment: number;
  minimumMonthlyRemaining: number;
  totalInterest: number;
  loanToPrice: number | null;
  constraints: BudgetConstraint[];
}
export type BudgetCalculation = BudgetResult | { problem: BudgetProblem };
const MAX_AMOUNT = 1e10;
const REQUIRED_AMOUNTS = ["availableCash", "reserve", "fees", "renovation", "maxMonthlyPayment", "income", "living", "housing", "otherDebt", "minimumMonthlyRemaining"] as const;

/**
 * Every payment in this loan model scales with principal. Project a unit loan,
 * then solve the tightest cash/peak-payment/optional ratio constraint. Return an
 * integer-TWD principal rounded down; no lender approval rules are inferred.
 */
export function calculatePurchaseBudget(input: PurchaseBudget): BudgetCalculation {
  if (REQUIRED_AMOUNTS.some((key) => input[key] === null)) return { problem: "incomplete" };
  if (REQUIRED_AMOUNTS.some((key) => !Number.isFinite(input[key]) || input[key]! < 0 || input[key]! > MAX_AMOUNT)) return { problem: "invalid" };
  if (input.loanToPriceLimit !== null && (!Number.isFinite(input.loanToPriceLimit) || input.loanToPriceLimit < 0 || input.loanToPriceLimit > 100)) return { problem: "invalid" };
  if (mortgagePlanProblem({ ...input.loan, principal: 1 })) return { problem: "loanTerms" };
  const downPayment = input.availableCash! - input.reserve! - input.fees! - input.renovation!;
  if (downPayment < 0) return { problem: "cashShortfall" };
  const beforeMortgage = input.income! - input.living! - input.housing! - input.otherDebt!;
  const householdPaymentLimit = beforeMortgage - input.minimumMonthlyRemaining!;
  if (householdPaymentLimit < 0) return { problem: "householdShortfall" };
  const effectivePaymentLimit = Math.min(input.maxMonthlyPayment!, householdPaymentLimit);
  const unit = projectMortgage({ ...input.loan, principal: 1 })!;
  const ratio = input.loanToPriceLimit === null ? null : input.loanToPriceLimit / 100;
  const caps: [BudgetConstraint, number][] = [
    ["payment", input.maxMonthlyPayment! / unit.maxPayment],
    ["household", householdPaymentLimit / unit.maxPayment],
    ["calculationLimit", Math.max(0, MAX_AMOUNT - downPayment)],
  ];
  if (ratio !== null && ratio < 1) caps.push(["loanToPrice", downPayment * ratio / (1 - ratio)]);
  const ceiling = Math.min(...caps.map(([, value]) => value));
  let principal = Math.floor(ceiling);
  let projection = projectMortgage({ ...input.loan, principal })!;
  // Re-project the actual amount to guard floating-point boundary effects.
  if (projection.maxPayment > effectivePaymentLimit || (ratio !== null && principal > ratio * (downPayment + principal))) {
    principal = Math.max(0, principal - 1);
    projection = projectMortgage({ ...input.loan, principal })!;
  }
  // A unit loan can accumulate sub-cent residuals and put an exact whole-TWD
  // boundary just below an integer. Recover that last TWD only if it really fits.
  const next = principal + 1;
  if (downPayment + next <= MAX_AMOUNT && (ratio === null || next <= ratio * (downPayment + next))) {
    const candidate = projectMortgage({ ...input.loan, principal: next })!;
    if (candidate.maxPayment <= effectivePaymentLimit) { principal = next; projection = candidate; }
  }
  const budget = projectedBudget(projection, input)!;
  return {
    problem: null, price: downPayment + principal, principal, downPayment,
    effectivePaymentLimit, householdPaymentLimit,
    firstPayment: projection.firstPayment, maxPayment: projection.maxPayment,
    minimumMonthlyRemaining: budget.lowest, totalInterest: projection.totalInterest,
    loanToPrice: downPayment + principal === 0 ? null : principal / (downPayment + principal),
    // Preserve ties so neither the monthly cap nor the household cap is hidden.
    constraints: caps.filter(([, cap]) => Math.abs(cap - ceiling) <= Math.max(1e-7, Math.abs(ceiling) * 1e-12)).map(([constraint]) => constraint),
  };
}

/** Build a fresh, unsaved case from the current inputs, never a stale displayed result. */
export function createBudgetCase(input: PurchaseBudget, title: string, scenarioName: string): { problem: BudgetProblem } | { problem: null; draft: PurchaseCase; result: BudgetResult } {
  const result = calculatePurchaseBudget(input);
  if (result.problem) return result;
  const draft = newPurchaseCase(title, scenarioName);
  draft.scenarios[0] = {
    ...draft.scenarios[0], ...structuredClone(input.loan),
    price: result.price, principal: result.principal,
    fees: input.fees, renovation: input.renovation, reserve: input.reserve,
    availableCash: input.availableCash,
    income: input.income, living: input.living, housing: input.housing, otherDebt: input.otherDebt,
  };
  return { problem: null, draft, result };
}
