import { assessServer } from "./compatibility.mjs";

// Keep anonymous availability probes separate from admission and its UI side effects.
export class ServerAvailability {
  constructor(fetcher) {
    this.fetcher = fetcher;
    this.entries = new Map();
    this.pending = null;
  }

  snapshot() {
    return Object.fromEntries([...this.entries].map(([origin, entry]) => [origin, entry.status]));
  }

  recordSuccess(origin, onChange) {
    const previous = this.entries.get(origin);
    this.entries.set(origin, { status: "online", misses: 0 });
    if (previous?.status !== "online") onChange(this.snapshot());
  }

  refresh(origins, onChange) {
    if (this.pending) return this.pending;
    const queue = [...new Set(origins)];
    for (const origin of this.entries.keys()) {
      if (!origins.includes(origin)) this.entries.delete(origin);
    }

    this.pending = Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length) {
        const origin = queue.shift();
        const previous = this.entries.get(origin);
        const result = await this.probe(origin);
        if (this.entries.get(origin) !== previous) continue;
        const misses = result === "offline" ? (previous?.misses ?? 0) + 1 : 0;
        const status = misses === 1 ? previous?.status ?? "unknown" : result;
        this.entries.set(origin, { status, misses });
        if (previous?.status !== status) onChange(this.snapshot());
      }
    })).finally(() => { this.pending = null; });
    return this.pending;
  }

  async probe(origin) {
    let response, body;
    try {
      response = await this.fetcher(origin + "/api/desktop/info", {
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) return response.status === 404 || response.status === 426 ? "incompatible" : "offline";
      body = await response.text();
    } catch {
      return "offline";
    }
    try {
      if (body.length > 65536) return "incompatible";
      assessServer(JSON.parse(body));
      return "online";
    } catch {
      return "incompatible";
    }
  }
}
