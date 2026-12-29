import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LanguageProvider, translations } from "../../lib/i18n";
import { addBookmark, emptyResearch } from "../../lib/research";
import ResearchEditor from "./ResearchEditor";

describe("research editor", () => {
  it("renders an accessible sheet and treats imported notes as plain text", () => {
    const item = addBookmark(emptyResearch("http"), { kind: "district", city: "a", district: "中山區", title: "中山區", pricePerPing: null, period: "" }).items[0];
    item.note = '<img src=x onerror="alert(1)">';
    const html = renderToStaticMarkup(<LanguageProvider><ResearchEditor item={item} lists={[]} error="" onClose={() => {}} onSave={() => {}} /></LanguageProvider>);
    expect(html).toContain('aria-label="編輯筆記與清單"');
    expect(html).toContain('for="research-note"');
    expect(html).toContain('aria-describedby="research-tags-hint"');
    expect(html).toContain("未分類");
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<img");
  });
  it("provides both languages for entry points, states and storage failures", () => {
    for (const language of ["zh", "en"] as const) {
      for (const key of ["nav.research", "nav.description.research", "research.empty", "research.importSummary", "research.localNotice", ...["invalid", "storage", "limit", "source", "changed", "conflict"].map((code) => `research.error.${code}`)]) expect(translations[language][key]).toBeTruthy();
    }
  });
});
