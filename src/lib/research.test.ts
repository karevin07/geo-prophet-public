import { describe, expect, it } from "vitest";
import { addBookmark, editBookmark, emptyResearch, filterResearch, MAX_NOTE, mergeResearch, parseResearch, removeList, ResearchFailure, targetKey, type ResearchData, type ResearchTarget } from "./research";

export const community: ResearchTarget = { kind: "community", title: "測試社區", city: "a", district: "中山區", communityId: "aaaaaaaaaaaa", address: "測試街1號", inferredName: true, pricePerPing: 600000, period: "2025-07 ～ 2026-06" };
const now = "2026-10-14T00:00:00.000Z";
const data = () => addBookmark(emptyResearch("http"), community, now);
function errorCode(run: () => unknown, code: string) { try { run(); expect.fail("must reject"); } catch (error) { expect(error).toBeInstanceOf(ResearchFailure); expect((error as ResearchFailure).code).toBe(code); } }

describe("personal research", () => {
  it("round-trips every bookmark kind and preserves plain text, not executable markup", () => {
    let saved = data();
    saved = addBookmark(saved, { kind: "district", title: "中山區", city: "a", district: "中山區", pricePerPing: null, period: "" }, now);
    saved = addBookmark(saved, { kind: "transaction", title: "測試街1號", city: "a", district: "中山區", transactionId: "sale-001", date: "2025-11-12", totalPrice: 20000000, pricePerPing: 600000, area: 33, buildingType: "住宅大樓", lat: 25.05, lng: 121.5, precision: "road" }, now);
    saved = editBookmark(saved, saved.items[0].key, { note: "<script>alert(1)</script>", tags: ["待研究"], listId: null }, now);
    expect(parseResearch(JSON.stringify(saved), "http")).toEqual(saved);
  });
  it("does not replace notes or snapshots when bookmarking the same target again", () => {
    const saved = editBookmark(data(), targetKey(community), { note: "已研究", tags: [], listId: null }, now);
    expect(addBookmark(saved, { ...community, pricePerPing: 999999 }, now)).toBe(saved);
  });
  it("deleting a list unfiles its bookmarks without losing notes", () => {
    const saved: ResearchData = { ...data(), lists: [{ id: "one", name: "自住" }] };
    const edited = editBookmark(saved, targetKey(community), { note: "待查", tags: ["採光"], listId: "one" }, now);
    expect(removeList(edited, "one").items[0]).toMatchObject({ note: "待查", tags: ["採光"], listId: null });
    expect(saved.lists).toHaveLength(1);
  });
  it("merges new entries, preserving local duplicate notes and list names", () => {
    const local = { ...data(), lists: [{ id: "same", name: "本機" }] };
    local.items[0].note = "本機筆記";
    const incoming = addBookmark({ ...data(), lists: [{ id: "same", name: "外來" }] }, { kind: "district", city: "f", district: "板橋區", title: "板橋區", pricePerPing: null, period: "" }, now);
    const merged = mergeResearch(local, incoming);
    expect(merged).toMatchObject({ added: 1, duplicates: 1 });
    expect(merged.data.items.find((item) => item.target.kind === "community")?.note).toBe("本機筆記");
    expect(merged.data.lists[0].name).toBe("本機");
    expect(local.items).toHaveLength(1);
  });
  it("filters by list, kind and all search terms without mutating order", () => {
    const saved = editBookmark(data(), targetKey(community), { note: "採光 待查", tags: ["學區"], listId: null }, now);
    expect(filterResearch(saved, "unfiled", "community", "採光 學區")).toHaveLength(1);
    expect(filterResearch(saved, "all", "transaction", "")).toHaveLength(0);
    expect(filterResearch(saved, "absent", "all", "")).toHaveLength(0);
  });
  it("rejects wrong versions, sources, invalid JSON and oversized notes", () => {
    errorCode(() => parseResearch("{bad", "http"), "invalid");
    errorCode(() => parseResearch(JSON.stringify({ ...data(), version: 2 }), "http"), "invalid");
    errorCode(() => parseResearch(JSON.stringify(data()), "snapshot"), "source");
    errorCode(() => editBookmark(data(), targetKey(community), { note: "x".repeat(MAX_NOTE + 1), tags: [], listId: null }), "limit");
    errorCode(() => editBookmark(data(), "missing", { note: "", tags: [], listId: null }), "changed");
  });
  it("rejects malformed identities, duplicate keys, orphan lists and invalid timestamps", () => {
    for (const modify of [
      (saved: ResearchData) => { saved.items.push(saved.items[0]); },
      (saved: ResearchData) => { saved.items[0].key = "forged"; },
      (saved: ResearchData) => { saved.items[0].listId = "missing"; },
      (saved: ResearchData) => { saved.items[0].savedAt = "2026-02-30T00:00:00.000Z"; },
    ]) { const saved = data(); modify(saved); errorCode(() => parseResearch(JSON.stringify(saved), "http"), "invalid"); }
    errorCode(() => editBookmark(data(), targetKey(community), { note: "", tags: Array(11).fill("too many"), listId: null }), "limit");
  });
  it("rejects arbitrary URLs as targets and drops unknown object keys", () => {
    const saved = data();
    (saved.items[0].target as unknown as Record<string, unknown>).url = "javascript:alert(1)";
    expect(JSON.stringify(parseResearch(JSON.stringify(saved), "http"))).not.toContain("javascript:");
    errorCode(() => addBookmark(data(), { ...community, communityId: "javascript:x" }), "invalid");
  });
  it("limits bookmark count and backup byte size", () => {
    const saved = emptyResearch("http");
    for (let index = 0; index < 500; index++) saved.items.push({ ...data().items[0], key: `district:a:測試${index}`, target: { kind: "district", city: "a", district: `測試${index}`, title: `測試${index}`, pricePerPing: null, period: "" } });
    errorCode(() => addBookmark(saved, community), "limit");
    errorCode(() => parseResearch(" ".repeat(2_000_001), "http"), "limit");
  });
  it("rejects reserved list IDs and incorrectly typed list references", () => {
    errorCode(() => parseResearch(JSON.stringify({ ...data(), lists: [{ id: "all", name: "bad" }] }), "http"), "invalid");
    const saved = { ...data(), lists: [{ id: "123", name: "List" }] };
    (saved.items[0] as unknown as Record<string, unknown>).listId = 123;
    errorCode(() => parseResearch(JSON.stringify(saved), "http"), "invalid");
  });
});
