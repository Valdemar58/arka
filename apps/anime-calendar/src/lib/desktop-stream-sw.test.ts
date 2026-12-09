import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

const worker = readFileSync(new URL("../../public/desktop-stream-sw.js", import.meta.url), "utf8");
const origin = "https://watch.test";
const lease = "a".repeat(32);

it.each([undefined, false, "true", true])("a worker without a viewer tab requires explicit relay permission (%s)", async relayEnabled => {
  const fetch = vi.fn(async (url: string) => url.includes("?offset=")
    ? new Response(new Uint8Array([1, 2]))
    : Response.json({ bytes: 2, relayEnabled }));
  const self = { location: { origin }, clients: { get: async () => undefined }, addEventListener: vi.fn() };
  runInNewContext(worker, { self, URL, fetch, Response, ReadableStream, AbortController });
  const handler = self.addEventListener.mock.calls.find(([name]) => name === "fetch")![1];
  const respondWith = vi.fn();
  handler({ clientId: "gone", request: new Request(origin + "/desktop-media/" + lease + "/file.mp4"), respondWith });
  const response: Response = await respondWith.mock.calls[0][0];
  expect(response.status).toBe(relayEnabled === true ? 200 : 503);
  expect((await response.arrayBuffer()).byteLength).toBe(relayEnabled === true ? 2 : 0);
  expect(fetch).toHaveBeenCalledTimes(relayEnabled === true ? 2 : 1);
  expect(fetch.mock.calls[0][0]).toBe("/api/desktop/media/" + lease);
});
