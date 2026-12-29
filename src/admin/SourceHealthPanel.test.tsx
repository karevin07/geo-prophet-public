import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LanguageProvider, translations } from "../lib/i18n";
import type { SourceHealth } from "../lib/api";
import SourceHealthPanel from "./SourceHealthPanel";

describe("source health panel", () => {
  it("keeps last success and zero writes visible when the latest run fails", () => {
    const source: SourceHealth = { source: "tdx", dataset: "transit", cityCode: "", status: "failed", lastAttemptAt: "2026-10-13T00:00:00Z", lastSuccessfulAt: "2026-10-10T00:00:00Z", rowsUpserted: 0, errorKind: "rate_limited" };
    const html = renderToStaticMarkup(<LanguageProvider><SourceHealthPanel sources={[source]} /></LanguageProvider>);
    expect(html).toContain('href="/admin/sync"');
    expect(html).toContain("限流");
    expect(html).toContain("跨縣市");
    expect(html).toContain("2026");
    expect(html).toContain('tabular-nums">0<');
    expect(html).not.toContain("undefined");
  });
  it("translates every status in both languages", () => {
    for (const language of ["zh", "en"] as const) {
      for (const state of ["not_imported", "healthy", "running", "failed", "stale", "interrupted"]) expect(translations[language][`sources.${state}`]).toBeTruthy();
    }
  });
});
