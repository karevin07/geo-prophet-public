/** User-entered assumptions only. No lender products, approval rules or rate forecasts. */
export interface RateChange { fromMonth: number | null; rate: number | null }
export interface MortgagePlan {
  principal: number | null;
  rate: number | null;
  years: number | null;
  /** Interest-only months are included in the total term, not added to it. */
  graceMonths: number | null;
  rateChanges: RateChange[];
}
export interface MortgageMonth {
  month: number;
  rate: number;
  phase: "interestOnly" | "repayment";
  payment: number;
  principal: number;
  interest: number;
  balance: number;
}
export interface PaymentPeriod {
  fromMonth: number;
  throughMonth: number;
  rate: number;
  phase: MortgageMonth["phase"];
  payment: number;
}
export interface MortgageProjection {
  months: MortgageMonth[];
  periods: PaymentPeriod[];
  firstPayment: number;
  afterGracePayment: number | null;
  maxPayment: number;
  totalInterest: number;
  totalPaid: number;
}
export type MortgagePlanProblem = "principal" | "term" | "rate" | "grace" | "changes";
export const MAX_RATE_CHANGES = 5;
const finite = (value: number | null, max: number): value is number => value !== null && Number.isFinite(value) && value >= 0 && value <= max;

/** Accept only complete calculation assumptions. A UI draft can remain incomplete. */
export function mortgagePlanProblem(plan: MortgagePlan): MortgagePlanProblem | null {
  if (!finite(plan.principal, 1e10)) return "principal";
  // A cash purchase needs no interest-rate or term assumptions.
  if (plan.principal === 0) return null;
  if (!finite(plan.years, 50) || !Number.isInteger(plan.years) || plan.years < 1) return "term";
  if (!finite(plan.rate, 100)) return "rate";
  const months = plan.years * 12;
  if (!finite(plan.graceMonths, months - 1) || !Number.isInteger(plan.graceMonths)) return "grace";
  if (!Array.isArray(plan.rateChanges) || plan.rateChanges.length > MAX_RATE_CHANGES) return "changes";
  let lastMonth = 1;
  for (const change of plan.rateChanges) {
    if (!change || !finite(change.fromMonth, months) || !Number.isInteger(change.fromMonth) || change.fromMonth <= lastMonth || !finite(change.rate, 100)) return "changes";
    lastMonth = change.fromMonth;
  }
  return null;
}

/** First principal portion of an annuity; avoids payment minus interest cancellation. */
function firstPrincipal(principal: number, rate: number, months: number): number {
  const r = rate / 1200;
  return r === 0 ? principal / months : principal * r / Math.expm1(months * Math.log1p(r));
}

/**
 * Monthly interest accrues on the opening balance. During grace only interest is
 * paid. Recast at grace expiry and at each subsequent rate reset over the remaining
 * term; maturity never moves. Keep full precision until presentation.
 */
export function projectMortgage(plan: MortgagePlan): MortgageProjection | null {
  if (mortgagePlanProblem(plan)) return null;
  if (plan.principal === 0) return { months: [], periods: [], firstPayment: 0, afterGracePayment: null, maxPayment: 0, totalInterest: 0, totalPaid: 0 };
  const principal = plan.principal!, totalMonths = plan.years! * 12, grace = plan.graceMonths!;
  const months: MortgageMonth[] = [], periods: PaymentPeriod[] = [];
  let balance = principal, rate = plan.rate!, nextPrincipal = 0, changeIndex = 0;
  let totalInterest = 0, totalPaid = 0, maxPayment = 0;
  for (let month = 1; month <= totalMonths; month++) {
    const change = plan.rateChanges[changeIndex];
    const reset = change?.fromMonth === month;
    if (reset) { rate = change.rate!; changeIndex++; }
    const phase = month <= grace ? "interestOnly" : "repayment";
    const interest = balance * rate / 1200;
    if (phase === "repayment" && (month === grace + 1 || reset)) nextPrincipal = firstPrincipal(balance, rate, totalMonths - month + 1);
    const repaid = phase === "interestOnly" ? 0 : month === totalMonths ? balance : Math.min(balance, nextPrincipal);
    const paid = repaid + interest;
    balance = Math.max(0, balance - repaid);
    const row: MortgageMonth = { month, rate, phase, payment: paid, principal: repaid, interest, balance };
    months.push(row); totalInterest += interest; totalPaid += paid; maxPayment = Math.max(maxPayment, paid);
    if (phase === "repayment") nextPrincipal *= 1 + rate / 1200;
    const previous = periods.at(-1);
    // Start a segment at contractual boundaries, not at floating-point differences.
    if (!previous || reset || previous.phase !== phase) periods.push({ fromMonth: month, throughMonth: month, rate, phase, payment: paid });
    else previous.throughMonth = month;
  }
  return { months, periods, firstPayment: months[0].payment, afterGracePayment: grace > 0 ? months[grace].payment : null, maxPayment, totalInterest, totalPaid };
}

export interface HouseholdBudget {
  income: number | null;
  living: number | null;
  housing: number | null;
  otherDebt: number | null;
}
/** Income and other expenses remain fixed for the whole scenario. */
export function projectedBudget(projection: MortgageProjection | null, household: HouseholdBudget): { first: number; lowest: number; afterGrace: number | null } | null {
  if (!projection || ![household.income, household.living, household.housing, household.otherDebt].every((v) => finite(v, 1e10))) return null;
  const beforeMortgage = household.income! - household.living! - household.housing! - household.otherDebt!;
  return { first: beforeMortgage - projection.firstPayment, lowest: beforeMortgage - projection.maxPayment, afterGrace: projection.afterGracePayment === null ? null : beforeMortgage - projection.afterGracePayment };
}
