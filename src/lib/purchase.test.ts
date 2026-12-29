import { describe, expect, it } from "vitest";
import { amortization, emptyPurchases, mergePurchases, mortgage, newPurchaseCase, newScenario, parsePurchases, purchaseSummary, type Scenario } from "./purchase";
import { PurchaseStore } from "./purchase-store";
import { addBookmark, emptyResearch } from "./research";

const base = (): Scenario => ({ ...newScenario("Base"), price: 20_000_000, principal: 12_000_000, rate: 2.5, years: 30, fees: 300_000, renovation: 500_000, reserve: 200_000, income: 140_000, living: 70_000, housing: 5000, otherDebt: 0 });
function sample() { return { ...emptyPurchases("http"), cases: [newPurchaseCase("Home", "Base")] }; }
function memory() {
  let raw: string | null = null, blocked = false;
  return { storage: { getItem: () => raw, setItem: (_key: string, value: string) => { if (blocked) throw Error("quota"); raw = value; } }, setRaw: (value: string) => { raw = value; }, block: () => { blocked = true; } };
}

describe("owner-occupied cash and loan calculations", () => {
  it("separates initial spending, reserve and unknown available cash", () => {
    const result = purchaseSummary(base());
    expect(result.payment).toBeCloseTo(47414.51, 2);
    expect(result.downPayment).toBe(8_000_000); expect(result.spent).toBe(8_800_000); expect(result.cashNeeded).toBe(9_000_000);
    expect(result.cashRemaining).toBeNull(); expect(result.budget).toBeCloseTo(17585.49, 2);
    expect(purchaseSummary({ ...base(), availableCash: 8_000_000 }).cashRemaining).toBe(-1_000_000);
  });
  it("does not reduce mortgage payments when only the offer changes", () => {
    const result = purchaseSummary({ ...base(), price: 19_000_000 });
    expect(result.cashNeeded).toBe(8_000_000); expect(result.payment).toBe(purchaseSummary(base()).payment);
  });
  it("shows a shortfall under higher rates and lower income", () => {
    const result = purchaseSummary({ ...base(), rate: 3.5, income: 112_000 });
    expect(Math.round(result.payment!)).toBe(53885); expect(Math.round(result.budget!)).toBe(-16885);
  });
  it("amortizes the entire principal and reconciles each month's cash", () => {
    const schedule = amortization(base());
    expect(schedule).toHaveLength(360); expect(schedule[0].interest).toBe(25_000); expect(schedule.at(-1)!.balance).toBe(0);
    expect(schedule.reduce((sum, row) => sum + row.principal, 0)).toBeCloseTo(12_000_000, 5);
    for (const row of schedule) { expect(row.payment).toBeCloseTo(row.principal + row.interest, 8); expect(row.balance).toBeGreaterThanOrEqual(0); }
  });
  it("supports zero and tiny rates, cash purchases, and incomplete inputs", () => {
    expect(mortgage(120_000, 0, 1)?.payment).toBe(10_000);
    expect(mortgage(120_000, 1e-12, 1)?.payment).toBeCloseTo(10_000, 6);
    expect(mortgage(0, null, null)?.payment).toBe(0);
    expect(mortgage(1000, null, 30)).toBeNull(); expect(mortgage(1000, 2, 0)).toBeNull(); expect(mortgage(1000, 2, 1.5)).toBeNull();
    expect(mortgage(-1, 2, 30)).toBeNull(); expect(mortgage(1000, Infinity, 30)).toBeNull();
    expect(purchaseSummary({ ...base(), living: null }).budget).toBeNull(); expect(purchaseSummary({ ...base(), income: 0 }).ratio).toBeNull();
    expect(purchaseSummary({ ...base(), price: 1 }).cashNeeded).toBeNull();
  });
});

describe("case backup validation and merge", () => {
  it("upgrades version 1 in memory and keeps its original cash and monthly assumptions", () => {
    const legacy = JSON.parse(JSON.stringify(sample()));
    legacy.version = 1;
    const old = legacy.cases[0].scenarios[0];
    delete old.graceMonths; delete old.rateChanges;
    old.principal = 12_000_000; old.rate = 2.5;
    const raw = JSON.stringify(legacy), m = memory(); m.setRaw(raw);
    const store = new PurchaseStore(m.storage, "cases", "http");
    const migrated = store.getSnapshot().data;
    expect(migrated.version).toBe(2);
    expect(migrated.cases[0].scenarios[0].graceMonths).toBe(0);
    expect(migrated.cases[0].scenarios[0].rateChanges).toEqual([]);
    expect(purchaseSummary(migrated.cases[0].scenarios[0]).payment).toBeCloseTo(47414.51, 2);
    expect(m.storage.getItem()).toBe(raw);
    store.commit((data) => data, store.getSnapshot().revision);
    expect(JSON.parse(m.storage.getItem()!).version).toBe(2);
  });
  it("round trips advanced terms and keeps the highest payment in scenario summaries", () => {
    const data = sample(); data.cases[0].scenarios[0] = { ...base(), graceMonths: 24, rateChanges: [{ fromMonth: 13, rate: 3 }, { fromMonth: 37, rate: 3.5 }] };
    const parsed = parsePurchases(JSON.stringify(data), "http");
    expect(parsed).toEqual(data);
    const result = purchaseSummary(parsed.cases[0].scenarios[0]);
    expect(result.payment).toBe(25_000); expect(Math.round(result.afterGracePayment!)).toBe(52_832);
    expect(Math.round(result.maxPayment!)).toBe(55_977); expect(Math.round(result.minBudget!)).toBe(9_023);
    expect(Math.round(result.totalInterest!)).toBe(7_430_459);
    const incomplete = { ...base(), rateChanges: [{ fromMonth: null, rate: null }] };
    expect(purchaseSummary(incomplete).payment).toBeNull();
    expect(parsePurchases(JSON.stringify({ ...data, cases: [{ ...data.cases[0], scenarios: [incomplete] }] }), "http").cases[0].scenarios[0]).toEqual(incomplete);
  });
  it.each([
    { graceMonths: 360 }, { graceMonths: 1.5 }, { graceMonths: -1 },
    { rateChanges: [{ fromMonth: 1, rate: 3 }] }, { rateChanges: [{ fromMonth: 361, rate: 3 }] },
    { rateChanges: [{ fromMonth: 13, rate: 101 }] },
    { rateChanges: [{ fromMonth: 13, rate: 3 }, { fromMonth: 13, rate: 4 }] },
    { rateChanges: [{ fromMonth: 25, rate: 3 }, { fromMonth: 13, rate: 4 }] },
    { rateChanges: Array.from({ length: 6 }, (_, i) => ({ fromMonth: i + 2, rate: 3 })) },
  ])("rejects invalid advanced backup terms: %j", (patch) => {
    const data = sample(); Object.assign(data.cases[0].scenarios[0], patch);
    expect(() => parsePurchases(JSON.stringify(data), "http")).toThrow("invalid");
  });
  it("round trips incomplete drafts and preserves reference snapshots independently", () => {
    const data = sample();
    data.cases[0].references = addBookmark(emptyResearch("http"), { kind: "district", title: "District", city: "a", district: "Synthetic", pricePerPing: 400_000, period: "" }).items;
    const parsed = parsePurchases(JSON.stringify(data), "http");
    expect(parsed).toEqual(data); parsed.cases[0].scenarios[0].price = 123;
    expect(data.cases[0].scenarios[0].price).toBeNull(); expect(parsed.cases[0].references[0].target.pricePerPing).toBe(400_000);
  });
  it("drops unrecognized fields, including arbitrary URLs", () => {
    const data = sample(), raw = { ...data, url: "https://invalid.example", cases: data.cases.map((c) => ({ ...c, html: "<script>" })) };
    expect(parsePurchases(JSON.stringify(raw), "http")).toEqual(data);
  });
  it.each([
    (d: ReturnType<typeof sample>) => { d.version = 3 as 2; },
    (d: ReturnType<typeof sample>) => { d.cases.push(d.cases[0]); },
    (d: ReturnType<typeof sample>) => { d.cases[0].scenarios.push(d.cases[0].scenarios[0]); },
    (d: ReturnType<typeof sample>) => { d.cases[0].scenarios = []; },
    (d: ReturnType<typeof sample>) => { d.cases[0].scenarios[0].principal = -1; },
    (d: ReturnType<typeof sample>) => { d.cases[0].scenarios[0].rate = 101; },
    (d: ReturnType<typeof sample>) => { d.cases[0].scenarios[0].years = 1.5; },
    (d: ReturnType<typeof sample>) => { d.cases[0].scenarios[0].price = 1; d.cases[0].scenarios[0].principal = 2; },
    (d: ReturnType<typeof sample>) => { d.cases[0].title = " "; },
    (d: ReturnType<typeof sample>) => { d.cases[0].updatedAt = "2026-02-30T00:00:00.000Z"; },
  ])("rejects invalid contracts %#", (mutate) => { const data = sample(); mutate(data); expect(() => parsePurchases(JSON.stringify(data), "http")).toThrow("invalid"); });
  it("rejects malformed, oversized and cross-source backups", () => {
    expect(() => parsePurchases("{", "http")).toThrow("invalid");
    expect(() => parsePurchases(" ".repeat(2_000_001), "http")).toThrow("limit");
    expect(() => parsePurchases(JSON.stringify(sample()), "mock")).toThrow("source");
  });
  it("merges only new IDs without replacing local notes or scenarios", () => {
    const local = sample(), incoming = structuredClone(local); local.cases[0].note = "Keep"; incoming.cases[0].note = "Replace";
    incoming.cases.push(newPurchaseCase("Other", "Other"));
    const merged = mergePurchases(local, incoming);
    expect(merged.added).toBe(1); expect(merged.duplicates).toBe(1); expect(merged.data.cases[0].note).toBe("Keep");
    expect(() => mergePurchases(local, { ...incoming, source: "mock" })).toThrow("source");
  });
});

describe("case persistence", () => {
  it("never publishes a quota-failed change", () => {
    const m = memory(), store = new PurchaseStore(m.storage, "cases", "http"), before = store.getSnapshot(); m.block();
    expect(() => store.commit(() => sample(), before.revision)).toThrow("storage"); expect(store.getSnapshot()).toBe(before);
  });
  it("loads across instances and blocks stale forms and stale tabs", () => {
    const m = memory(), one = new PurchaseStore(m.storage, "cases", "http"), two = new PurchaseStore(m.storage, "cases", "http");
    one.commit(() => sample(), 0);
    expect(() => two.commit(() => emptyPurchases("http"), 0)).toThrow("conflict");
    expect(two.getSnapshot().data.cases).toHaveLength(1);
    expect(() => two.commit(() => sample(), 0)).toThrow("changed");
    const reloaded = new PurchaseStore(m.storage, "cases", "http"); expect(reloaded.getSnapshot().data).toEqual(one.getSnapshot().data);
  });
  it("protects damaged storage and can retry after it becomes readable", () => {
    const m = memory(); m.setRaw("bad"); const store = new PurchaseStore(m.storage, "cases", "http");
    expect(store.getSnapshot().problem).toBe("invalid"); expect(() => store.commit(() => sample(), 1)).toThrow("invalid");
    m.setRaw(JSON.stringify(sample())); store.reload(); expect(store.getSnapshot().problem).toBeNull();
    const before = store.getSnapshot(); store.reload(); expect(store.getSnapshot()).toBe(before);
    expect(new PurchaseStore(undefined, "cases", "http").getSnapshot().problem).toBe("storage");
  });
});
