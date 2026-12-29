import type { ReactNode } from "react";
import LoanTerms from "./LoanTerms";
import { useLanguage } from "../../lib/i18n";
import { newPurchaseID, PURCHASE_STATUSES, type MoneyField, type PurchaseCase, type Scenario } from "../../lib/purchase";
import { useResearch } from "../../lib/use-research";
import { formatWan } from "../../lib/price-scale";
import { cn } from "../../lib/utils";
import { PaymentPeriods, PurchaseSummary, RepaymentSchedule, ScenarioComparison, purchaseButton as button, purchaseCard as card, purchaseField as field } from "./PurchaseResults";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <details open className={card}><summary className="cursor-pointer font-semibold">{title}</summary><div className="mt-4 space-y-4">{children}</div></details>;
}
interface Props { home: PurchaseCase; active: string; onActive: (id: string) => void; onChange: (home: PurchaseCase) => void; onResearch: () => void }
export default function PurchaseEditor({ home, active, onActive, onChange, onResearch }: Props) {
  const { t } = useLanguage(), research = useResearch();
  const scenario = home.scenarios.find((s) => s.id === active) ?? home.scenarios[0];
  const patch = (value: Partial<PurchaseCase>) => onChange({ ...home, ...value });
  const patchScenario = (value: Partial<Scenario>) => patch({ scenarios: home.scenarios.map((s) => s.id === scenario.id ? { ...s, ...value } : s) });
  const amount = (key: MoneyField | "rate" | "years") => <label key={key} className="block text-sm text-slate-600">{t(`purchase.${key}`)}<input type="number" inputMode="decimal" min={key === "years" ? 1 : 0} max={key === "rate" ? 100 : key === "years" ? 50 : 1e10} step={key === "years" ? 1 : "any"} className={field} value={scenario[key] ?? ""} onChange={(event) => patchScenario({ [key]: event.target.value === "" ? null : event.target.valueAsNumber })} /></label>;
  const available = research.data.items.filter((item) => !home.references.some((r) => r.key === item.key));
  return <>
    <div className={card}><div className="flex flex-wrap items-end justify-between gap-3"><label className="block min-w-0 flex-1 text-sm">{t("purchase.scenario")}<select aria-label={t("purchase.scenario")} className={field} value={scenario.id} onChange={(event) => onActive(event.target.value)}>{home.scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><button type="button" className={button} disabled={home.scenarios.length >= 3} onClick={() => { const copy = { ...structuredClone(scenario), id: newPurchaseID(), name: `${scenario.name.slice(0, 74)} (2)` }; patch({ scenarios: [...home.scenarios, copy] }); onActive(copy.id); }}>{t("purchase.clone")}</button><button type="button" className={button} disabled={home.scenarios.length < 2} onClick={() => { if (window.confirm(t("purchase.removeScenarioPrompt"))) { const remaining = home.scenarios.filter((s) => s.id !== scenario.id); patch({ scenarios: remaining }); onActive(remaining[0].id); } }}>{t("purchase.deleteScenario")}</button></div><p className="mt-2 text-xs text-slate-500">{t("purchase.maxScenarios")}</p></div>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
      <div className="min-w-0 space-y-5">
        <Section title={t("purchase.details")}><div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">{t("purchase.caseTitle")}<input required maxLength={160} className={field} value={home.title} onChange={(event) => patch({ title: event.target.value })} /></label>
          <label className="block text-sm">{t("purchase.status")}<select aria-label={t("purchase.status")} className={field} value={home.status} onChange={(event) => patch({ status: event.target.value as PurchaseCase["status"] })}>{PURCHASE_STATUSES.map((status) => <option key={status} value={status}>{t(`purchase.status.${status}`)}</option>)}</select></label>
          <label className="block text-sm sm:col-span-2">{t("purchase.address")}<input maxLength={300} className={field} value={home.address} onChange={(event) => patch({ address: event.target.value })} /></label>
          <label className="block text-sm">{t("purchase.area")}<input type="number" min={0} max={1e6} step="any" className={field} value={home.area ?? ""} onChange={(event) => patch({ area: event.target.value === "" ? null : event.target.valueAsNumber })} /></label>
          <label className="block text-sm">{t("purchase.parking")}<input maxLength={300} className={field} value={home.parking} onChange={(event) => patch({ parking: event.target.value })} /></label>
          <label className="block text-sm sm:col-span-2">{t("purchase.note")}<textarea aria-label={t("purchase.note")} rows={3} maxLength={5000} className={field} value={home.note} onChange={(event) => patch({ note: event.target.value })} /></label>
        </div></Section>
        <Section title={t("purchase.purchase")}><p className="text-xs text-slate-500">{t("purchase.units")}</p><label className="block text-sm">{t("purchase.scenarioName")}<input required maxLength={80} className={field} value={scenario.name} onChange={(event) => patchScenario({ name: event.target.value })} /></label><div className="grid gap-4 sm:grid-cols-2">{(["price", "fees", "renovation", "reserve", "availableCash"] as const).map(amount)}</div></Section>
        <Section title={t("purchase.loan")}><div className="grid gap-4 sm:grid-cols-2">{(["principal", "rate", "years"] as const).map(amount)}</div><LoanTerms scenario={scenario} onChange={patchScenario} /><p className="text-xs leading-relaxed text-slate-500">{t("purchase.loanHint")}</p>{scenario.price !== null && scenario.principal !== null && scenario.principal > scenario.price && <p role="alert" className="text-sm text-amber-800">{t("purchase.overLoan")}</p>}</Section>
        <Section title={t("purchase.household")}><div className="grid gap-4 sm:grid-cols-2">{(["income", "living", "housing", "otherDebt"] as const).map(amount)}</div><p className="text-xs leading-relaxed text-slate-500">{t("purchase.budgetHint")}</p></Section>
        <Section title={t("purchase.references")}><p className="text-xs leading-relaxed text-slate-500">{t("purchase.referenceHint")}</p>
          {research.problem && <p role="alert" className="text-sm text-amber-800">{t(`research.error.${research.problem}`)}</p>}
          {research.data.items.length === 0 && <p className="text-sm text-slate-500">{t("purchase.referenceEmpty")}</p>}
          <label className="block text-sm">{t("purchase.referenceSelect")}<select aria-label={t("purchase.referenceSelect")} className={field} value="" disabled={home.references.length >= 10 || !!research.problem} onChange={(event) => { const item = available.find((r) => r.key === event.target.value); if (item) patch({ references: [...home.references, { ...item, listId: null }] }); }}><option value="">{t("purchase.referenceNone")}</option>{available.map((item) => <option key={item.key} value={item.key}>{item.target.title}</option>)}</select></label>
          <ul className="space-y-2">{home.references.map((r) => <li key={r.key} className="rounded-lg bg-slate-50 p-3">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0">
              <p className="break-words text-sm font-medium">{r.target.title}</p>
              <p className="mt-1 text-xs text-slate-500">{t(`research.kind.${r.target.kind}`)} · {t("purchase.referenceDate")} {r.savedAt.slice(0, 10)}</p>
              <p className="mt-1 text-xs text-slate-500">{t("research.snapshotPrice")}：{r.target.pricePerPing === null ? "—" : formatWan(r.target.pricePerPing)} {t("chart.unit")}</p>
            </div><button type="button" className={cn(button, "shrink-0")} onClick={() => patch({ references: home.references.filter((item) => item.key !== r.key) })}>{t("purchase.detach")}</button></div>
          </li>)}</ul>
          <button type="button" className={button} onClick={onResearch}>{t("purchase.openResearch")}</button>
        </Section>
      </div>
      <aside className="order-first min-w-0 xl:sticky xl:top-4 xl:order-last"><PurchaseSummary scenario={scenario} /></aside>
    </div>
    <PaymentPeriods scenario={scenario} /><ScenarioComparison home={home} /><RepaymentSchedule key={scenario.id} scenario={scenario} />
  </>;
}
