import { useState } from "react";
import { useLanguage } from "../../lib/i18n";
import type { PurchaseCase } from "../../lib/purchase";
import { comparePurchaseCases, type CaseSelection } from "../../lib/purchase-planning";
import { cn, fill } from "../../lib/utils";
import { purchaseButton as button, purchaseCard as card, purchaseField as field, usePurchaseFormat } from "./PurchaseResults";

export default function CaseComparison({ cases, onEdit }: { cases: PurchaseCase[]; onEdit: (home: PurchaseCase, scenarioID: string) => void }) {
  const { t } = useLanguage(), format = usePurchaseFormat();
  const [selections, setSelections] = useState<CaseSelection[]>([{ caseId: "", scenarioId: "" }, { caseId: "", scenarioId: "" }]);
  const comparison = comparePurchaseCases(cases, selections);
  const patch = (index: number, selection: CaseSelection) => setSelections((current) => current.map((value, i) => i === index ? selection : value));
  const financial = ["price", "principal", "availableCash", "fees", "renovation", "reserve", "income", "living", "housing", "otherDebt", "years", "graceMonths"] as const;
  const calculated = ["cashNeeded", "cashRemaining", "payment", "afterGracePayment", "maxPayment", "minBudget", "totalInterest"] as const;
  return <section className="min-w-0 space-y-5" aria-label={t("planning.compare")}>
    <div className={card}><h2 className="text-lg font-semibold">{t("planning.compare")}</h2><p className="mt-2 text-sm leading-relaxed text-slate-500">{t("planning.savedOnly")}</p>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{selections.map((selection, index) => {
        const home = cases.find((c) => c.id === selection.caseId);
        const number = index + 1;
        return <div key={index} className="min-w-0 space-y-3 rounded-lg bg-slate-50 p-3">
          <label className="block text-sm">{fill(t("planning.homeNumber"), { number })}<select aria-label={fill(t("planning.homeNumber"), { number })} className={field} value={selection.caseId} onChange={(event) => patch(index, { caseId: event.target.value, scenarioId: "" })}>
            <option value="">{t("planning.chooseCase")}</option>
            {selection.caseId && !home && <option value={selection.caseId}>{t("planning.removedCase")}</option>}
            {cases.map((c) => <option key={c.id} value={c.id} disabled={selections.some((other, i) => i !== index && other.caseId === c.id)}>{c.title}</option>)}
          </select></label>
          <label className="block text-sm">{fill(t("planning.scenarioNumber"), { number })}<select aria-label={fill(t("planning.scenarioNumber"), { number })} className={field} disabled={!home} value={selection.scenarioId} onChange={(event) => patch(index, { ...selection, scenarioId: event.target.value })}>
            <option value="">{t("planning.chooseScenario")}</option>
            {selection.scenarioId && !home?.scenarios.some((s) => s.id === selection.scenarioId) && <option value={selection.scenarioId}>{t("planning.removedScenario")}</option>}
            {home?.scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
          {index === 2 && <button type="button" className={button} onClick={() => setSelections((current) => current.slice(0, 2))}>{t("planning.removeColumn")}</button>}
        </div>;
      })}</div>
      {selections.length < 3 && <button type="button" className={`${button} mt-3`} disabled={cases.length < 3} onClick={() => setSelections((current) => [...current, { caseId: "", scenarioId: "" }])}>{t("planning.addColumn")}</button>}
    </div>
    {comparison.problem ? <p role={selections.every((s) => s.caseId && s.scenarioId) ? "alert" : undefined} className={`${card} text-sm text-slate-500`}>{t(selections.some((s) => !s.caseId || !s.scenarioId) ? "planning.selectHint" : `planning.compareError.${comparison.problem}`)}</p> : <div className={card}>
      {(comparison.differentHousehold || comparison.differentLoanTerms) && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{comparison.differentHousehold && t("planning.differentHousehold")} {comparison.differentLoanTerms && t("planning.differentLoan")}</p>}
      <p className="mb-3 text-xs text-slate-500">{t("purchase.units")}</p>
      <div className="overflow-x-auto"><table className="w-full min-w-[750px] text-right text-sm tabular-nums">
        <caption className="sr-only">{t("planning.compare")}</caption>
        <thead><tr><th scope="col" className="sticky left-0 z-10 w-44 bg-white p-3 text-left">{t("planning.indicator")}</th>{comparison.cases.map(({ home, scenario }) => <th scope="col" className="max-w-64 p-3" key={home.id}><p className="break-words font-semibold text-brand-800">{home.title}</p><p className="mt-1 break-words font-normal text-slate-500">{scenario.name}</p><button type="button" className={`${button} mt-2`} onClick={() => onEdit(home, scenario.id)}>{t("planning.editThisCase")}</button></th>)}</tr></thead>
        <tbody>
          {(["address", "area", "parking", "status", "note"] as const).map((key) => <tr key={key} className="border-t border-slate-100"><th scope="row" className="sticky left-0 z-10 bg-white p-3 text-left text-xs font-normal text-slate-600">{t(`purchase.${key}`)}</th>{comparison.cases.map(({ home }) => <td className="max-w-64 p-3" key={home.id}>{key === "status" ? t(`purchase.status.${home.status}`) : key === "area" ? home.area === null ? "—" : home.area.toLocaleString(undefined, { maximumFractionDigits: 2 }) : key === "note" && home.note ? <details><summary className="min-h-8 cursor-pointer text-brand-700">{t("planning.viewNote")}</summary><p className="mt-2 whitespace-pre-wrap break-words text-left">{home.note}</p></details> : <span className="break-words">{home[key] || "—"}</span>}</td>)}</tr>)}
          {financial.map((key) => <tr key={key} className="border-t border-slate-100"><th scope="row" className="sticky left-0 z-10 bg-white p-3 text-left text-xs font-normal text-slate-600">{t(`purchase.${key}`)}</th>{comparison.cases.map(({ home, scenario }) => <td key={home.id} className="p-3">{format(scenario[key])}</td>)}</tr>)}
          <tr className="border-t border-slate-100"><th scope="row" className="sticky left-0 z-10 bg-white p-3 text-left text-xs font-normal text-slate-600">{t("planning.rateHistory")}</th>{comparison.cases.map(({ home, scenario }) => <td key={home.id} className="max-w-64 p-3 text-xs leading-relaxed"><p>{t("planning.initialRate")} {scenario.rate === null ? "—" : `${scenario.rate}%`}</p>{scenario.rateChanges.map((change, i) => <p key={i}>{fill(t("planning.changeFrom"), { month: change.fromMonth ?? "—", rate: change.rate ?? "—" })}</p>)}</td>)}</tr>
          {calculated.map((key) => <tr key={key} className="border-t border-slate-100"><th scope="row" className="sticky left-0 z-10 bg-white p-3 text-left text-xs font-normal text-slate-600">{t(`purchase.${key}`)}</th>{comparison.cases.map(({ home, summary }) => <td key={home.id} className={cn("p-3 font-medium", summary[key] !== null && summary[key]! < 0 && "text-amber-800")}>{format(summary[key])}</td>)}</tr>)}
        </tbody>
      </table></div>
    </div>}
  </section>;
}
