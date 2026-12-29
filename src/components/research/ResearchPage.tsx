import { useRef, useState } from "react";
import { Bookmark, Download, FolderPlus, Upload } from "lucide-react";
import { useResearch } from "../../lib/use-research";
import { editBookmark, filterResearch, MAX_BACKUP_BYTES, MAX_LISTS, mergeResearch, newResearchListID, parseResearch, removeList, ResearchFailure, type ResearchData, type ResearchItem, type ResearchTarget } from "../../lib/research";
import { useLanguage } from "../../lib/i18n";
import { tabPath } from "../../lib/url-state";
import { IS_DEMO } from "../../lib/demo";
import { formatWan } from "../../lib/price-scale";
import { cn, fill } from "../../lib/utils";
import ResearchDialog from "./ResearchDialog";
import ResearchEditor, { button, field, primary } from "./ResearchEditor";

const card = "rounded-xl border border-slate-200 bg-white p-4 sm:p-5";
interface Props {
  onCommunity: (id: string) => void;
  onArea: (city: "a" | "f" | "h", district: string) => void;
  onCompare: (ids: string[]) => void;
  onPoint: (lat: number, lng: number) => void;
}
interface EditState { item: ResearchItem; revision: number }

export default function ResearchPage({ onCommunity, onArea, onCompare, onPoint }: Props) {
  const { t } = useLanguage();
  const { data, problem, revision, store } = useResearch();
  const [list, setList] = useState("all"), [kind, setKind] = useState("all"), [query, setQuery] = useState("");
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<EditState | null>(null), [editError, setEditError] = useState("");
  const [listForm, setListForm] = useState<{ id: string | null; name: string; revision: number } | null>(null);
  const [preview, setPreview] = useState<{ incoming: ResearchData; revision: number } | null>(null);
  const [sale, setSale] = useState<Extract<ResearchTarget, { kind: "transaction" }> | null>(null);
  const file = useRef<HTMLInputElement>(null), importSequence = useRef(0);
  const activeList = list === "all" || list === "unfiled" || data.lists.some((value) => value.id === list) ? list : "all";
  const items = filterResearch(data, activeList, kind, query);
  const selectedIDs = selected.filter((id) => data.items.some((item) => item.target.kind === "community" && item.target.communityId === id));
  const errorText = (reason: unknown) => t(`research.error.${reason instanceof ResearchFailure ? reason.code : "storage"}`);
  const commit = (update: (current: ResearchData) => ResearchData, expected?: number): boolean => {
    setError(""); setNotice("");
    try { store.commit(update, expected); return true; } catch (reason) { setError(errorText(reason)); return false; }
  };
  const count = (id: string) => id === "all" ? data.items.length : data.items.filter((item) => id === "unfiled" ? item.listId === null : item.listId === id).length;
  const listOptions = [{ id: "all", name: t("research.all") }, { id: "unfiled", name: t("research.unfiled") }, ...data.lists];
  const previewSummary = (() => { if (!preview) return null; try { return mergeResearch(data, preview.incoming); } catch { return null; } })();
  const open = (target: ResearchTarget) => {
    if (target.kind === "transaction") setSale(target);
    else if (target.kind === "community") onCommunity(target.communityId);
    else onArea(target.city, target.district);
  };

  return <main className="h-full overflow-y-auto bg-canvas"><div className={cn("mx-auto max-w-[1400px] space-y-5 px-4 py-6 sm:px-6", selectedIDs.length > 0 && "pb-28 lg:pb-6")}>
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold text-brand-700">{t("nav.group.tools")}</p><h1 className="mt-1 text-2xl font-semibold text-slate-900">{t("research.title")}</h1></div>
      <div className="flex flex-wrap gap-2"><button className={button} disabled={!!problem} onClick={() => {
        try { const blob = new Blob([JSON.stringify(data)], { type: "application/json" }), url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `geoprophet-research-${data.source}-${new Date().toISOString().slice(0, 10)}.json`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
        catch { setError(t("research.exportError")); }
      }}><Download className="mr-1 inline h-4 w-4" />{t("research.export")}</button>
      <button className={button} disabled={!!problem} onClick={() => file.current?.click()}><Upload className="mr-1 inline h-4 w-4" />{t("research.import")}</button>
      <input ref={file} type="file" accept="application/json,.json" aria-label={t("research.import")} className="sr-only" onChange={async (event) => {
        const input = event.currentTarget, selectedFile = input.files?.[0]; input.value = "";
        if (!selectedFile) return;
        const sequence = ++importSequence.current, expected = store.getSnapshot().revision;
        setError(""); setNotice(""); setPreview(null);
        try {
          if (selectedFile.size > MAX_BACKUP_BYTES) throw new ResearchFailure("limit");
          const incoming = parseResearch(await selectedFile.text(), data.source);
          if (sequence !== importSequence.current) return;
          mergeResearch(store.getSnapshot().data, incoming);
          setPreview({ incoming, revision: expected });
        } catch (reason) { if (sequence === importSequence.current) setError(errorText(reason)); }
      }} />
      </div>
    </header>
    <p className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm leading-relaxed text-brand-800">{t("research.localNotice")}</p>
    {(error || problem) && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || t(`research.error.${problem}`)} <button className="underline" onClick={() => { setError(""); store.reload(); }}>{t("research.reload")}</button></div>}
    {notice && <p role="status" className="text-sm text-brand-700">{notice}</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
      <aside className={card} aria-label={t("research.lists")}><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{t("research.lists")}</h2><button aria-label={t("research.newList")} className="rounded-lg p-2 hover:bg-slate-100" onClick={() => setListForm({ id: null, name: "", revision })}><FolderPlus className="h-4 w-4" /></button></div>
        <select aria-label={t("research.selectList")} className={`${field} mt-3 lg:hidden`} value={activeList} onChange={(event) => setList(event.target.value)}>{listOptions.map((option) => <option key={option.id} value={option.id}>{option.name} ({count(option.id)})</option>)}</select>
        <nav className="mt-3 hidden space-y-1 lg:block">{listOptions.map((option) => <button key={option.id} onClick={() => setList(option.id)} aria-pressed={activeList === option.id} className={cn("flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm", activeList === option.id ? "bg-brand-50 font-medium text-brand-700" : "hover:bg-slate-50")}><span className="break-words">{option.name}</span><span>{count(option.id)}</span></button>)}</nav>
        {data.lists.some((value) => value.id === activeList) && <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3"><button className="text-xs text-brand-700 underline" onClick={() => setListForm({ id: activeList, name: data.lists.find((value) => value.id === activeList)!.name, revision })}>{t("research.rename")}</button><button className="text-xs text-red-700 underline" onClick={() => {
          if (!window.confirm(t("research.deleteListPrompt"))) return;
          if (commit((current) => removeList(current, activeList))) setList("unfiled");
        }}>{t("research.deleteList")}</button></div>}
      </aside>
      <section className="min-w-0 space-y-4" aria-label={t("research.items")}>
        <div className={card}><div className="flex flex-wrap gap-2" role="group" aria-label={t("research.type")}>
          {["all", "transaction", "community", "district"].map((value) => <button key={value} aria-pressed={kind === value} onClick={() => setKind(value)} className={cn(button, kind === value && "border-brand-200 bg-brand-50 text-brand-700")}>{t(`research.kind.${value}`)}</button>)}
        </div><label className="mt-3 block"><span className="sr-only">{t("research.search")}</span><input type="search" className={field} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("research.search")} /></label><p className="mt-2 text-xs text-slate-500">{fill(t("research.sorted"), { count: items.length })}</p></div>
        <div className="hidden flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-100 bg-white p-3 lg:flex"><p className="text-xs text-slate-500">{fill(t("research.compareHint"), { count: selectedIDs.length })}</p><div className="flex gap-2">{selectedIDs.length > 0 && <button className={button} onClick={() => setSelected([])}>{t("research.clearSelection")}</button>}<button className={primary} disabled={selectedIDs.length < 2 || selectedIDs.length > 3 || IS_DEMO} onClick={() => onCompare(selectedIDs)}>{t("research.compare")}</button></div></div>
        <p className="text-xs text-slate-500 lg:hidden">{fill(t("research.compareHint"), { count: selectedIDs.length })}</p>
        {items.length === 0 ? <div className={`${card} py-12 text-center`}><Bookmark className="mx-auto mb-3 h-6 w-6 text-slate-400" /><p className="text-sm text-slate-500">{data.items.length ? t("research.noMatches") : t("research.empty")}</p></div> : <ul className="space-y-3">{items.map((item) => {
          const target = item.target, available = target.kind !== "community" || !IS_DEMO;
          const href = target.kind === "community" ? `${tabPath("community")}?id=${target.communityId}` : target.kind === "district" ? `${tabPath("area")}?${new URLSearchParams({ ac: target.city, ad: target.district })}` : null;
          return <li key={item.key} className={card}><div className="flex items-start gap-3">
            {target.kind === "community" && <input type="checkbox" aria-label={fill(t("research.selectCommunity"), { name: target.title })} checked={selectedIDs.includes(target.communityId)} disabled={!available || (!selectedIDs.includes(target.communityId) && selectedIDs.length >= 3)} onChange={(event) => setSelected(event.target.checked ? [...selectedIDs, target.communityId] : selectedIDs.filter((id) => id !== target.communityId))} className="mt-1 h-5 w-5 accent-brand-600" />}
            <div className="min-w-0 flex-1"><span className="rounded-full bg-brand-50 px-2 py-1 text-xs text-brand-700">{t(`research.kind.${target.kind}`)}</span><h2 className="mt-2 break-words font-semibold text-slate-900">{target.title}</h2>
              {target.kind === "community" && <p className="mt-1 text-xs text-slate-500">{t(target.inferredName ? "community.named" : "community.unnamed")} · {target.address}</p>}
              <p className="mt-2 text-sm text-slate-600">{t("research.snapshotPrice")}：{target.pricePerPing == null ? "—" : `${formatWan(target.pricePerPing)} ${t("chart.unit")}`}</p>
              <p className="mt-1 text-xs text-slate-500">{t("research.savedAt")}：{new Date(item.savedAt).toLocaleString()}{target.kind === "transaction" ? ` · ${t("research.saleDate")}：${target.date}` : target.period ? ` · ${t("research.period")}：${target.period}` : ""}</p>
              {item.note && <p className="mt-3 line-clamp-2 whitespace-pre-wrap break-words text-sm text-slate-700">{item.note}</p>}
              {item.tags.length > 0 && <p className="mt-2 flex flex-wrap gap-1">{item.tags.map((tag) => <span key={tag} className="max-w-full break-words rounded bg-slate-100 px-2 py-1 text-xs">#{tag}</span>)}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {href && available ? <a href={href} className={button} onClick={(event) => { if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); open(target); }}>{t("research.open")}</a> : <button className={button} disabled={!available} onClick={() => open(target)}>{t(target.kind === "transaction" ? "research.openSale" : "research.unavailable")}</button>}
                <button className={button} onClick={() => { setEditing({ item, revision }); setEditError(""); }}>{t("research.edit")}</button>
                <button className="min-h-10 px-2 text-sm text-red-700" onClick={() => { if (window.confirm(fill(t("research.removePrompt"), { name: target.title }))) commit((current) => ({ ...current, items: current.items.filter((value) => value.key !== item.key) })); }}>{t("research.remove")}</button>
              </div>
            </div>
          </div></li>;
        })}</ul>}
      </section>
    </div>
    {selectedIDs.length > 0 && <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white p-3 shadow-lg lg:hidden"><p className="mb-2 text-xs text-slate-500">{fill(t("research.compareHint"), { count: selectedIDs.length })}</p><div className="flex justify-end gap-2"><button className={button} onClick={() => setSelected([])}>{t("research.clearSelection")}</button><button className={primary} disabled={selectedIDs.length < 2 || selectedIDs.length > 3 || IS_DEMO} onClick={() => onCompare(selectedIDs)}>{t("research.compare")}</button></div></div>}
    {editing && <ResearchEditor key={editing.item.key} item={editing.item} lists={data.lists} error={editError} onClose={() => setEditing(null)} onSave={(patch) => {
      try { store.commit((current) => editBookmark(current, editing.item.key, patch), editing.revision); setEditing(null); setNotice(t("research.noteSaved")); }
      catch (reason) { setEditError(errorText(reason)); }
    }} />}
    {listForm && <ResearchDialog title={t(listForm.id ? "research.rename" : "research.newList")} onClose={() => setListForm(null)}><form className="space-y-4" onSubmit={(event) => {
      event.preventDefault(); const name = listForm.name.trim(); if (!name) return;
      if (commit((current) => {
        if (listForm.id && !current.lists.some((value) => value.id === listForm.id)) throw new ResearchFailure("changed");
        if (!listForm.id && current.lists.length >= MAX_LISTS) throw new ResearchFailure("limit");
        return { ...current, lists: listForm.id ? current.lists.map((value) => value.id === listForm.id ? { ...value, name } : value) : [...current.lists, { id: newResearchListID(), name }] };
      }, listForm.revision)) setListForm(null);
    }}><label className="block text-sm">{t("research.listName")}<input autoFocus required maxLength={80} className={`${field} mt-1`} value={listForm.name} onChange={(event) => setListForm({ ...listForm, name: event.target.value })} /></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => setListForm(null)}>{t("research.cancel")}</button><button type="submit" className={primary}>{t("research.confirm")}</button></div></form></ResearchDialog>}
    {preview && <ResearchDialog title={t("research.importPreview")} onClose={() => setPreview(null)}><p className="text-sm leading-relaxed">{previewSummary ? fill(t("research.importSummary"), { added: previewSummary.added, duplicates: previewSummary.duplicates }) : t("research.error.limit")}</p><p className="mt-3 text-xs text-slate-500">{t("research.importNotice")}</p>{error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button className={button} onClick={() => setPreview(null)}>{t("research.cancel")}</button><button className={primary} disabled={!previewSummary} onClick={() => { if (commit((current) => mergeResearch(current, preview.incoming).data, preview.revision)) { setPreview(null); setNotice(t("research.imported")); } }}>{t("research.confirmImport")}</button></div></ResearchDialog>}
    {sale && <ResearchDialog title={t("research.openSale")} onClose={() => setSale(null)}><p className="font-medium">{sale.title}</p><p className="mt-2 text-xs text-slate-500">{t("research.saleSnapshotNotice")}</p><dl className="mt-4 grid grid-cols-2 gap-4 text-sm">{[[t("research.saleDate"), sale.date], [t("drawer.total"), `${formatWan(sale.totalPrice)} ${t("research.wan")}`], [t("drawer.unit"), `${formatWan(sale.pricePerPing)} ${t("chart.unit")}`], [t("drawer.area"), `${sale.area.toFixed(1)} ${t("compare.ping")}`], [t("drawer.buildingType"), sale.buildingType], [t("drawer.precision"), t(`precision.${sale.precision}`)]].map(([label, value]) => <div key={label}><dt className="text-slate-500">{label}</dt><dd className="mt-1">{value}</dd></div>)}</dl><p className="mt-3 break-all text-xs text-slate-500">ID: {sale.transactionId}</p><button className={`${primary} mt-5`} disabled={!sale.lat || !sale.lng} onClick={() => { setSale(null); onPoint(sale.lat, sale.lng); }}>{t("drawer.showOnMap")}</button></ResearchDialog>}
  </div></main>;
}
