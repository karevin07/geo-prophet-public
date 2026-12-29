import { useEffect, useSyncExternalStore } from "react";
import { ResearchStore } from "./research-store";
import type { ResearchSource } from "./research";

let instance: ResearchStore | undefined;
export function researchStore(): ResearchStore {
  if (!instance) {
    const source: ResearchSource = import.meta.env.VITE_DATA_SOURCE === "snapshot" ? "snapshot" : import.meta.env.VITE_DATA_SOURCE === "mock" ? "mock" : "http";
    // Resolve the getter on every retry: permission may recover without a page reload.
    const storage = { getItem: (key: string) => window.localStorage.getItem(key), setItem: (key: string, value: string) => window.localStorage.setItem(key, value) };
    instance = new ResearchStore(storage, `geoprophet.research.v1:${source}:${import.meta.env.BASE_URL}:${import.meta.env.VITE_API_BASE_URL ?? ""}`, source);
  }
  return instance;
}

export function useResearch() {
  const store = researchStore();
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => {
    store.reload();
    const refresh = (event: StorageEvent) => { if (event.key === store.key || event.key === null) store.reload(); };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [store]);
  return { ...snapshot, store };
}
