import { useId } from "react";
import { useLanguage } from "../../lib/i18n";
import { MAX_RATE_CHANGES, mortgagePlanProblem } from "../../lib/mortgage-plan";
import type { Scenario } from "../../lib/purchase";
import { fill } from "../../lib/utils";
import { purchaseButton as button, purchaseField as field } from "./PurchaseResults";

export default function LoanTerms({ scenario, onChange }: { scenario: Scenario; onChange: (patch: Partial<Scenario>) => void }) {
  const { t } = useLanguage(), problem = mortgagePlanProblem(scenario);
  const hintID = useId();
  const totalMonths = scenario.years === null ? 600 : scenario.years * 12;
  const update = (index: number, key: "fromMonth" | "rate", value: string) => {
    onChange({ rateChanges: scenario.rateChanges.map((change, i) => i === index ? { ...change, [key]: value === "" ? null : Number(value) } : change) });
  };
  return <div className="space-y-4">
    <label className="block text-sm text-slate-600">{t("purchase.graceMonths")}<input type="number" inputMode="numeric" min={0} max={totalMonths - 1} step={1} className={field} value={scenario.graceMonths ?? ""} aria-describedby={hintID} onChange={(event) => onChange({ graceMonths: event.target.value === "" ? null : event.target.valueAsNumber })} /></label>
    <p id={hintID} className="text-xs leading-relaxed text-slate-500">{t("purchase.graceHint")}</p>
    <fieldset className="min-w-0 space-y-3 border-t border-slate-100 pt-4">
      <legend className="px-1 text-sm font-semibold">{t("purchase.rateChanges")}</legend>
      <p className="text-xs leading-relaxed text-slate-500">{t("purchase.changesHint")}</p>
      {scenario.rateChanges.map((change, index) => <div key={index} className="grid min-w-0 items-end gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <label className="block text-sm text-slate-600">{t("purchase.fromMonth")}<input type="number" inputMode="numeric" min={2} max={totalMonths} step={1} className={field} value={change.fromMonth ?? ""} onChange={(event) => update(index, "fromMonth", event.target.value)} /></label>
        <label className="block text-sm text-slate-600">{t("purchase.changeRate")}<input type="number" inputMode="decimal" min={0} max={100} step="any" className={field} value={change.rate ?? ""} onChange={(event) => update(index, "rate", event.target.value)} /></label>
        <button type="button" className={button} aria-label={fill(t("purchase.removeRateChange"), { index: index + 1 })} onClick={() => onChange({ rateChanges: scenario.rateChanges.filter((_, i) => i !== index) })}>{t("purchase.removeChange")}</button>
      </div>)}
      <button type="button" className={button} disabled={scenario.rateChanges.length >= MAX_RATE_CHANGES} onClick={() => onChange({ rateChanges: [...scenario.rateChanges, { fromMonth: null, rate: null }] })}>{t("purchase.addRateChange")} ({scenario.rateChanges.length}/{MAX_RATE_CHANGES})</button>
    </fieldset>
    {(problem === "grace" || problem === "changes") && <p role="alert" className="text-sm text-amber-800">{t(`purchase.planError.${problem}`)}</p>}
    <p className="text-xs leading-relaxed text-slate-500">{t("purchase.resetHint")}</p>
  </div>;
}
