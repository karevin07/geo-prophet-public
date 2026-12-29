import { useEffect, useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { addBookmark, ResearchFailure, targetKey, type ResearchTarget } from "../../lib/research";
import { useResearch } from "../../lib/use-research";
import { useLanguage } from "../../lib/i18n";
import { fill } from "../../lib/utils";

export default function BookmarkButton({ target }: { target: ResearchTarget }) {
  const { t } = useLanguage();
  const { data, store } = useResearch();
  const [error, setError] = useState("");
  const key = targetKey(target), saved = data.items.some((item) => item.key === key);
  useEffect(() => setError(""), [key]);
  return <div>
    <button type="button" aria-pressed={saved} onClick={() => {
      setError("");
      if (saved && !window.confirm(fill(t("research.removePrompt"), { name: target.title }))) return;
      try { store.commit((current) => saved ? { ...current, items: current.items.filter((item) => item.key !== key) } : addBookmark(current, target)); }
      catch (reason) { setError(t(`research.error.${reason instanceof ResearchFailure ? reason.code : "storage"}`)); }
    }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-brand-200 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">
      {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}{t(saved ? "research.saved" : "research.save")}
    </button>
    {error && <p role="alert" className="mt-2 max-w-md text-xs text-red-700">{error}</p>}
  </div>;
}
