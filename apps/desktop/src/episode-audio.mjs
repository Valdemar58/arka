import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { setImmediate } from "node:timers/promises";
import { promisify } from "node:util";
import * as bindings from "rusty-chromaprint-wasm/dist/rusty_chromaprint_wasm_bg.js";

const require = createRequire(import.meta.url);
const execute = promisify(execFile);
const binary = path => path.replace("app.asar", "app.asar.unpacked");
const rate = 11025;
let engine;

// The package entry point uses an ESM Wasm import, unavailable in some Electron builds.
async function initialize() {
  const bytes = await readFile(require.resolve("rusty-chromaprint-wasm/dist/rusty_chromaprint_wasm_bg.wasm"));
  const { instance } = await WebAssembly.instantiate(bytes, { "./rusty_chromaprint_wasm_bg.js": bindings });
  bindings.__wbg_set_wasm(instance.exports);
  instance.exports.__wbindgen_start();
}

export async function inspectChapters(file, signal) {
  const { stdout } = await execute(binary(require("ffprobe-static").path), [
    "-v", "error", "-show_entries", "format=start_time,duration:chapter=start_time,end_time:chapter_tags=title",
    "-of", "json", file.path,
  ], { windowsHide: true, signal, timeout: 30000 });
  return chapterSegments(JSON.parse(stdout), file.duration);
}

export function chapterSegments({ chapters = [], format = {} }, duration) {
  const origin = Number(format.start_time) || 0;
  const result = {};
  for (const [i, chapter] of chapters.entries()) {
    const name = chapter.tags?.title?.trim() || "";
    const kind = /^(op\d*|oped|opening(?: \d+)?|опенинг|オープニング)$/i.test(name) ? "op"
      : /^(ed\d*|ending(?: \d+)?|credits|эндинг|エンディング)$/i.test(name) ? "ed" : null;
    if (!kind || result[kind]) continue;
    const start = Number(chapter.start_time) - origin;
    const next = chapters[i + 1] ? Number(chapters[i + 1].start_time) - origin : duration;
    const end = Math.min(next, chapter.end_time == null ? next : Number(chapter.end_time) - origin);
    if (start >= 0 && end <= duration && end - start >= 20 && end - start <= 200) {
      result[kind] = { start, end, source: "chapter", confidence: "high" };
    }
  }
  return result;
}

export async function fingerprint(file, kind, signal) {
  await (engine ??= initialize());
  const from = kind === "op" ? 0 : Math.max(0, file.duration - 240);
  const { stdout } = await execute(binary(require("ffmpeg-static")), [
    "-nostdin", "-v", "error", "-ss", String(from), "-i", file.output, "-t", kind === "op" ? "360" : "240",
    "-map", "0:a:0", "-vn", "-ac", "1", "-ar", String(rate), "-f", "s16le", "pipe:1",
  ], { encoding: "buffer", maxBuffer: 9 * 1024 * 1024, timeout: 90000, signal, windowsHide: true });
  const fp = new bindings.Fingerprinter();
  try {
    fp.start(rate, 1);
    const samples = new Int16Array(stdout.buffer, stdout.byteOffset, stdout.length / 2);
    // Yield between chunks so that media reads and IPC keep working during analysis.
    for (let i = 0; i < samples.length; i += rate * 4) {
      signal.throwIfAborted();
      fp.consume(samples.subarray(i, i + rate * 4));
      await setImmediate();
    }
    fp.finish();
    return Buffer.from(fp.getFingerprint().buffer).toString("base64");
  } finally {
    fp.free();
  }
}

export async function compareAudio(left, right) {
  await (engine ??= initialize());
  const unpack = text => {
    const b = Buffer.from(text, "base64");
    return new Uint32Array(b.buffer, b.byteOffset, b.length / 4);
  };
  const a = unpack(left), b = unpack(right);
  const step = 4096 / 3 / rate;
  const diverse = (data, start, end) => new Set(data.subarray(Math.floor(start / step), Math.ceil(end / step))).size >= 32;
  if (!diverse(a, 0, Infinity) || !diverse(b, 0, Infinity)) return [];
  const result = bindings.matchFingerprints(a, b);
  try {
    return result.segments.map(segment => {
      const { start1, end1, start2, end2, score } = segment;
      segment.free();
      return { start1, end1, start2, end2, score };
    }).filter(s => diverse(a, s.start1, s.end1) && diverse(b, s.start2, s.end2));
  } finally {
    result.free();
  }
}
