import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../../lib/i18n";
import { MAX_CASES, MAX_PURCHASE_BYTES, mergePurchases, newPurchaseCase, parsePurchases, type PurchaseCase, type PurchaseData } from "../../lib/purchase";
import { usePurchases } from "../../lib/purchase-store";
import { ResearchFailure } from "../../lib/research";
import { cn, fill } from "../../lib/utils";
import ResearchDialog from "../research/ResearchDialog";
import PurchaseEditor from "./PurchaseEditor";
import CaseComparison from "./CaseComparison";
import BudgetPlanner from "./BudgetPlanner";
import { purchaseButton as button, purchaseCard as card, purchasePrimary as primary } from "./PurchaseResults";

interface Editor { draft: PurchaseCase; revision: number }
type PlanningMode = "edit" | "compare" | "budget";
export default function PurchasePage({ onResearch }: { onResearch: () => void }) {
  const { t } = useLanguage(), { data, problem, revision, store } = usePurchases();
  const [editor, setEditor] = useState<Editor | null>(null), [active, setActive] = useState("");
  const [mode, setMode] = useState<PlanningMode>("edit");
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<{ incoming: PurchaseData; revision: number } | null>(null);
  const file = useRef<HTMLInputElement>(null), importSequence = useRef(0);
  const saved = editor && data.cases.find((c) => c.id === editor.draft.id);
  const dirty = !!editor && JSON.stringify(editor.draft) !== JSON.stringify(saved);
  const errorText = (reason: unknown) => t(`purchase.error.${reason instanceof ResearchFailure ? reason.code : "storage"}`);
  const discard = () => !dirty || window.confirm(t("purchase.discard"));

  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const navigate = (event: Event) => { if (!window.confirm(t("purchase.discard"))) event.preventDefault(); };
    window.addEventListener("beforeunload", unload); window.addEventListener("geoprophet:before-navigate", navigate);
    return () => { window.removeEventListener("beforeunload", unload); window.removeEventListener("geoprophet:before-navigate", navigate); };
  }, [dirty, t]);

  const open = (home: PurchaseCase, scenarioID = home.scenarios[0].id) => {
    if (!discard()) return;
    setEditor({ draft: structuredClone(home), revision }); setActive(scenarioID); setMode("edit"); setError(""); setNotice("");
  };
  const change = (draft: PurchaseCase) => { if (editor) setEditor({ ...editor, draft }); setNotice(""); setError(""); };
  const save = () => {
    if (!editor) return;
    try {
      store.commit((current) => {
        const next = { ...editor.draft, updatedAt: new Date().toISOString() };
        return { ...current, cases: current.cases.some((c) => c.id === next.id) ? current.cases.map((c) => c.id === next.id ? next : c) : [...current.cases, next] };
      }, editor.revision);
      const latest = store.getSnapshot(); setEditor({ draft: structuredClone(latest.data.cases.find((c) => c.id === editor.draft.id)!), revision: latest.revision });
      setError(""); setNotice(t("purchase.saved"));
    } catch (reason) { setError(errorText(reason)); }
  };
  let merge: ReturnType<typeof mergePurchases> | null = null;
  try { if (preview) merge = mergePurchases(data, preview.incoming); } catch { /* A changed local store can invalidate the preview. */ }

  return <main className="h-full overflow-y-auto bg-canvas"><div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 pb-32 sm:px-6 lg:pb-8">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold text-brand-700">{t("nav.group.tools")}</p><h1 className="mt-1 text-2xl font-semibold">{t("purchase.title")}</h1></div>
      <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={!!problem || dirty} onClick={() => {
        try { const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" })), link = document.createElement("a"); link.href = url; link.download = `geoprophet-purchases-${data.source}-${new Date().toISOString().slice(0, 10)}.json`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
        catch { setError(t("research.exportError")); }
      }}>{t("purchase.export")}</button><button type="button" className={button} disabled={!!problem} onClick={() => file.current?.click()}>{t("purchase.import")}</button>
      <input type="file" ref={file} accept="application/json,.json" aria-label={t("purchase.import")} className="sr-only" onChange={async (event) => {
        const selected = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (!selected) return;
        const sequence = ++importSequence.current, expected = store.getSnapshot().revision; setPreview(null); setError(""); setNotice("");
        try { if (selected.size > MAX_PURCHASE_BYTES) throw new ResearchFailure("limit"); const incoming = parsePurchases(await selected.text(), data.source); if (sequence !== importSequence.current) return; mergePurchases(store.getSnapshot().data, incoming); setPreview({ incoming, revision: expected }); }
        catch (reason) { if (sequence === importSequence.current) setError(errorText(reason)); }
      }} /></div>
    </header>
    <div className="rounded-xl border border-brand-100 bg-brand-50 p-4 text-sm leading-relaxed text-brand-800"><p>{t("purchase.local")}</p><p className="mt-2 text-xs">{t("purchase.backupVersion")}</p></div>
    {(error || problem) && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error || t(`purchase.error.${problem}`)} <button type="button" className="underline" onClick={() => {
      if (!discard()) return;
      store.reload(); const latest = store.getSnapshot(), home = latest.data.cases.find((c) => c.id === editor?.draft.id);
      setEditor(home ? { draft: structuredClone(home), revision: latest.revision } : null); setError("");
    }}>{t("purchase.reload")}</button></div>}
    {notice && <p role="status" className="text-sm text-brand-700">{notice}</p>}
    <div role="group" aria-label={t("planning.mode")} className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">{(["edit", "compare", "budget"] as const).map((value) => <button key={value} type="button" aria-pressed={mode === value} className={cn(button, mode === value && "border-brand-300 bg-brand-50 text-brand-800")} onClick={() => setMode(value)}>{t(`planning.${value}`)}</button>)}</div>
    <div hidden={mode !== "compare"} className={mode !== "compare" ? "hidden" : "min-w-0"}><CaseComparison cases={data.cases} onEdit={open} /></div>
    <div hidden={mode !== "budget"} className={mode !== "budget" ? "hidden" : "min-w-0"}><BudgetPlanner cases={data.cases} disabled={!!problem || data.cases.length >= MAX_CASES} onCreate={open} /></div>
    <div hidden={mode !== "edit"} className={mode !== "edit" ? "hidden" : "grid items-start gap-5 lg:grid-cols-[230px_minmax(0,1fr)]"}>
      <aside className={`${card} lg:sticky lg:top-0`} aria-label={t("purchase.title")}><button type="button" className={`${primary} w-full`} disabled={!!problem || data.cases.length >= MAX_CASES} onClick={() => open(newPurchaseCase(t("purchase.defaultTitle"), t("purchase.defaultScenario")))}>{t("purchase.new")}</button>
        <ul className="mt-3 flex gap-2 overflow-x-auto lg:max-h-[65dvh] lg:flex-col lg:overflow-y-auto">{[...data.cases].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((home) => <li key={home.id} className="min-w-40 lg:min-w-0"><button type="button" aria-pressed={editor?.draft.id === home.id} className={cn("min-h-11 w-full rounded-lg p-3 text-left text-sm", editor?.draft.id === home.id ? "bg-brand-50 text-brand-800" : "bg-slate-50 hover:bg-slate-100")} onClick={() => open(home)}><span className="block break-words font-medium">{home.title}</span><span className="mt-1 block text-xs text-slate-500">{t(`purchase.status.${home.status}`)}</span></button></li>)}</ul>
      </aside>
      {!editor ? <p className={`${card} py-12 text-center text-sm text-slate-500`}>{t("purchase.empty")}</p> : <form className="min-w-0 space-y-5" onSubmit={(event) => { event.preventDefault(); save(); }}>
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="min-w-0 break-words text-lg font-semibold">{editor.draft.title}</h2><span className="text-xs text-amber-800" role="status">{dirty ? t("purchase.unsaved") : ""}</span></div>
        <PurchaseEditor home={editor.draft} active={active} onActive={setActive} onChange={change} onResearch={onResearch} />
        <div className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg lg:sticky lg:bottom-0 lg:rounded-xl lg:border">
          {saved && <button type="button" className={`${button} mr-auto text-red-700`} disabled={!!problem} onClick={() => {
            if (!window.confirm(t("purchase.deletePrompt"))) return;
            try { store.commit((current) => ({ ...current, cases: current.cases.filter((c) => c.id !== editor.draft.id) }), editor.revision); setEditor(null); setError(""); setNotice(""); } catch (reason) { setError(errorText(reason)); }
          }}>{t("purchase.delete")}</button>}
          <button type="button" className={button} onClick={() => { const target = document.getElementById("purchase-comparison"); target?.scrollIntoView({ behavior: "smooth", block: "start" }); target?.focus({ preventScroll: true }); }}>{t("purchase.compare")}</button>
          <button type="submit" className={primary} disabled={!!problem || !dirty}>{t("purchase.save")}</button>
        </div>
      </form>}
    </div>
    {preview && <ResearchDialog title={t("purchase.importTitle")} onClose={() => setPreview(null)}><p className="text-sm">{merge ? fill(t("purchase.importSummary"), { added: merge.added, duplicates: merge.duplicates }) : t("purchase.error.limit")}</p><p className="mt-3 text-xs text-slate-500">{t("purchase.backupNotice")}</p>{error && <p role="alert" className="mt-3 text-sm text-amber-800">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" className={button} onClick={() => setPreview(null)}>{t("research.cancel")}</button><button type="button" className={primary} disabled={!merge || !!problem} onClick={() => {
      if (!discard()) return;
      try { store.commit((current) => mergePurchases(current, preview.incoming).data, preview.revision); setEditor(null); setPreview(null); setError(""); setNotice(t("purchase.imported")); } catch (reason) { setError(errorText(reason)); }
    }}>{t("research.confirmImport")}</button></div></ResearchDialog>}
  </div></main>;
}
