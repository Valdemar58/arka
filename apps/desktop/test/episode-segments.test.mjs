import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EpisodeSegments, audioSegment } from "../src/episode-segments.mjs";
import { compareAudio, chapterSegments } from "../src/episode-audio.mjs";

test("chapter timestamps follow the MP4 origin and exclude the prologue, post-credits and preview", () => {
  const chapter = (title, start_time, end_time) => ({ tags: { title }, start_time, end_time });
  const result = chapterSegments({ format: { start_time: 2 }, chapters: [
    chapter("Intro", 2), chapter("OP2", 32, 140), chapter("Part A", 122),
    chapter("エンディング", 1302), chapter("Post-credits", 1392), chapter("Preview", 1432),
  ] }, 1440);
  assert.deepEqual(result.op, { ...opening, start:30, end:120 });
  assert.deepEqual(result.ed, { ...opening, start:1300, end:1390 });
  assert.deepEqual(chapterSegments({}, 1440), {});
  assert.deepEqual(chapterSegments({chapters:[chapter("OP", -1, 90),chapter("ED", 100, 95)]}, 1440), {});
  assert.deepEqual(chapterSegments({chapters:[chapter("ED", 1350)]}, 1440), { ed:{...opening,start:1350,end:1440} });
});

const episode = ep => ({ ep, title: 11, version: "sha256:" + String(ep).padStart(64, "0"), duration: 1440, state: "ready" });
const opening = { start: 10, end: 100, source: "chapter", confidence: "high" };
const music = { start1: 10, end1: 100, start2: 10, end2: 100, score: 2 };

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "arka-marks-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const files = [episode(1), episode(2), episode(3)];
  const calls = [];
  const audio = {
    inspectChapters: async f => f.ep === 2 ? { op: opening } : {},
    fingerprint: async (f, kind) => { calls.push([f.ep, kind]); return kind; },
    compareAudio: async (a, b) => a === b && a === "op" ? [music] : [],
  };
  return { library: { directory, files }, audio, calls };
}

test("new neighbours fill missing marks, reuse cached fingerprints and preserve chapter priority", async t => {
  const { library, audio, calls } = await fixture(t);
  const [a,b,c] = library.files;
  const store = new EpisodeSegments(library, audio);
  await store.schedule(a);
  assert.deepEqual(store.get(a), []);
  await store.schedule(b);
  assert.equal(store.get(a)[0].confidence, "medium");
  assert.equal(store.get(b)[0].source, "chapter");
  await store.schedule(c);
  assert.equal(store.get(a)[0].confidence, "high");
  assert.equal(store.get(c)[0].confidence, "high");
  assert.equal(calls.length, 6);
  const reopened = new EpisodeSegments(library, audio);
  await reopened.schedule(a);
  await reopened.schedule(b);
  assert.deepEqual(reopened.get(a), store.get(a));
  assert.equal(calls.length, 6);
  assert.deepEqual(reopened.get({ ...a, path: "another-release" }), store.get(a));
  assert.deepEqual(reopened.get(episode(4)), []);
});

test("one chapter leaves the other side available for detection, manual edits survive restart and reset", async t => {
  const { library, audio } = await fixture(t);
  audio.compareAudio = async a => a === "ed" ? [music] : [];
  const [a,b,c] = library.files;
  const store = new EpisodeSegments(library, audio);
  await store.schedule(b);
  await store.edit(b, { kind:"op", value:{start:3,end:82} });
  await store.schedule(a);
  assert.deepEqual(store.get(b).map(m => [m.source,m.start]), [["manual",3],["audio",1210]]);
  await store.edit(b, { kind:"ed", value:null });
  await store.schedule(c);
  const reopened = new EpisodeSegments(library, audio);
  await reopened.schedule(b);
  assert.deepEqual(reopened.get(b), [{kind:"op",start:3,end:82,source:"manual",confidence:"high"}]);
  await assert.rejects(reopened.edit(b, { kind:"ed",value:{start:70,end:100} }));
  await reopened.edit(b, { kind:"op",value:"reset" });
  await reopened.queue;
  assert.equal(reopened.get(b)[0].source, "chapter");
});

test("recaps, conflicting boundaries and season changes never trigger automatic skips", async t => {
  const { library, audio } = await fixture(t);
  const [a,b,c] = library.files;
  b.title = 12;
  audio.compareAudio = async () => [{...music,end1:29,end2:29}];
  const store = new EpisodeSegments(library, audio);
  for (const f of [a,b,c]) await store.schedule(f);
  assert.deepEqual(store.get(a), []);
  assert.equal(audioSegment([{ start:1,end:91,score:1 },{start:9,end:99,score:2}]).confidence,"medium");
  assert.equal(audioSegment([{ start:1,end:61,score:1 },{start:1,end:61,score:2}]).confidence,"medium");
});

test("a failed audio window can be retried without losing marks or touching prepared files", async t => {
  const {library,audio} = await fixture(t);
  const [a,b] = library.files;
  const store = new EpisodeSegments(library, audio);
  const fingerprint = audio.fingerprint;
  audio.fingerprint = async (file, kind) => {
    if (kind === "op" && file === a) throw Error("missing stream");
    return fingerprint(file, kind);
  };
  await store.schedule(a);
  await store.schedule(b);
  assert.equal(store.get(b)[0].source, "chapter");
  assert.deepEqual(store.get(a), []);
  audio.fingerprint = fingerprint;
  await store.schedule(a);
  assert.equal(store.get(a)[0].source, "audio");
  assert.equal(a.state, "ready");
});

test("stop aborts the decoder, keeps the chapters, and ignores queued files", async t => {
  const {library,audio} = await fixture(t);
  const [a,b] = library.files;
  const store = new EpisodeSegments(library,audio);
  const {promise,resolve} = Promise.withResolvers();
  let calls = 0;
  audio.fingerprint = async (_file,_kind,signal) => {
    calls++;
    resolve();
    return new Promise((_,reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  };
  store.schedule(b);
  store.schedule(a);
  await promise;
  await store.stop();
  assert.equal(calls,1);
  assert.equal(store.get(b)[0].source,"chapter");
  assert.equal(b.state,"ready");
});

test("WASM engine loads offline and rejects unrelated audio", async () => {
  const silence = Buffer.alloc(8000).toString("base64");
  assert.deepEqual(await compareAudio(silence, silence), []);
  const noise = seed => {
    const data = new Uint32Array(1500);
    for (let i=0; i<data.length; i++) data[i] = seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return Buffer.from(data.buffer).toString("base64");
  };
  assert.deepEqual(await compareAudio(noise(1), noise(2)), []);
  assert.ok((await compareAudio(noise(3), noise(3)))[0].end1 > 100);
});
