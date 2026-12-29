/** Personal research is deliberately independent of the API and contains no external URLs. */
export type ResearchSource = "http" | "mock" | "snapshot";
export const MAX_BOOKMARKS = 500;
export const MAX_LISTS = 50;
export const MAX_BACKUP_BYTES = 2_000_000;
export const MAX_NOTE = 5000;

interface TargetBase { title: string; city: "a" | "f" | "h"; district: string }
export type ResearchTarget =
  | (TargetBase & { kind: "transaction"; transactionId: string; date: string; totalPrice: number; pricePerPing: number; area: number; buildingType: string; lat: number; lng: number; precision: string })
  | (TargetBase & { kind: "community"; communityId: string; address: string; inferredName: boolean; pricePerPing: number | null; period: string })
  | (TargetBase & { kind: "district"; pricePerPing: number | null; period: string });
export interface ResearchItem { key: string; target: ResearchTarget; savedAt: string; updatedAt: string; listId: string | null; tags: string[]; note: string }
export interface ResearchList { id: string; name: string }
/** getRandomValues also works on the HTTP Tailnet site, unlike crypto.randomUUID. */
export function newResearchListID(): string {
  return `list-${Date.now().toString(36)}-${Array.from(crypto.getRandomValues(new Uint32Array(2)), (value) => value.toString(36)).join("-")}`;
}
export interface ResearchData { version: 1; source: ResearchSource; lists: ResearchList[]; items: ResearchItem[] }
export type ResearchError = "invalid" | "source" | "limit" | "storage" | "conflict" | "changed";
export class ResearchFailure extends Error {
  constructor(public code: ResearchError) { super(code); }
}
export const emptyResearch = (source: ResearchSource): ResearchData => ({ version: 1, source, lists: [], items: [] });
const fail = (code: ResearchError = "invalid"): never => { throw new ResearchFailure(code); };
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number, empty = false): string {
  if (typeof value !== "string" || (!empty && !value.trim())) return fail();
  if (value.length > max) return fail("limit");
  return value;
}
function numeric(value: unknown, min = 0, max = 1e12): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) return fail();
  return value;
}
const price = (value: unknown): number | null => value === null ? null : numeric(value);
function date(value: unknown): string {
  const parsed = text(value, 24);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(parsed) || !Number.isFinite(Date.parse(parsed)) || new Date(parsed).toISOString() !== parsed) return fail();
  return parsed;
}
function identifier(value: unknown): string {
  const id = text(value, 128);
  if (!/^[a-zA-Z0-9_.:-]+$/.test(id)) return fail();
  return id;
}

export function targetKey(target: ResearchTarget): string {
  if (target.kind === "transaction") return `transaction:${target.city}:${target.transactionId}`;
  if (target.kind === "community") return `community:${target.communityId}`;
  return `district:${target.city}:${target.district}`;
}

/** Reconstruct allowlisted fields; imports cannot smuggle URLs, HTML or arbitrary object keys. */
export function validateTarget(value: unknown): ResearchTarget {
  const row = object(value);
  if (row.city !== "a" && row.city !== "f" && row.city !== "h") return fail();
  const base: TargetBase = { title: text(row.title, 300), city: row.city, district: text(row.district, 100) };
  if (row.kind === "transaction") {
    const day = text(row.date, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) return fail();
    if (!["address", "nearby", "road", "district"].includes(String(row.precision))) return fail();
    return { ...base, kind: row.kind, transactionId: identifier(row.transactionId), date: day, totalPrice: numeric(row.totalPrice), pricePerPing: numeric(row.pricePerPing), area: numeric(row.area, 0, 1e6), buildingType: text(row.buildingType, 100), lat: numeric(row.lat, -90, 90), lng: numeric(row.lng, -180, 180), precision: String(row.precision) };
  }
  const period = text(row.period, 32, true);
  if (period && !/^\d{4}-(0[1-9]|1[0-2]) ～ \d{4}-(0[1-9]|1[0-2])$/.test(period)) return fail();
  if (row.kind === "district") return { ...base, kind: row.kind, pricePerPing: price(row.pricePerPing), period };
  if (row.kind === "community") {
    const id = text(row.communityId, 12);
    if (!/^[0-9a-f]{12}$/.test(id) || typeof row.inferredName !== "boolean") return fail();
    return { ...base, kind: row.kind, communityId: id, address: text(row.address, 300), inferredName: row.inferredName, pricePerPing: price(row.pricePerPing), period };
  }
  return fail();
}

export function parseResearch(raw: string, source: ResearchSource): ResearchData {
  if (new TextEncoder().encode(raw).length > MAX_BACKUP_BYTES) return fail("limit");
  let row: Record<string, unknown>;
  try { row = object(JSON.parse(raw)); } catch { return fail(); }
  if (row.version !== 1 || !Array.isArray(row.lists) || !Array.isArray(row.items)) return fail();
  if (row.source !== source) return fail("source");
  if (row.lists.length > MAX_LISTS || row.items.length > MAX_BOOKMARKS) return fail("limit");
  const listIDs = new Set<string>();
  const lists = row.lists.map((value) => {
    const item = object(value), id = identifier(item.id), name = text(item.name, 80);
    if (id === "all" || id === "unfiled" || listIDs.has(id)) return fail();
    listIDs.add(id);
    return { id, name };
  });
  const keys = new Set<string>();
  const items = row.items.map((value): ResearchItem => {
    const item = object(value), target = validateTarget(item.target), key = targetKey(target);
    if (item.key !== key || keys.has(key) || (item.listId !== null && (typeof item.listId !== "string" || !listIDs.has(item.listId)))) return fail();
    if (!Array.isArray(item.tags)) return fail();
    if (item.tags.length > 10) return fail("limit");
    keys.add(key);
    const savedAt = date(item.savedAt), updatedAt = date(item.updatedAt);
    if (updatedAt < savedAt) return fail();
    return { key, target, savedAt, updatedAt, listId: item.listId as string | null, tags: [...new Set(item.tags.map((tag) => text(tag, 32)))], note: text(item.note, MAX_NOTE, true) };
  });
  return { version: 1, source, lists, items };
}

/** Duplicate bookmarks preserve the original snapshot and the owner's existing notes. */
export function addBookmark(data: ResearchData, target: ResearchTarget, now = new Date().toISOString()): ResearchData {
  target = validateTarget(target);
  const key = targetKey(target);
  if (data.items.some((item) => item.key === key)) return data;
  if (data.items.length >= MAX_BOOKMARKS) return fail("limit");
  return { ...data, items: [{ key, target, savedAt: now, updatedAt: now, listId: null, tags: [], note: "" }, ...data.items] };
}

export function editBookmark(data: ResearchData, key: string, patch: Pick<ResearchItem, "note" | "tags" | "listId">, now = new Date().toISOString()): ResearchData {
  if (!data.items.some((item) => item.key === key)) return fail("changed");
  return parseResearch(JSON.stringify({ ...data, items: data.items.map((item) => item.key === key ? { ...item, ...patch, updatedAt: now } : item) }), data.source);
}

export function removeList(data: ResearchData, id: string): ResearchData {
  return { ...data, lists: data.lists.filter((list) => list.id !== id), items: data.items.map((item) => item.listId === id ? { ...item, listId: null } : item) };
}

/** Import merges only new IDs. It never replaces local snapshots, lists or notes. */
export function mergeResearch(local: ResearchData, incoming: ResearchData): { data: ResearchData; added: number; duplicates: number } {
  if (local.source !== incoming.source) return fail("source");
  const keys = new Set(local.items.map((item) => item.key));
  const additions = incoming.items.filter((item) => !keys.has(item.key));
  const lists = [...local.lists, ...incoming.lists.filter((list) => !local.lists.some((current) => current.id === list.id))];
  const data = parseResearch(JSON.stringify({ ...local, lists, items: [...local.items, ...additions] }), local.source);
  return { data, added: additions.length, duplicates: incoming.items.length - additions.length };
}

export function filterResearch(data: ResearchData, list: string, kind: string, query: string): ResearchItem[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return data.items.filter((item) => (list === "all" || (list === "unfiled" ? item.listId === null : item.listId === list)) && (kind === "all" || item.target.kind === kind) && terms.every((term) => [item.target.title, item.target.district, item.note, ...item.tags].join(" ").toLocaleLowerCase().includes(term)))
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.key.localeCompare(b.key));
}
