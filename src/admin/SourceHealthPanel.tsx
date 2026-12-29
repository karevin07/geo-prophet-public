import { useState } from "react";
import type { SourceHealth } from "../lib/api";
import { CITY_NAMES } from "../lib/data-status";
import { useLanguage } from "../lib/i18n";
import { cn } from "../lib/utils";
import { CARD, shortTime } from "./shared";

export default function SourceHealthPanel({ sources }: { sources: SourceHealth[] }) {
  const { t } = useLanguage();
  const [filter, setFilter] = useState("all");
  const visible = sources.filter((source) => filter === "all" || source.status === filter);
  return <section className={cn(CARD, "p-4 sm:p-5")}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-semibold text-slate-900">{t("sources.title")}</h2><p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500">{t("sources.note")}</p></div>
      <a href="/admin/sync" className="text-sm font-medium text-brand-700 underline underline-offset-4">{t("sources.history")}</a>
    </div>
    <label htmlFor="source-status-filter" className="mt-4 flex items-center gap-2 text-sm">{t("sources.filter")}
      <select id="source-status-filter" value={filter} onChange={(event) => setFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
        {["all", "healthy", "running", "failed", "stale", "interrupted", "not_imported"].map((state) => <option key={state} value={state}>{t(`sources.${state}`)} · {state === "all" ? sources.length : sources.filter((source) => source.status === state).length}</option>)}
      </select>
    </label>
    <ul className="mt-4 space-y-3 md:hidden">{visible.map((source) => <li key={`${source.source}-${source.dataset}-${source.cityCode}`} className="rounded-lg border border-slate-200 p-3">
      <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium">{t(`data.dataset.${source.dataset}`)}</p><p className="mt-1 text-xs text-slate-500">{source.source} · {CITY_NAMES[source.cityCode] ?? (source.cityCode || t("sources.global"))}</p></div><SourceState source={source} /></div>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
        <div><dt className="text-slate-500">{t("sources.col.attempt")}</dt><dd className="mt-1">{source.lastAttemptAt ? shortTime(source.lastAttemptAt, true) : "—"}</dd></div>
        <div><dt className="text-slate-500">{t("sources.col.success")}</dt><dd className="mt-1">{source.lastSuccessfulAt ? shortTime(source.lastSuccessfulAt, true) : "—"}</dd></div>
        <div><dt className="text-slate-500">{t("sources.col.rows")}</dt><dd className="mt-1 tabular-nums">{source.rowsUpserted?.toLocaleString() ?? "—"}</dd></div>
        <div><dt className="text-slate-500">{t("sources.col.error")}</dt><dd className="mt-1">{source.errorKind ? t(`data.errorKind.${source.errorKind}`) : "—"}</dd></div>
      </dl>
    </li>)}</ul>
    <div className="mt-3 hidden overflow-x-auto md:block">
      <table className="w-full min-w-[52rem] text-left text-sm">
        <thead className="border-b border-slate-200 text-xs text-slate-500"><tr>{["dataset", "city", "status", "attempt", "success", "rows", "error"].map((key) => <th key={key} className="px-2 py-2 font-medium">{t(`sources.col.${key}`)}</th>)}</tr></thead>
        <tbody>{visible.map((source) => <tr key={`${source.source}-${source.dataset}-${source.cityCode}`} className="border-b border-slate-100 last:border-0">
          <td className="px-2 py-3 font-medium">{t(`data.dataset.${source.dataset}`)}<span className="mt-0.5 block text-xs text-slate-500">{source.source}</span></td>
          <td className="px-2 py-3">{CITY_NAMES[source.cityCode] ?? (source.cityCode || t("sources.global"))}</td>
          <td className="px-2 py-3"><SourceState source={source} /></td>
          <td className="whitespace-nowrap px-2 py-3 text-xs">{source.lastAttemptAt ? shortTime(source.lastAttemptAt, true) : "—"}</td>
          <td className="whitespace-nowrap px-2 py-3 text-xs">{source.lastSuccessfulAt ? shortTime(source.lastSuccessfulAt, true) : "—"}</td>
          <td className="px-2 py-3 tabular-nums">{source.rowsUpserted?.toLocaleString() ?? "—"}</td>
          <td className="px-2 py-3 text-xs">{source.errorKind ? t(`data.errorKind.${source.errorKind}`) : "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {!visible.length && <p className="py-6 text-center text-sm text-slate-500">{t("sources.empty")}</p>}
  </section>;
}

function SourceState({ source }: { source: SourceHealth }) {
  const { t } = useLanguage();
  return <span className={cn("whitespace-nowrap rounded-full px-2 py-1 text-xs", source.status === "healthy" ? "bg-emerald-50 text-emerald-700" : source.status === "failed" || source.status === "interrupted" ? "bg-red-50 text-red-700" : source.status === "stale" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600")}>{t(`sources.${source.status}`)}</span>;
}
