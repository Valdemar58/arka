import { expect, it } from "vitest";
import { playbackTelemetry } from "./playback-telemetry";
it("reports the media loader without accepting arbitrary browser data", () => {
  const report = (loader: string) => playbackTelemetry({ client: "safari", transport: { loader } })?.transport;
  expect(report("managed")).toEqual({ loader: "managed" });
  expect(report("private-address")).toEqual({});
});
it("keeps bounded range evidence without accepting invalid offsets or queue lengths", () => {
  expect(playbackTelemetry({ client: "safari", transport: { rangeRequests: 7, rangeCompleted: 3, rangeCancelled: 2, queuedRanges: 2, activeOffset: 937268, activeLength: 1048576 } })?.transport).toMatchObject({ rangeRequests: 7, rangeCompleted: 3, rangeCancelled: 2, queuedRanges: 2, activeOffset: 937268, activeLength: 1048576 });
  expect(playbackTelemetry({ client: "safari", transport: { queuedRanges: 10001, activeOffset: -1, activeLength: Infinity } })?.transport).toEqual({});
});
it("keeps bounded decoder and transport evidence while discarding sensitive and invalid fields", () => {
  const result = playbackTelemetry({ client: "safari", token: "secret", element: { paused: true, readyState: 2, currentTime: 12, muted: false, volume: 99, decodedFrames: Infinity, src: "secret-url" }, transport: { mode: "direct", ice: "connected", channel: "open", packets: 100, directBytes: -1, sdp: "secret-sdp", address: "private-ip" } });
  expect(result).toEqual({ client: "safari", element: { currentTime: 12, readyState: 2, paused: true, muted: false }, transport: { packets: 100, mode: "direct", ice: "connected", channel: "open" } });
  expect(JSON.stringify(result)).not.toContain("secret");
  expect(playbackTelemetry({ client: "arbitrary-key" })).toBeNull();
  expect(playbackTelemetry(null)).toBeNull();
});

it("bounds and allowlists correlated playback traces", () => {
  const ranges = Array.from({ length: 10 }, (_, id) => ({ id, queued: 500, hostReadMs: -2, received: 1024, address: "private" }));
  const result = playbackTelemetry({ client: "safari", ranges });
  expect(result?.ranges).toHaveLength(8);
  expect(result?.ranges?.[0]).toEqual({ id: 2, queued: 500, received: 1024 });
});
