import { emptyResearch, parseResearch, ResearchFailure, type ResearchData, type ResearchSource } from "./research";

export interface ResearchStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export interface ResearchSnapshot { data: ResearchData; problem: "storage" | "invalid" | "source" | "limit" | null; revision: number }

/** Validate before writing and publish only after the browser confirms setItem succeeded. */
export class ResearchStore {
  private listeners = new Set<() => void>();
  private raw: string | null = null;
  private state: ResearchSnapshot;
  constructor(private storage: ResearchStorage | undefined, public key: string, private source: ResearchSource) {
    this.state = { data: emptyResearch(source), problem: null, revision: 0 };
    this.reload();
  }
  getSnapshot = (): ResearchSnapshot => this.state;
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  private emit() { this.listeners.forEach((listener) => listener()); }
  reload = (): void => {
    try {
      if (!this.storage) throw new ResearchFailure("storage");
      const raw = this.storage.getItem(this.key);
      if (raw === this.raw && !this.state.problem) return;
      const data = raw === null ? emptyResearch(this.source) : parseResearch(raw, this.source);
      this.raw = raw;
      this.state = { data, problem: null, revision: this.state.revision + 1 };
    } catch (error) {
      // Keep the previous readable data and never silently overwrite an unreadable backup.
      this.state = { ...this.state, problem: error instanceof ResearchFailure && ["invalid", "source", "limit"].includes(error.code) ? error.code as "invalid" | "source" | "limit" : "storage", revision: this.state.revision + 1 };
    }
    this.emit();
  };
  commit(update: (data: ResearchData) => ResearchData, expectedRevision?: number): void {
    if (this.state.problem || !this.storage) throw new ResearchFailure(this.state.problem ?? "storage");
    if (expectedRevision !== undefined && expectedRevision !== this.state.revision) throw new ResearchFailure("changed");
    let latest: string | null;
    try { latest = this.storage.getItem(this.key); } catch { throw new ResearchFailure("storage"); }
    if (latest !== this.raw) { this.reload(); throw new ResearchFailure("conflict"); }
    const next = update(this.state.data);
    if (next === this.state.data) return;
    const raw = JSON.stringify(next);
    const data = parseResearch(raw, this.source);
    try { this.storage.setItem(this.key, raw); } catch { throw new ResearchFailure("storage"); }
    this.raw = raw;
    this.state = { data, problem: null, revision: this.state.revision + 1 };
    this.emit();
  }
}
