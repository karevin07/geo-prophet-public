import { useEffect, useSyncExternalStore } from "react";
import { emptyPurchases, parsePurchases, type PurchaseData } from "./purchase";
import { ResearchFailure, type ResearchError, type ResearchSource } from "./research";
import type { ResearchStorage } from "./research-store";

interface Snapshot { data: PurchaseData; problem: ResearchError | null; revision: number }
/** Save before publish. Failed reads/writes never replace the last readable data. */
export class PurchaseStore {
  private listeners = new Set<() => void>();
  private raw: string | null = null;
  private state: Snapshot;
  constructor(private storage: ResearchStorage | undefined, public key: string, private source: ResearchSource) {
    this.state = { data: emptyPurchases(source), problem: null, revision: 0 };
    this.reload();
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private emit() { this.listeners.forEach((fn) => fn()); }
  reload = () => {
    try {
      if (!this.storage) throw new ResearchFailure("storage");
      const raw = this.storage.getItem(this.key);
      if (raw === this.raw && !this.state.problem) return;
      const data = raw === null ? emptyPurchases(this.source) : parsePurchases(raw, this.source);
      this.raw = raw; this.state = { data, problem: null, revision: this.state.revision + 1 };
    } catch (error) { this.state = { ...this.state, problem: error instanceof ResearchFailure ? error.code : "storage", revision: this.state.revision + 1 }; }
    this.emit();
  };
  commit(update: (current: PurchaseData) => PurchaseData, revision: number) {
    if (this.state.problem || !this.storage) throw new ResearchFailure(this.state.problem ?? "storage");
    if (revision !== this.state.revision) throw new ResearchFailure("changed");
    let latest: string | null;
    try { latest = this.storage.getItem(this.key); } catch { throw new ResearchFailure("storage"); }
    if (latest !== this.raw) { this.reload(); throw new ResearchFailure("conflict"); }
    const data = parsePurchases(JSON.stringify(update(this.state.data)), this.source), raw = JSON.stringify(data);
    try { this.storage.setItem(this.key, raw); } catch { throw new ResearchFailure("storage"); }
    this.raw = raw; this.state = { data, problem: null, revision: this.state.revision + 1 }; this.emit();
  }
}
let instance: PurchaseStore | undefined;
export function usePurchases() {
  if (!instance) {
    // Keep the original storage key to discover version 1 cases. The payload
    // version prevents older tabs from silently dropping advanced loan terms.
    const source: ResearchSource = import.meta.env.VITE_DATA_SOURCE === "snapshot" ? "snapshot" : import.meta.env.VITE_DATA_SOURCE === "mock" ? "mock" : "http";
    instance = new PurchaseStore({ getItem: (key) => window.localStorage.getItem(key), setItem: (key, value) => window.localStorage.setItem(key, value) }, `geoprophet.purchases.v1:${source}:${import.meta.env.BASE_URL}:${import.meta.env.VITE_API_BASE_URL ?? ""}`, source);
  }
  const store = instance, snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => {
    store.reload();
    const refresh = (event: StorageEvent) => { if (event.key === store.key || event.key === null) store.reload(); };
    window.addEventListener("storage", refresh); return () => window.removeEventListener("storage", refresh);
  }, [store]);
  return { ...snapshot, store };
}
