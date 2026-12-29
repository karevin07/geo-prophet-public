import { emptyResearch, newResearchListID, parseResearch, ResearchFailure, type ResearchItem, type ResearchSource } from "./research";
import { MAX_RATE_CHANGES, projectMortgage, projectedBudget, type MortgagePlan, type MortgageMonth, type RateChange } from "./mortgage-plan";

export const PURCHASE_STATUSES = ["researching", "visited", "negotiating", "paused"] as const;
export const MAX_CASES = 50;
export const MAX_PURCHASE_BYTES = 2_000_000;
export const MONEY_FIELDS = ["price", "principal", "fees", "renovation", "reserve", "availableCash", "income", "living", "housing", "otherDebt"] as const;
export type MoneyField = typeof MONEY_FIELDS[number];
export type Scenario = { id: string; name: string } & MortgagePlan & Record<MoneyField, number | null>;
export interface PurchaseCase {
  id: string; title: string; address: string; area: number | null; parking: string; note: string;
  status: typeof PURCHASE_STATUSES[number]; updatedAt: string; references: ResearchItem[]; scenarios: Scenario[];
}
export interface PurchaseData { version: 2; source: ResearchSource; cases: PurchaseCase[] }
export const emptyPurchases = (source: ResearchSource): PurchaseData => ({ version: 2, source, cases: [] });
export const newPurchaseID = () => newResearchListID().replace("list-", "purchase-");
export function newScenario(name: string): Scenario {
  return { id: newPurchaseID(), name, price: null, principal: null, rate: null, years: 30, graceMonths: 0, rateChanges: [], fees: 0, renovation: 0, reserve: 0, availableCash: null, income: null, living: null, housing: 0, otherDebt: 0 };
}
export function newPurchaseCase(title: string, scenarioName: string): PurchaseCase {
  return { id: newPurchaseID(), title, address: "", area: null, parking: "", note: "", status: "researching", updatedAt: new Date().toISOString(), references: [], scenarios: [newScenario(scenarioName)] };
}

const invalid = (): never => { throw new ResearchFailure("invalid"); };
const obj = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : invalid();
const str = (v: unknown, max: number, required = false): string => typeof v === "string" && v.length <= max && (!required || !!v.trim()) ? v : invalid();
const id = (v: unknown): string => typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(v) ? v : invalid();
const num = (v: unknown, max = 1e10): number | null => v === null ? null : typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : invalid();

/** Strict versioned backup; rebuild fields so unknown properties and URLs are dropped. */
export function parsePurchases(raw: string, source: ResearchSource): PurchaseData {
  if (new TextEncoder().encode(raw).length > MAX_PURCHASE_BYTES) throw new ResearchFailure("limit");
  let row: Record<string, unknown>;
  try { row = obj(JSON.parse(raw)); } catch { return invalid(); }
  if ((row.version !== 1 && row.version !== 2) || !Array.isArray(row.cases)) return invalid();
  if (row.source !== source) throw new ResearchFailure("source");
  if (row.cases.length > MAX_CASES) throw new ResearchFailure("limit");
  const ids = new Set<string>();
  const cases = row.cases.map((value): PurchaseCase => {
    const c = obj(value), key = id(c.id), updatedAt = str(c.updatedAt, 24, true);
    if (ids.has(key) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(updatedAt) || !Number.isFinite(Date.parse(updatedAt)) || new Date(updatedAt).toISOString() !== updatedAt) return invalid();
    ids.add(key);
    if (!PURCHASE_STATUSES.includes(c.status as PurchaseCase["status"]) || !Array.isArray(c.scenarios) || c.scenarios.length < 1 || c.scenarios.length > 3 || !Array.isArray(c.references) || c.references.length > 10) return invalid();
    const scenarioIDs = new Set<string>();
    const scenarios = c.scenarios.map((value): Scenario => {
      const s = obj(value), key = id(s.id), years = num(s.years, 50);
      if (scenarioIDs.has(key) || (years !== null && (!Number.isInteger(years) || years < 1))) return invalid();
      scenarioIDs.add(key);
      const money = Object.fromEntries(MONEY_FIELDS.map((field) => [field, num(s[field])])) as Record<MoneyField, number | null>;
      if (money.price !== null && money.principal !== null && money.principal > money.price) return invalid();
      // Version 1 had no advanced terms. Upgrade in memory; write only on explicit save.
      if (row.version === 1 && ("graceMonths" in s || "rateChanges" in s)) return invalid();
      const graceMonths = row.version === 1 ? 0 : num(s.graceMonths, 599);
      if (graceMonths !== null && (!Number.isInteger(graceMonths) || (years !== null && graceMonths >= years * 12))) return invalid();
      const changes = row.version === 1 ? [] : s.rateChanges;
      if (!Array.isArray(changes) || changes.length > MAX_RATE_CHANGES) return invalid();
      let previousMonth = 1;
      const rateChanges = changes.map((value): RateChange => {
        const change = obj(value), fromMonth = num(change.fromMonth, years === null ? 600 : years * 12), rate = num(change.rate, 100);
        if (fromMonth !== null) {
          if (!Number.isInteger(fromMonth) || fromMonth <= previousMonth) return invalid();
          previousMonth = fromMonth;
        }
        return { fromMonth, rate };
      });
      return { ...money, id: key, name: str(s.name, 80, true), years, rate: num(s.rate, 100), graceMonths, rateChanges };
    });
    const references = parseResearch(JSON.stringify({ ...emptyResearch(source), items: c.references }), source).items;
    return { id: key, title: str(c.title, 160, true), address: str(c.address, 300), area: num(c.area, 1e6), parking: str(c.parking, 300), note: str(c.note, 5000), status: c.status as PurchaseCase["status"], updatedAt, references, scenarios };
  });
  return { version: 2, source, cases };
}

export function mergePurchases(local: PurchaseData, incoming: PurchaseData) {
  if (local.source !== incoming.source) throw new ResearchFailure("source");
  const additions = incoming.cases.filter((c) => !local.cases.some((existing) => existing.id === c.id));
  return { data: parsePurchases(JSON.stringify({ ...local, cases: [...local.cases, ...additions] }), local.source), added: additions.length, duplicates: incoming.cases.length - additions.length };
}

/** Fixed nominal annual rate, monthly equal-payment amortization. No intermediate rounding. */
export function mortgage(principal: number | null, rate: number | null, years: number | null): { payment: number; months: number } | null {
  if (principal === null || !Number.isFinite(principal) || principal < 0 || principal > 1e10) return null;
  if (principal === 0) return { payment: 0, months: 0 };
  if (rate === null || years === null || !Number.isFinite(rate) || rate < 0 || rate > 100 || !Number.isInteger(years) || years < 1 || years > 50) return null;
  const months = years * 12, monthly = rate / 1200;
  const payment = rate === 0 ? principal / months : principal * monthly / -Math.expm1(-months * Math.log1p(monthly));
  return { payment, months };
}
export type Installment = MortgageMonth;
export function amortization(s: Scenario): Installment[] {
  return projectMortgage(s)?.months ?? [];
}
const sum = (...values: (number | null)[]): number | null => values.some((v) => v === null || !Number.isFinite(v) || v < 0) ? null : (values as number[]).reduce((a, b) => a + b, 0);
export function purchaseSummary(s: Scenario) {
  const projection = projectMortgage(s), budget = projectedBudget(projection, s);
  const payment = projection?.firstPayment ?? null;
  const downPayment = s.price !== null && s.principal !== null && s.principal <= s.price ? s.price - s.principal : null;
  const spent = sum(downPayment, s.fees, s.renovation), cashNeeded = sum(spent, s.reserve);
  return { payment, afterGracePayment: projection?.afterGracePayment ?? null, maxPayment: projection?.maxPayment ?? null, minBudget: budget?.lowest ?? null, totalInterest: projection?.totalInterest ?? null, downPayment, spent, cashNeeded, cashRemaining: s.availableCash !== null && cashNeeded !== null ? s.availableCash - cashNeeded : null, budget: budget?.first ?? null, ratio: s.income !== null && s.income > 0 && payment !== null ? payment / s.income : null };
}
