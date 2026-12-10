/** Safari may report HAVE_FUTURE_DATA while seeking with less than a frame buffered. */
export function mediaReady({ readyState, seeking, ahead, position, duration }: { readyState: number; seeking: boolean; ahead?: number; position: number; duration: number }) {
  if (seeking || readyState < 3) return false;
  if (ahead === undefined) return true;
  return ahead >= 0.1 || (Number.isFinite(duration) && position + ahead >= duration - 0.05);
}

// Only the in-page desktop loader can fill a paused element to a chosen target.
export const ROOM_REFILL_SECONDS = 8;
export function roomBufferLow(media: Parameters<typeof mediaReady>[0] & { ahead: number }, previous: boolean | null, mode: "in-page" | "native-desktop" | "server") {
  if (!mediaReady(media)) return true;
  let target = 0.1;
  if (mode === "in-page" && previous !== false) target = previous === null ? 3 : ROOM_REFILL_SECONDS;
  if (mode === "server" && previous) target = 5;
  const endTolerance = mode === "server" ? 1 : 0.05;
  const atEnd = media.duration > 0 && media.position + media.ahead >= media.duration - endTolerance;
  return media.ahead < target && !atEnd;
}
