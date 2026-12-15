import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { atomicWrite } from "./atomic-file.mjs";
import { inspectChapters, fingerprint, compareAudio } from "./episode-audio.mjs";

const algorithm = 1;
const kinds = ["op", "ed"];
const times = (record, kind) => Object.hasOwn(record.manual, kind)
  ? record.manual[kind] : record.chapters?.[kind] ?? record.audio[kind];

function publicSegments(record) {
  const marks = kinds.flatMap(kind => {
    const value = times(record, kind);
    return value ? [{ kind, ...value }] : [];
  });
  if (marks.length === 2 && marks[0].end > marks[1].start) {
    const priority = { manual: 3, chapter: 2, audio: 1 };
    const [a, b] = marks.map(m => priority[m.source]);
    return a === b ? [] : [marks[a > b ? 0 : 1]];
  }
  return marks;
}

// A single music match may be a recap. Require independent episodes and stable
// boundaries near the usual 90 s before allowing hands-free skips.
export function audioSegment(evidence) {
  const candidates = Object.values(evidence).filter(Boolean);
  if (!candidates.length) return null;
  const clusters = candidates.map(a => candidates.filter(b =>
    Math.abs(a.start - b.start) <= 1.5 && Math.abs(a.end - b.end) <= 1.5));
  const best = clusters.sort((a,b) => b.length - a.length)[0];
  const start = Math.max(...best.map(s => s.start));
  const end = Math.min(...best.map(s => s.end));
  const certain = best.length >= 2 && best.length === candidates.length &&
    end - start >= 86 && end - start <= 94 && best.every(s => s.score <= 4);
  return { start, end, source: "audio", confidence: certain ? "high" : "medium" };
}

function candidate(runs, kind, file, neighbour, chapter) {
  const offset = kind === "op" ? 0 : file.duration - 240;
  const otherOffset = kind === "op" ? 0 : neighbour.duration - 240;
  const matches = runs.filter(r => {
    const length = r.end1 - r.start1;
    if (r.score > 7 || length < 45 || length > 150) return false;
    if (chapter && (Math.abs(chapter.start - otherOffset - r.start2) > 4 ||
      Math.abs(chapter.end - otherOffset - r.end2) > 4)) return false;
    return true;
  });
  if (matches.length !== 1) return null;
  const r = matches[0];
  const start = Math.round((offset + r.start1) * 10) / 10;
  const end = Math.round((offset + r.end1) * 10) / 10;
  if (start < 0 || end > file.duration) return null;
  return { start, end, score: r.score };
}

export class EpisodeSegments {
  constructor(library, audio = { inspectChapters, fingerprint, compareAudio }) {
    this.library = library;
    this.audio = audio;
    this.folder = join(library.directory, "segments");
    this.cache = new Map();
    this.controller = new AbortController();
    this.metadata = Promise.resolve();
    this.queue = Promise.resolve();
    this.writes = Promise.resolve();
  }

  filename(file) {
    if (!/^sha256:[0-9a-f]{64}$/.test(file.version)) throw Error("Нет хэша серии");
    return join(this.folder, file.version.slice(7) + ".json");
  }

  async load(file) {
    if (this.cache.has(file.version)) return this.cache.get(file.version);
    const path = this.filename(file);
    const raw = await readFile(path, "utf8").catch(e => {
      if (e.code !== "ENOENT") throw e;
      return null;
    });
    const saved = raw && JSON.parse(raw);
    const record = saved?.algorithm === algorithm ? saved : {
      algorithm, manual: saved?.manual || {}, audio: {}, fingerprints: {}, evidence: { op: {}, ed: {} },
    };
    this.cache.set(file.version, record);
    return record;
  }

  save(file, record) {
    const path = this.filename(file);
    this.writes = this.writes.catch(() => {}).then(async () => {
      await mkdir(this.folder, { recursive: true });
      await atomicWrite(path, JSON.stringify(record));
    });
    return this.writes;
  }

  get(file) {
    const record = this.cache.get(file.version);
    return record ? publicSegments(record) : [];
  }

  async edit(file, { kind, value }) {
    const record = this.cache.get(file.version);
    if (!record || !kinds.includes(kind)) throw Error("Разметка ещё недоступна");
    const previous = record.manual;
    const manual = { ...previous };
    if (value === "reset") delete manual[kind];
    else if (value === null) manual[kind] = null;
    else {
      const { start, end } = value;
      const other = times(record, kind === "op" ? "ed" : "op");
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 ||
        end > file.duration || end - start < 3 || end - start > 240 ||
        (other && (kind === "op" ? end > other.start : start < other.end))) {
        throw Error("Проверьте границы и порядок заставок");
      }
      manual[kind] = { start, end, source: "manual", confidence: "high" };
    }
    record.manual = manual;
    try { await this.save(file, record); }
    catch (error) {
      if (record.manual === manual) record.manual = previous;
      throw error;
    }
    if (value === "reset") this.schedule(file);
    return publicSegments(record);
  }

  schedule(file) {
    const signal = this.controller.signal;
    const ready = () => !signal.aborted && file.state === "ready" && this.library.files.includes(file);
    const report = error => {
      if (!signal.aborted) console.warn("[segments]", file.ep, error.code || error.name);
    };
    // Let chapters and saved edits become visible independently of the slower audio queue.
    const metadata = this.metadata = this.metadata.then(async () => {
      if (!ready()) return;
      const record = await this.load(file);
      if (!record.chapters) {
        record.chapters = await this.audio.inspectChapters(file, signal);
        await this.save(file, record);
      }
      return record;
    }).catch(report);
    this.queue = this.queue.then(async () => {
      const record = await metadata;
      if (!record || !ready() || file.duration < 300) return;
      const neighbours = this.library.files.filter(n => n.title === file.title && n.ep !== file.ep &&
        Math.abs(n.ep - file.ep) <= 2 && n.version !== file.version && n.state === "ready" &&
        n.duration >= 300 && this.cache.get(n.version)?.chapters);
      for (const kind of kinds) {
        if (!ready()) return;
        try { await this.ensureAudio(file, record, kind); }
        catch (error) { report(error); continue; }
        for (const neighbour of neighbours) {
          const other = this.cache.get(neighbour.version);
          if (!ready()) return;
          try {
            await this.match(file, record, neighbour, other, kind);
            await this.match(neighbour, other, file, record, kind);
          } catch (error) { report(error); }
        }
      }
    }).catch(report);
    return this.queue;
  }

  async ensureAudio(file, record, kind, reference = false) {
    if (record.fingerprints[kind] || (!reference && this.fixed(record, kind))) return;
    const signal = this.controller.signal;
    signal.throwIfAborted();
    record.fingerprints[kind] = await this.audio.fingerprint(file, kind, signal);
    await this.save(file, record);
  }

  fixed(record, kind) {
    return Object.hasOwn(record.manual, kind) || record.chapters[kind];
  }

  async match(file, record, neighbour, other, kind) {
    const evidence = record.evidence[kind];
    if (this.fixed(record, kind) || Object.hasOwn(evidence, neighbour.version)) return;
    await this.ensureAudio(file, record, kind);
    await this.ensureAudio(neighbour, other, kind, true);
    const runs = await this.audio.compareAudio(record.fingerprints[kind], other.fingerprints[kind]);
    const match = candidate(runs, kind, file, neighbour, other.chapters[kind]);
    evidence[neighbour.version] = match && { ...match, ep: neighbour.ep };
    // Two encodes of one neighbour count as one vote.
    const distinct = Object.fromEntries(Object.values(evidence).filter(Boolean).map(s => [s.ep, s]));
    record.audio[kind] = audioSegment(distinct);
    await this.save(file, record);
  }

  stop() {
    this.controller.abort();
    return Promise.allSettled([this.queue, this.writes]);
  }
}
