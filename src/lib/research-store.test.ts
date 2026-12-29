import { describe, expect, it } from "vitest";
import { addBookmark, emptyResearch, ResearchFailure, type ResearchTarget } from "./research";
import { ResearchStore, type ResearchStorage } from "./research-store";

const target: ResearchTarget = { kind: "district", title: "台北市中山區", city: "a", district: "中山區", pricePerPing: null, period: "" };
function memory() { const values = new Map<string,string>(); const storage: ResearchStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key,value); } }; return { values,storage }; }

describe("research browser storage", () => {
  it("persists before notifying listeners and survives reload", () => {
    const { values, storage } = memory(), store = new ResearchStore(storage,"test","http");
    let calls = 0;
    const unsubscribe = store.subscribe(() => { expect(values.has("test")).toBe(true); calls++; });
    store.commit((data) => addBookmark(data,target));
    expect(calls).toBe(1); unsubscribe();
    expect(new ResearchStore(storage,"test","http").getSnapshot().data.items).toHaveLength(1);
  });
  it("does not claim success or replace memory on quota failure", () => {
    const store = new ResearchStore({ getItem: () => null, setItem: () => { throw new Error("quota"); } },"test","http");
    const before = store.getSnapshot();
    expect(() => store.commit((data) => addBookmark(data,target))).toThrow("storage");
    expect(store.getSnapshot()).toBe(before);
  });
  it("keeps corrupt stored data untouched and blocks writes", () => {
    const { values,storage } = memory(); values.set("test","broken");
    const store = new ResearchStore(storage,"test","http");
    expect(store.getSnapshot().problem).toBe("invalid");
    expect(() => store.commit((data) => addBookmark(data,target))).toThrow(ResearchFailure);
    expect(values.get("test")).toBe("broken");
  });
  it("rejects stale writers and loads the latest state", () => {
    const { storage } = memory(), one = new ResearchStore(storage,"test","http"), two = new ResearchStore(storage,"test","http");
    one.commit((data) => addBookmark(data,target));
    expect(() => two.commit(() => emptyResearch("http"))).toThrow("conflict");
    expect(two.getSnapshot().data.items).toHaveLength(1);
    expect(() => two.commit((data) => data, 0)).toThrow("changed");
  });
  it("surfaces unavailable storage and supports a retry after read permission recovers", () => {
    expect(new ResearchStore(undefined,"test","http").getSnapshot().problem).toBe("storage");
    let blocked = true;
    const store = new ResearchStore({ getItem: () => { if (blocked) throw new Error("blocked"); return null; }, setItem: () => {} },"test","http");
    blocked = false; store.reload(); expect(store.getSnapshot().problem).toBeNull();
  });
  it("does not rewrite a duplicate bookmark", () => {
    const { storage } = memory(), store = new ResearchStore(storage,"test","http");
    store.commit((data) => addBookmark(data,target)); const before = store.getSnapshot();
    store.commit((data) => addBookmark(data,target)); expect(store.getSnapshot()).toBe(before);
  });
  it("does not invalidate an open form when re-reading unchanged data", () => {
    const { storage } = memory(), store = new ResearchStore(storage, "test", "http");
    store.commit((data) => addBookmark(data, target));
    const before = store.getSnapshot();
    store.reload();
    expect(store.getSnapshot()).toBe(before);
  });
});
