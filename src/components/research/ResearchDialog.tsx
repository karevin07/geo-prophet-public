import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useLanguage } from "../../lib/i18n";
import { cn } from "../../lib/utils";

export default function ResearchDialog({ title, children, onClose, sheet = false }: { title: string; children: ReactNode; onClose: () => void; sheet?: boolean }) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    className={cn("fixed overflow-y-auto border border-slate-200 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-900/30", sheet ? "inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none rounded-t-xl md:left-auto md:top-0 md:h-dvh md:max-h-dvh md:w-[420px] md:rounded-none" : "inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg rounded-xl")}>
    <div className="p-5"><header className="mb-4 flex items-start justify-between gap-3"><h2 className="text-lg font-semibold">{title}</h2><button type="button" onClick={onClose} aria-label={t("research.close")} className="rounded-lg p-2 hover:bg-slate-100"><X className="h-4 w-4" /></button></header>{children}</div>
  </dialog>;
}
