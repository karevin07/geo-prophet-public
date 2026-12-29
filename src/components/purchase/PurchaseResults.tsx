import { useState } from "react";
import { useLanguage } from "../../lib/i18n";
import { amortization, MONEY_FIELDS, purchaseSummary, type PurchaseCase, type Scenario } from "../../lib/purchase";
import { cn, fill } from "../../lib/utils";
import { projectMortgage } from "../../lib/mortgage-plan";

export const purchaseCard = "rounded-xl border border-slate-200 bg-white p-4 sm:p-5";
export const purchaseField = "mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500";
export const purchaseButton = "min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-brand-500";
export const purchasePrimary = "min-h-11 rounded-lg border border-brand-700 bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-brand-500";
const MAIN_RESULTS = ["payment", "maxPayment", "afterGracePayment", "minBudget", "totalInterest"] as const;
const CASH_RESULTS = ["downPayment", "spent", "reserve", "cashNeeded", "cashRemaining", "budget", "ratio"] as const;
const RESULT_FIELDS = [...MAIN_RESULTS, ...CASH_RESULTS];
const result = (s: Scenario, key: typeof RESULT_FIELDS[number]) => key === "reserve" ? s.reserve : purchaseSummary(s)[key];

export function usePurchaseFormat() {
  const { language } = useLanguage();
  return (value: number | null, percent = false) => value === null ? "—" : new Intl.NumberFormat(language === "zh" ? "zh-TW" : "en-US", percent ? { style: "percent", maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }).format(value);
}

export function PurchaseSummary({ scenario }: { scenario: Scenario }) {
  const { t } = useLanguage(), format = usePurchaseFormat();
  const metric = (key: typeof RESULT_FIELDS[number]) => {
    const value = result(scenario, key);
    return <div key={key} className={cn("min-w-0 border-b border-slate-100 p-3", (key === "payment" || key === "maxPayment") && "rounded-lg bg-brand-50")}>
      <dt className="text-xs text-slate-600">{t(`purchase.${key}`)}</dt><dd className={cn("mt-1 break-words text-xl font-semibold tabular-nums", value !== null && value < 0 ? "text-amber-800" : "text-slate-900")}>{format(value, key === "ratio")}</dd>
    </div>;
  };
  return <section aria-label={t("purchase.summary")} className={purchaseCard}>
    <h2 className="font-semibold">{t("purchase.summary")}</h2><p className="mt-1 break-words text-sm text-slate-500">{scenario.name}</p>
    <p className="mt-2 text-xs text-slate-500">{t("purchase.units")}</p>
    <dl className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-1">{MAIN_RESULTS.map(metric)}</dl>
    <p className="mt-3 text-xs leading-relaxed text-slate-500">{t("purchase.fixedBudgetHint")}</p>
    <details className="mt-4 border-t border-slate-100 pt-3"><summary className="min-h-8 cursor-pointer text-sm font-medium">{t("purchase.purchase")}</summary>
      <dl className="mt-2 grid grid-cols-2 gap-3 xl:grid-cols-1">{CASH_RESULTS.map(metric)}</dl>
      <p className="mt-3 text-xs leading-relaxed text-slate-500">{t("purchase.reserveHint")}</p><p className="mt-2 text-xs leading-relaxed text-slate-500">{t("purchase.ratioHint")}</p>
    </details>
    <p className="mt-3 text-xs text-slate-500">{t("purchase.incomplete")} {t("purchase.negative")}</p>
  </section>;
}

export function PaymentPeriods({ scenario }: { scenario: Scenario }) {
  const { t } = useLanguage(), format = usePurchaseFormat(), projection = projectMortgage(scenario);
  const firstBudget = purchaseSummary(scenario).budget;
  return <section className={purchaseCard} aria-label={t("purchase.periods")}>
    <h2 className="font-semibold">{t("purchase.periods")}</h2><p className="mt-2 text-xs text-slate-500">{t("purchase.fixedBudgetHint")}</p>
    {!projection?.periods.length ? <p className="mt-3 text-sm text-slate-500">{t(projection ? "purchase.cashPurchase" : "purchase.incomplete")}</p> :
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[600px] text-right text-sm tabular-nums">
        <caption className="sr-only">{t("purchase.periods")}</caption>
        <thead><tr>{["month", "phase", "changeRate", "periodPayment", "periodBudget"].map((key) => <th scope="col" key={key} className="p-3 text-xs">{t(`purchase.${key}`)}</th>)}</tr></thead>
        <tbody>{projection.periods.map((period) => {
          const budget = firstBudget === null ? null : firstBudget + projection.firstPayment - period.payment;
          return <tr key={period.fromMonth} className="border-t border-slate-100">
            <th scope="row" className="p-3 font-normal">{fill(t("purchase.periodRange"), { from: period.fromMonth, to: period.throughMonth })}</th>
            <td className="p-3">{t(`purchase.phase.${period.phase}`)}</td><td className="p-3">{period.rate}%</td><td className="p-3">{format(period.payment)}</td>
            <td className={cn("p-3", budget !== null && budget < 0 && "text-amber-800")}>{format(budget)}</td>
          </tr>;
        })}</tbody>
      </table></div>}
  </section>;
}

export function ScenarioComparison({ home }: { home: PurchaseCase }) {
  const { t } = useLanguage(), format = usePurchaseFormat();
  const inputs = [...MONEY_FIELDS, "rate", "years", "graceMonths"] as const;
  const changesText = (s: Scenario) => s.rateChanges.length === 0 ? "—" : s.rateChanges.map((change) => `${change.fromMonth ?? "—"} → ${change.rate ?? "—"}%`).join(" / ");
  return <section className={purchaseCard} id="purchase-comparison" tabIndex={-1}>
    <h2 className="font-semibold">{t("purchase.compare")}</h2><p className="mt-2 text-xs leading-relaxed text-slate-500">{t(home.scenarios.length < 2 ? "purchase.compareEmpty" : "purchase.compareHint")}</p>
    {home.scenarios.length >= 2 && <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-right text-sm tabular-nums">
      <caption className="sr-only">{t("purchase.compare")} · {home.title}</caption>
      <thead><tr><th scope="col" className="w-52 p-3 text-left">{t("purchase.inputs")}</th>{home.scenarios.map((s) => <th scope="col" key={s.id} className="max-w-52 break-words p-3 text-brand-800">{s.name}</th>)}</tr></thead>
      <tbody>{inputs.map((key) => <tr className="border-t border-slate-100" key={key}><th scope="row" className="p-3 text-left text-xs font-normal text-slate-600">{t(`purchase.${key}`)}</th>{home.scenarios.map((s, i) => <td key={s.id} className={cn("p-3", i > 0 && s[key] !== home.scenarios[0][key] && "bg-brand-50")}>{key === "rate" ? s.rate === null ? "—" : `${s.rate}%` : format(s[key])}</td>)}</tr>)}
        <tr className="border-t border-slate-100"><th scope="row" className="p-3 text-left text-xs font-normal text-slate-600">{t("purchase.rateChanges")}</th>{home.scenarios.map((s, i) => <td key={s.id} className={cn("max-w-56 break-words p-3", i > 0 && JSON.stringify(s.rateChanges) !== JSON.stringify(home.scenarios[0].rateChanges) && "bg-brand-50")}>{changesText(s)}</td>)}</tr>
        <tr><th colSpan={home.scenarios.length + 1} className="bg-slate-50 p-3 text-left">{t("purchase.outputs")}</th></tr>
        {RESULT_FIELDS.map((key) => <tr className="border-t border-slate-100" key={key}><th scope="row" className="p-3 text-left text-xs font-normal text-slate-600">{t(`purchase.${key}`)}</th>{home.scenarios.map((s) => { const v = result(s, key); return <td key={s.id} className={cn("p-3 font-medium", v !== null && v < 0 && "text-amber-800")}>{format(v, key === "ratio")}</td>; })}</tr>)}
      </tbody></table></div>}
  </section>;
}

export function RepaymentSchedule({ scenario }: { scenario: Scenario }) {
  const { t } = useLanguage(), format = usePurchaseFormat(), [year, setYear] = useState(1);
  const rows = amortization(scenario), years = Math.ceil(rows.length / 12), activeYear = Math.min(year, years || 1);
  return <details className={purchaseCard}><summary className="min-h-6 cursor-pointer font-semibold">{t("purchase.schedule")}</summary><p className="mt-3 text-xs leading-relaxed text-slate-500">{t("purchase.scheduleHint")}</p>
    {!rows.length ? <p className="mt-3 text-sm text-slate-500">{t(scenario.principal === 0 ? "purchase.cashPurchase" : "purchase.incomplete")}</p> : <>
      <label className="mt-3 block max-w-48 text-sm">{t("purchase.year")}<select aria-label={t("purchase.year")} className={purchaseField} value={activeYear} onChange={(event) => setYear(Number(event.target.value))}>{Array.from({ length: years }, (_, i) => <option value={i + 1} key={i}>{i + 1}</option>)}</select></label>
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[700px] text-right text-sm tabular-nums"><caption className="sr-only">{t("purchase.schedule")}</caption><thead><tr>{["month", "changeRate", "phase", "monthlyPayment", "paidPrincipal", "interest", "balance"].map((key) => <th scope="col" key={key} className="p-2 text-xs">{t(`purchase.${key}`)}</th>)}</tr></thead><tbody>{rows.slice((activeYear - 1) * 12, activeYear * 12).map((r) => <tr key={r.month} className="border-t border-slate-100"><th scope="row" className="p-2 font-normal">{r.month}</th><td className="p-2">{r.rate}%</td><td className="p-2">{t(`purchase.phase.${r.phase}`)}</td>{[r.payment, r.principal, r.interest, r.balance].map((v, i) => <td key={i} className="p-2">{format(v)}</td>)}</tr>)}</tbody></table></div>
    </>}
  </details>;
}
