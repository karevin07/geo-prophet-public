import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Community, CommunityComparison, ComparedCommunity, Place, TransactionAPI } from "../../lib/api";
import { CITY_NAMES } from "../../lib/data-status";
import { useLanguage } from "../../lib/i18n";
import { formatWan } from "../../lib/price-scale";
import { formatRent, formatYield } from "../../lib/rent";
import { tabPath } from "../../lib/url-state";
import { fill } from "../../lib/utils";
import YoYBadge from "../YoYBadge";
import { buildingAge } from "./community-data";
import { comparisonChart } from "./comparison-data";

const colors = ["#1f6f78", "#e8704f", "#6366f1"];
const card = "rounded-xl border border-slate-200 bg-white p-5 shadow-sm";

interface Props {
  api: TransactionAPI;
  ids: string[];
  onChange: (ids: string[]) => void;
  onShowCommunity: (id: string) => void;
}

export default function CommunityComparePage({ api, ids, onChange, onShowCommunity }: Props) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [report, setReport] = useState<CommunityComparison | null>(null);
  const [selected, setSelected] = useState<Record<string, Community>>({});
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const selection = ids.join(",");

  useEffect(() => {
    const controller = new AbortController();
    setReport(null); setError(false);
    if (ids.length >= 2) {
      api.compareCommunities(ids, controller.signal).then((value) => {
        if (controller.signal.aborted) return;
        setReport(value);
        setSelected((previous) => ({ ...previous, ...Object.fromEntries(value.communities.map((item) => [item.community.id, item.community])) }));
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    } else if (ids.length === 1) {
      api.community(ids[0], controller.signal).then((value) => {
        if (!controller.signal.aborted) setSelected((previous) => ({ ...previous, [value.community.id]: value.community }));
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    }
    return () => controller.abort();
  }, [api, selection, reload]); // IDs are represented by the stable selection string.

  useEffect(() => {
    const controller = new AbortController();
    setResults([]); setSearchError(false); setSearching(false);
    if (query.trim().length < 2 || ids.length >= 3) return () => controller.abort();
    setSearching(true);
    const timer = window.setTimeout(() => {
      api.searchPlaces(query.trim(), controller.signal).then((places) => {
        if (!controller.signal.aborted) setResults(places.filter((place) => place.kind === "community" && place.communityId && !ids.includes(place.communityId)));
      }).catch(() => { if (!controller.signal.aborted) setSearchError(true); })
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [api, query, selection]);

  return <main className="h-full overflow-y-auto bg-canvas">
    <div className="mx-auto max-w-[1280px] space-y-5 px-4 py-6 sm:px-6">
      <header><p className="text-xs font-semibold text-brand-700">{t("nav.group.region")}</p><h1 className="mt-1 text-2xl font-semibold text-slate-900">{t("compare.title")}</h1><p className="mt-2 text-sm text-slate-500">{t("compare.intro")}</p></header>
      <section className={card}>
        <label className="text-sm font-medium" htmlFor="community-search">{t("compare.search")}</label>
        <div className="relative mt-2 max-w-xl"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden />
          <input id="community-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} disabled={ids.length >= 3} placeholder={t("compare.placeholder")} className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm disabled:bg-slate-100" />
        </div>
        <div aria-live="polite" className="mt-2 text-xs text-slate-500">
          {ids.length >= 3 ? t("compare.full") : searching ? t("status.loading") : searchError ? t("compare.searchError") : query.trim().length >= 2 && results.length === 0 ? t("compare.noResults") : t("compare.searchNote")}
        </div>
        {results.length > 0 && <ul className="mt-2 max-w-xl divide-y divide-slate-100 rounded-lg border border-slate-200">{results.map((place) => <li key={place.communityId}>
          <button onClick={() => { onChange([...ids, place.communityId!]); setQuery(""); setResults([]); }} className="w-full px-3 py-3 text-left text-sm hover:bg-brand-50">{place.label}</button>
        </li>)}</ul>}
        <div className="mt-4 grid gap-3 md:grid-cols-3">{ids.map((id, index) => {
          const community = selected[id];
          return <div key={id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 p-3" style={{ borderTopColor: colors[index], borderTopWidth: 3 }}>
            <div className="min-w-0"><p className="break-words text-sm font-semibold">{community?.name || community?.address || id}</p>{community?.name && <p className="mt-1 text-xs text-slate-500">{community.address}</p>}</div>
            <button onClick={() => onChange(ids.filter((value) => value !== id))} aria-label={fill(t("compare.remove"), { name: community?.name || community?.address || id })} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
          </div>;
        })}</div>
      </section>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{t("compare.error")} <button onClick={() => setReload((value) => value + 1)} className="underline">{t("analysis.retry")}</button></div>}
      {ids.length < 2 ? <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">{t("compare.choose")}</p> : !report && !error ? <div aria-busy className="h-72 animate-pulse rounded-xl bg-white" /> : report && <>
        <div className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-800">
          {report.through ? fill(t("compare.period"), { from: report.from, through: report.through }) : t("compare.noCoverage")}
          {report.through && <p className="mt-1 text-xs">{report.rentCoverage ? fill(t("compare.rentPeriod"), { from: report.rentFrom, through: report.through }) : t("compare.noRentCoverage")}</p>}
        </div>
        <div className={`grid gap-4 ${ids.length === 3 ? "lg:grid-cols-3" : "md:grid-cols-2"}`}>
          {report.communities.map((item, index) => <CommunityColumn key={item.community.id} item={item} color={colors[index]} onShowCommunity={onShowCommunity} coverage={!!report.through} />)}
        </div>
        {report.through && <section className={card}>
          <h2 className="font-semibold">{t("compare.trend")}</h2><p className="mt-1 text-xs text-slate-500">{t("compare.trendNote")}</p>
          <div className="mt-4 flex flex-wrap gap-4 text-xs">{report.communities.map((item, index) => <span key={item.community.id} style={{ color: colors[index] }}>● {item.community.name || item.community.address}</span>)}</div>
          <div className="mt-4 h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={comparisonChart(report)}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="year" tick={{ fontSize: 12 }} /><YAxis tick={{ fontSize: 12 }} unit={t("chart.unit")} width={65} />
            <Tooltip formatter={(value) => typeof value === "number" ? `${value.toFixed(1)} ${t("chart.unit")}` : "—"} />
            {report.communities.map((item, index) => <Line key={item.community.id} dataKey={item.community.id} name={item.community.name || item.community.address} stroke={colors[index]} strokeWidth={2} connectNulls={false} />)}
          </LineChart></ResponsiveContainer></div>
          <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[28rem] text-left text-sm"><caption className="sr-only">{t("compare.trend")}</caption><thead><tr className="border-b border-slate-200"><th className="py-2">{t("compare.year")}</th>{report.communities.map((item) => <th key={item.community.id} className="px-3 py-2">{item.community.name || item.community.address}</th>)}</tr></thead><tbody>
            {report.communities[0].years.map((year) => <tr key={year.year} className="border-b border-slate-100"><th className="py-3 font-medium">{year.year}{year.provisional ? " *" : ""}</th>{report.communities.map((item) => {
              const point = item.years.find((value) => value.year === year.year);
              return <td key={item.community.id} className="px-3 py-3 tabular-nums">{point?.medianPricePerPing != null ? `${formatWan(point.medianPricePerPing)} ${t("chart.unit")}` : "—"}<span className="mt-1 block text-xs text-slate-500">{fill(t("compare.sales"), { count: point?.sales ?? 0 })}</span></td>;
            })}</tr>)}
          </tbody></table></div>
        </section>}
        <p className="text-xs leading-relaxed text-slate-500">{t("compare.caution")}</p>
      </>}
    </div>
  </main>;
}

function CommunityColumn({ item, color, coverage, onShowCommunity }: { item: ComparedCommunity; color: string; coverage: boolean; onShowCommunity: (id: string) => void }) {
  const { t } = useLanguage();
  const { community, rent } = item;
  const age = buildingAge(community.completedOn);
  return <section className={card} style={{ borderTopColor: color, borderTopWidth: 3 }}>
    <h2 className="text-lg font-semibold">{community.name || community.address}</h2>
    <span className="mt-2 inline-block rounded-full bg-brand-50 px-2 py-1 text-xs text-brand-700" title={t(community.name ? "community.namedHint" : "community.unnamedHint")}>{t(community.name ? "community.named" : "community.unnamed")}</span>
    <p className="mt-2 text-xs text-slate-500">{CITY_NAMES[community.cityCode]}{community.district} · {community.category} · {age === null ? "—" : fill(t("compare.age"), { age })} · {community.totalFloors ?? "—"} {t("compare.floors")}</p>
    <dl className="mt-4 divide-y divide-slate-100 text-sm">
      <Metric label={t("compare.price")} value={item.medianPricePerPing == null ? "—" : `${formatWan(item.medianPricePerPing)} ${t("chart.unit")}`} note={!coverage ? t("compare.noCoverage") : fill(t("compare.priceNote"), { count: item.recentSales })} />
      <div className="flex items-center justify-between py-3"><dt>{t("compare.yoy")}</dt><dd>{item.priceYoY == null ? "—" : <YoYBadge value={item.priceYoY} />}</dd></div>
      <dd className="pb-3 text-xs text-slate-500">{coverage ? fill(t("compare.yoyNote"), { current: item.recentSales, previous: item.previousSales }) : t("compare.noCoverage")}</dd>
      <Metric label={t("compare.area")} value={item.medianAreaPing == null ? "—" : `${item.medianAreaPing.toFixed(1)} ${t("compare.ping")}`} />
      <Metric label={t("compare.rent")} value={rent?.medianMonthlyRent == null ? "—" : formatRent(rent.medianMonthlyRent)} note={!coverage ? t("compare.noCoverage") : rent ? fill(t("compare.rentNote"), { count: rent.leases }) : t("compare.noRentCoverage")} />
      <Metric label={t("compare.yield")} value={formatYield(rent?.grossYield ?? null)} note={t("compare.yieldNote")} />
    </dl>
    <a href={`${tabPath("community")}?id=${community.id}`} onClick={(event) => { if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onShowCommunity(community.id); }} className="mt-4 block text-sm font-medium text-brand-700 underline underline-offset-4">{t("compare.detail")}</a>
  </section>;
}

function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="py-3"><dt className="text-slate-600">{label}</dt><dd className="mt-1 font-semibold tabular-nums text-slate-900">{value}{note && <span className="mt-1 block text-xs font-normal leading-relaxed text-slate-500">{note}</span>}</dd></div>;
}
