import { useMemo, useRef, useState } from "react";
import { useLanguage } from "../../lib/i18n";
import { newScenario, type PurchaseCase } from "../../lib/purchase";
import { calculatePurchaseBudget, createBudgetCase, type PurchaseBudget } from "../../lib/purchase-planning";
import { cn, fill } from "../../lib/utils";
import LoanTerms from "./LoanTerms";
import { purchaseButton as button, purchaseCard as card, purchaseField as field, purchasePrimary as primary, usePurchaseFormat } from "./PurchaseResults";

const emptyBudget = (): PurchaseBudget => ({ availableCash: null, reserve: 0, fees: 0, renovation: 0, maxMonthlyPayment: null, income: null, living: null, housing: 0, otherDebt: 0, minimumMonthlyRemaining: null, loanToPriceLimit: null, loan: { years: 30, rate: null, graceMonths: 0, rateChanges: [] } });
type Amount = Exclude<keyof PurchaseBudget, "loan">;

export default function BudgetPlanner({ cases, disabled, onCreate }: { cases: PurchaseCase[]; disabled: boolean; onCreate: (home: PurchaseCase) => void }) {
  const { t } = useLanguage(), format = usePurchaseFormat();
  const [input, setInput] = useState(emptyBudget), [template] = useState(() => newScenario(""));
  const [caseID, setCaseID] = useState(""), [scenarioID, setScenarioID] = useState("");
  const [loaded, setLoaded] = useState(false);
  const resultRef = useRef<HTMLElement>(null);
  const calculation = useMemo(() => calculatePurchaseBudget(input), [input]);
  const result = calculation.problem === null ? calculation : null;
  const selectedCase = cases.find((c) => c.id === caseID), selectedScenario = selectedCase?.scenarios.find((s) => s.id === scenarioID);
  const update = (key: Amount, value: string) => { setInput((current) => ({ ...current, [key]: value === "" ? null : Number(value) })); setLoaded(false); };
  const amount = (key: Amount) => <label key={key} className="block min-w-0 text-sm text-slate-600">{t(["availableCash", "maxMonthlyPayment", "minimumMonthlyRemaining", "loanToPriceLimit"].includes(key) ? `planning.${key}` : `purchase.${key}`)}<input type="number" inputMode="decimal" min={0} max={key === "loanToPriceLimit" ? 100 : 1e10} step="any" className={field} value={input[key] ?? ""} onChange={(event) => update(key, event.target.value)} /></label>;
  const cashForDownPayment = [input.availableCash, input.reserve, input.fees, input.renovation].every((v) => v !== null && Number.isFinite(v) && v >= 0) ? input.availableCash! - input.reserve! - input.fees! - input.renovation! : null;

  return <section aria-label={t("planning.budget")} className="min-w-0 space-y-5">
    <div className={card}><h2 className="text-lg font-semibold">{t("planning.budget")}</h2><p className="mt-2 text-sm leading-relaxed text-slate-500">{t("planning.budgetHint")}</p><p className="mt-2 text-xs text-slate-500">{t("planning.transient")}</p></div>
    <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        <div className={card}><h3 className="font-semibold">{t("planning.loadTitle")}</h3>
          <div className="mt-3 grid items-end gap-3 sm:grid-cols-2">
            <label className="block text-sm">{t("planning.chooseCase")}<select aria-label={t("planning.chooseCase")} className={field} value={caseID} onChange={(event) => { setCaseID(event.target.value); setScenarioID(""); setLoaded(false); }}><option value="">{t("planning.chooseCase")}</option>{caseID && !selectedCase && <option value={caseID}>{t("planning.removedCase")}</option>}{cases.map((c) => <option value={c.id} key={c.id}>{c.title}</option>)}</select></label>
            <label className="block text-sm">{t("planning.chooseScenario")}<select aria-label={t("planning.chooseScenario")} disabled={!selectedCase} className={field} value={scenarioID} onChange={(event) => { setScenarioID(event.target.value); setLoaded(false); }}><option value="">{t("planning.chooseScenario")}</option>{scenarioID && !selectedScenario && <option value={scenarioID}>{t("planning.removedScenario")}</option>}{selectedCase?.scenarios.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
          </div>
          <button type="button" className={`${button} mt-3`} disabled={!selectedScenario} onClick={() => {
            if (!selectedScenario) return;
            const s = selectedScenario;
            setInput((current) => ({ ...current, availableCash: s.availableCash, reserve: s.reserve, fees: s.fees, renovation: s.renovation, income: s.income, living: s.living, housing: s.housing, otherDebt: s.otherDebt, loan: { rate: s.rate, years: s.years, graceMonths: s.graceMonths, rateChanges: structuredClone(s.rateChanges) } }));
            setLoaded(true);
          }}>{t("planning.load")}</button><p className="mt-2 text-xs leading-relaxed text-slate-500">{t("planning.loadHint")}</p>{loaded && <p role="status" className="mt-2 text-xs text-brand-700">{t("planning.loaded")}</p>}
        </div>
        <div className={card}><h3 className="font-semibold">{t("purchase.purchase")}</h3><p className="mt-2 text-xs text-slate-500">{t("purchase.units")}</p><div className="mt-4 grid gap-4 sm:grid-cols-2">{(["availableCash", "reserve", "fees", "renovation"] as const).map(amount)}</div>
          <p className={cn("mt-4 text-sm", cashForDownPayment !== null && cashForDownPayment < 0 ? "text-amber-800" : "text-slate-700")}>{t("planning.downPayment")}：{format(cashForDownPayment)}</p>
        </div>
        <div className={card}><h3 className="font-semibold">{t("purchase.household")}</h3><div className="mt-4 grid gap-4 sm:grid-cols-2">{(["maxMonthlyPayment", "income", "living", "housing", "otherDebt", "minimumMonthlyRemaining"] as const).map(amount)}</div><p className="mt-3 text-xs leading-relaxed text-slate-500">{t("purchase.budgetHint")}</p><p className="mt-2 text-xs leading-relaxed text-slate-500">{t("planning.paymentFormula")}</p></div>
        <div className={card}><h3 className="font-semibold">{t("purchase.loan")}</h3><div className="mt-4 grid gap-4 sm:grid-cols-2">{(["years", "rate"] as const).map((key) => <label key={key} className="block text-sm text-slate-600">{t(`purchase.${key}`)}<input type="number" inputMode={key === "years" ? "numeric" : "decimal"} min={key === "years" ? 1 : 0} max={key === "years" ? 50 : 100} step={key === "years" ? 1 : "any"} value={input.loan[key] ?? ""} className={field} onChange={(event) => { const value = event.target.value === "" ? null : event.target.valueAsNumber; setInput((current) => ({ ...current, loan: { ...current.loan, [key]: value } })); }} /></label>)}</div>
          <details className="mt-4 border-t border-slate-100 pt-4"><summary className="min-h-8 cursor-pointer text-sm font-medium">{t("planning.advanced")}</summary><div className="mt-3 space-y-4"><LoanTerms scenario={{ ...template, ...input.loan, principal: 1 }} onChange={(patch) => setInput((current) => ({ ...current, loan: { ...current.loan, ...patch } }))} />{amount("loanToPriceLimit")}<p className="text-xs leading-relaxed text-slate-500">{t("planning.ratioHint")}</p></div></details>
        </div>
        <button type="button" className={button} onClick={() => { resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); resultRef.current?.focus({ preventScroll: true }); }}>{t("planning.showResult")}</button>
      </div>
      <section ref={resultRef} tabIndex={-1} aria-label={t("planning.result")} className={`${card} min-w-0 xl:sticky xl:top-4`}>
        <h3 className="font-semibold">{t("planning.result")}</h3><p className="mt-2 text-xs text-slate-500">{t("planning.resultHint")}</p>
        {!result && <p role={calculation.problem === "incomplete" ? "status" : "alert"} className={cn("mt-4 rounded-lg p-3 text-sm", calculation.problem === "incomplete" ? "bg-slate-50 text-slate-500" : "bg-amber-50 text-amber-900")}>{t(`planning.error.${calculation.problem}`)}</p>}
        <dl className="mt-4 space-y-3">{(["price", "principal", "downPayment", "firstPayment", "maxPayment", "minimumMonthlyRemaining", "totalInterest", "effectivePaymentLimit", "loanToPrice"] as const).map((key) => <div key={key} className={cn("min-w-0 border-b border-slate-100 p-3", key === "price" && "rounded-lg bg-brand-50")}><dt className="text-xs text-slate-600">{t(`planning.result.${key}`)}</dt><dd className="mt-1 break-words text-xl font-semibold tabular-nums">{format(result?.[key] ?? null, key === "loanToPrice")}</dd></div>)}</dl>
        {result && <><p className="mt-4 text-sm font-medium">{t("planning.constraints")}</p><ul className="mt-2 space-y-1 text-xs text-slate-600">{result.constraints.map((constraint) => <li key={constraint}>{t(`planning.constraint.${constraint}`)}</li>)}</ul>
          <details className="mt-4"><summary className="min-h-8 cursor-pointer text-sm">{t("planning.cashAllocation")}</summary><dl className="mt-2 space-y-2 text-sm">{(["downPayment", "fees", "renovation", "reserve"] as const).map((key) => <div key={key} className="flex justify-between gap-3"><dt>{t(key === "downPayment" ? "planning.downPayment" : `purchase.${key}`)}</dt><dd>{format(key === "downPayment" ? result.downPayment : input[key])}</dd></div>)}</dl></details>
          {result.price === 0 && <p className="mt-3 text-sm text-amber-800">{t("planning.zeroBudget")}</p>}
        </>}
        <button type="button" className={`${primary} mt-5 w-full`} disabled={!result || result.price <= 0 || disabled} onClick={() => {
          const created = createBudgetCase(input, t("planning.draftTitle"), t("planning.draftScenario"));
          if (created.problem) return;
          created.draft.note = fill(t("planning.draftNote"), { payment: format(input.maxMonthlyPayment), remaining: format(input.minimumMonthlyRemaining), ratio: input.loanToPriceLimit === null ? t("planning.noRatioCap") : `${input.loanToPriceLimit}%` });
          onCreate(created.draft);
        }}>{t("planning.createDraft")}</button><p className="mt-2 text-xs leading-relaxed text-slate-500">{t("planning.draftHint")}</p>
      </section>
    </div>
  </section>;
}
