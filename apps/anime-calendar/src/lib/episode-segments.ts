import type { Segment } from "./fingerprint";

export type EpisodeMark = Segment & {
  source: "manual" | "chapter" | "audio";
  confidence: "high" | "medium";
};

export type ChangeMark = { kind: Segment["kind"]; value: { start: number; end: number } | null | "reset" };

// The wire input comes from another user's device. Rebuild the public fields only.
export function readMarks(data: unknown, duration: number): EpisodeMark[] {
  if (!Number.isFinite(duration) || duration <= 0 || !Array.isArray(data) || data.length > 2) return [];
  const marks: EpisodeMark[] = [];
  for (const mark of data) {
    if (!mark || !["op", "ed"].includes(mark.kind) || !["manual", "chapter", "audio"].includes(mark.source) ||
        !["high", "medium"].includes(mark.confidence) ||
        !Number.isFinite(mark.start) || !Number.isFinite(mark.end) || mark.start < 0 ||
        mark.end > duration || mark.end - mark.start < 3 || mark.end - mark.start > 240 ||
        marks.some(m => m.kind === mark.kind || m.end > mark.start)) return [];
    const { kind, start, end, source, confidence } = mark;
    marks.push({ kind, start, end, source, confidence });
  }
  return marks;
}

export function parseMarkTime(raw: string) {
  const match = /^(\d{1,4}):([0-5]\d(?:[.,]\d{1,3})?)$/.exec(raw.trim());
  return match ? Number(match[1]) * 60 + Number(match[2].replace(",", ".")) : NaN;
}

export function markTime(sec: number) {
  const ms = Math.round(sec * 1000);
  const seconds = ((ms % 60000) / 1000).toFixed(3).padStart(6, "0").replace(/\.?0{1,3}$/, "");
  return String(Math.floor(ms / 60000)).padStart(2, "0") + ":" + seconds;
}
