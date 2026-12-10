import { expect, it } from "vitest";
import { mediaReady, roomBufferLow } from "./media-readiness";
it("does not mark the observed Safari pending seek with 0.5ms buffered as ready", () => {
  const safari = { readyState: 3, seeking: true, ahead: 0.0005, position: 28.0895, duration: 1423.097 };
  expect(mediaReady(safari)).toBe(false);
  expect(mediaReady({ ...safari, seeking: false })).toBe(false);
  expect(mediaReady({ ...safari, seeking: false, ahead: 0.2 })).toBe(true);
});
it("keeps a starved in-page reader on hold until it has a playable reserve", () => {
  const v = { readyState: 4, seeking: false, position: 123, duration: 1423, ahead: 0.2 };
  expect(roomBufferLow(v, null, "in-page")).toBe(true);
  expect(roomBufferLow(v, false, "in-page")).toBe(false);
  expect(roomBufferLow({ ...v, ahead: 4 }, true, "in-page")).toBe(true);
  expect(roomBufferLow({ ...v, ahead: 8 }, true, "in-page")).toBe(false);
  expect(roomBufferLow({ ...v, duration: 123.2 }, true, "in-page")).toBe(false);
  expect(roomBufferLow(v, true, "native-desktop")).toBe(false);
});
it("permits a small native pause buffer and the final frame without a five-second deadlock", () => {
  expect(mediaReady({ readyState: 4, seeking: false, ahead: 0.15, position: 5, duration: 24 })).toBe(true);
  expect(mediaReady({ readyState: 3, seeking: false, ahead: 0.02, position: 23.97, duration: 24 })).toBe(true);
});
