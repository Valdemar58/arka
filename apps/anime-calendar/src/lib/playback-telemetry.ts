/** Bounded troubleshooting data; never retain arbitrary browser objects, SDP or addresses. */
export function playbackTelemetry(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (input.client !== "safari" && input.client !== "other") return null;
  const clean = (raw: unknown, numeric: Record<string, number>, flags: string[], enums: Record<string, string[]> = {}) => {
    const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const out: Record<string, number | boolean | string> = {};
    for (const [key, max] of Object.entries(numeric)) { const v = source[key]; if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max) out[key] = v; }
    for (const key of flags) if (typeof source[key] === "boolean") out[key] = source[key] as boolean;
    for (const [key, choices] of Object.entries(enums)) if (typeof source[key] === "string" && choices.includes(source[key])) out[key] = source[key];
    return out;
  };
  return {
    client: input.client,
    ...(Array.isArray(input.ranges) ? { ranges: input.ranges.slice(-8).map(row => clean(row, {
      id: 1e12, offset: 1e15, length: 1048576, queued: 1e13, pull: 1e13, stream: 1e12, parseEnd: 1e13, fragments: 10000, send: 1e13, wire: 0xffffffff,
      attempts: 10000, hostAck: 1e13, hostReadMs: 120000, hostSendMs: 120000, first: 1e13, last: 1e13,
      received: 1048576, complete: 1e13, delivered: 1e13, cancelled: 1e13, failed: 1e13,
    }, [])).filter(row => typeof row.id === "number" && typeof row.queued === "number") } : {}),
    element: clean(input.element, { currentTime: 86400, bufferedAhead: 86400, readyState: 4, networkState: 3, playbackRate: 4, volume: 1, errorCode: 4, decodedFrames: 1e12 }, ["paused", "ended", "seeking", "muted", "autoplayBlocked"]),
    transport: clean(input.transport, { sampledAt: 1e13, nativeOpen: 1e13, nativeMeta: 1e13, nativeStop: 1e13, nativeStream: 1e12, packets: 1e12, directBytes: 1e15, relayBytes: 1e15, rangeRequests: 1e12, rangeCompleted: 1e12, rangeCancelled: 1e12, queuedRanges: 10000, activeOffset: 1e15, activeLength: 1048576 }, [], { loader: ["native", "managed", "mse"], mode: ["connecting", "direct", "relay", "recovering", "closed"], ice: ["new", "checking", "connected", "completed", "disconnected", "failed", "closed"], channel: ["connecting", "open", "closing", "closed"] }),
  };
}
