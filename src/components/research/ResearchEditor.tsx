import { useState } from "react";
import { MAX_NOTE, type ResearchItem, type ResearchList } from "../../lib/research";
import { useLanguage } from "../../lib/i18n";
import ResearchDialog from "./ResearchDialog";

export const field = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-brand-500";
export const button = "min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-40";
export const primary = "min-h-10 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40";

export default function ResearchEditor({ item, lists, error, onClose, onSave }: {
  item: ResearchItem; lists: ResearchList[]; error: string; onClose: () => void;
  onSave: (patch: Pick<ResearchItem, "note" | "tags" | "listId">) => void;
}) {
  const { t } = useLanguage();
  const [note, setNote] = useState(item.note), [tags, setTags] = useState(item.tags.join(", ")), [listId, setListId] = useState(item.listId ?? "");
  const close = () => { if ((note !== item.note || tags !== item.tags.join(", ") || listId !== (item.listId ?? "")) && !window.confirm(t("research.discard"))) return; onClose(); };
  return <ResearchDialog title={t("research.edit")} onClose={close} sheet>
    <p className="mb-4 text-sm font-medium">{item.target.title}</p>
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSave({ note, listId: listId || null, tags: [...new Set(tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean))] }); }}>
      <label className="block text-sm">{t("research.list")}<select className={`${field} mt-1`} value={listId} onChange={(event) => setListId(event.target.value)}><option value="">{t("research.unfiled")}</option>{lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}</select></label>
      <div><label htmlFor="research-tags" className="block text-sm">{t("research.tags")}</label><input id="research-tags" aria-describedby="research-tags-hint" className={`${field} mt-1`} value={tags} onChange={(event) => setTags(event.target.value)} maxLength={330} placeholder={t("research.tagsHint")} /><p id="research-tags-hint" className="mt-1 text-xs text-slate-500">{t("research.tagsLimit")}</p></div>
      <div><label htmlFor="research-note" className="block text-sm">{t("research.note")}</label><textarea id="research-note" aria-describedby="research-note-count" className={`${field} mt-1 min-h-40`} value={note} onChange={(event) => setNote(event.target.value)} maxLength={MAX_NOTE} /><p id="research-note-count" className="mt-1 text-right text-xs text-slate-500">{note.length} / {MAX_NOTE}</p></div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className={button} onClick={close}>{t("research.cancel")}</button><button className={primary} type="submit">{t("research.saveNote")}</button></div>
    </form>
  </ResearchDialog>;
}
