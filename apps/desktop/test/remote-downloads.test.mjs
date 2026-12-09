import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RemoteDownloads } from "../src/remote-downloads.mjs";

test("lost acknowledgement and process restart do not start a download twice", async () => {
  const dir = await mkdtemp(join(tmpdir(), "remote-downloads-"));
  let starts = 0, fail = true;
  const command = { id: "stable-command", kind: "start", payload: { job: "job", selections: [{ index: 0, episode: 1 }] } };
  const job = { id: "job", state: "selecting" };
  const downloads = { jobs:[],library:{files:[],directory:dir},options:{},snapshot: () => [], get: () => job, start: async () => { starts++; job.state = "downloading"; } };
  const request = async body => {
    if (body.receipt && fail) { fail = false; throw new Error("Connection lost"); }
    return { commands: [command] };
  };
  try {
    const first = new RemoteDownloads(downloads, request, join(dir, "receipts.json"), () => dir); await first.load();
    await assert.rejects(first.tick(), /Connection lost/);
    const restarted = new RemoteDownloads(downloads, request, join(dir, "receipts.json"), () => dir); await restarted.load(); await restarted.tick();
    assert.equal(starts, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test("offline requests extend the existing release once using its saved season mapping", async () => {
  const job = {
    id: "original", state: "ready", selected: [{ index: 1, episode: 1 }],
    files: ["S01E02", "S02E01", "S02E02"].map((name, index) => ({ index, name, video: true, episode: index === 1 ? 1 : 2 })),
    mapping: [{ index: 1, episode: 1 }, { index: 2, episode: 2 }],
  };
  const calls = [];
  const worker = new RemoteDownloads({
    inspect: async () => job, get: () => job,
    extend: async (id, files) => { calls.push({ id, files }); job.selected.push(...files); },
  }, null, "unused", () => assert.fail("must keep the release folder"));
  const request = episodes => worker.execute({ id: "inspect", kind: "inspect", payload: { torrent: "fixture", title: 42, episodes } });
  await assert.rejects(request([2, 3]), /уточнить/);
  assert.equal(calls.length, 0);
  await request([1, 2]);
  await request([2]);
  assert.deepEqual(calls, [{ id: "original", files: [{ index: 2, episode: 2 }] }]);
});

test("offline episode selection refuses ambiguous file mappings instead of downloading arbitrary files", async () => {
  let starts = 0;
  const job = { id: "job", state: "selecting", files: [{ index: 0, video: true, episode: 1 }, { index: 1, video: true, episode: 1 }] };
  const d = { inspect: async () => job, get: () => job, start: async () => starts++ };
  const worker = new RemoteDownloads(d, null, "unused", () => "unused");
  await assert.rejects(worker.execute({ id: "command", kind: "inspect", payload: { episodes: [1], torrent: "fixture", title: 42 } }), /уточнить/);
  assert.equal(starts, 0);
});

for (const files of [
  [{ index: 0, name: "Show S01E01.mkv", episode: 1 }, { index: 1, name: "Show S02E02.mkv", episode: 2 }],
  [{ index: 0, name: "01.mkv", path: "Batch/Season 1/01.mkv", episode: 1 }, { index: 1, name: "02.mkv", path: "Batch/Season 2/02.mkv", episode: 2 }],
  [{ index: 0, name: "Show E01.mkv", episode: 1 }, { index: 1, name: "Show OAD 02.mkv", episode: 2 }],
  [{ index: 0, name: "[Group]_Show_S01E01.mkv", episode: 1 }, { index: 1, name: "[Group]_Show_S02E02.mkv", episode: 2 }],
  [{ index: 0, name: "Show S01E01.mkv", episode: 1 }, { index: 1, name: "Spin Off S01E02.mkv", episode: 2 }],
]) test("offline commands cannot silently mix distinct seasons, folders or extras even with unique episode numbers", async () => {
  let starts = 0;
  const job = { id: "job", state: "selecting", files: files.map(f => ({ ...f, video: true })) };
  const worker = new RemoteDownloads({ inspect: async () => job, get: () => job, start: async () => starts++ }, null, "unused", () => "unused");
  await assert.rejects(worker.execute({ id: "command", kind: "inspect", payload: { episodes: [1, 2], torrent: "fixture", title: 42 } }), /несколько групп|дополнительные материалы/);
  assert.equal(starts, 0); assert.equal(job.state, "selecting");
});
test("snapshots retain torrent-relative folders but never expose the local download root", () => {
  const downloads = { snapshot: () => [{ folder: "C:/private/media", files: [{ path: "Batch/Season 2/01.mkv", name: "01.mkv" }] }] };
  const value = new RemoteDownloads(downloads, null, "unused", () => "unused").snapshot();
  assert.equal(value[0].files[0].relativePath, "Batch/Season 2/01.mkv");
  assert(!JSON.stringify(value).includes("private")); assert.equal(value[0].files[0].path, undefined);
});

test("episode preparation cannot replace an active stream and repeated completed commands are harmless",async()=>{
  let calls=0;
  const file={id:"file",state:"error",inUse:true};
  const d={library:{files:[file]},checkRemoval:f=>{if(f.inUse)throw new Error("in use");},prepare:async()=>{calls++;file.state="ready";}};
  const worker=new RemoteDownloads(d,null,"unused",()=>"unused");
  const command={kind:"prepare-episode",payload:{library:"file"}};
  await assert.rejects(worker.execute(command),/in use/);
  file.inUse=false;await worker.execute(command);await worker.execute(command);
  assert.equal(calls,1);assert.equal(d.preparing,false);
});

test("a long-running command still reports progress without executing a second command",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"remote-progress-"));
  let finish,started,requests=0;
  const begun=new Promise(r=>started=r),gate=new Promise(r=>finish=r);
  const d={jobs:[],library:{files:[],directory:dir},options:{},snapshot:()=>[]};
  const command={id:"storage",kind:"storage-add",payload:{}};
  const worker=new RemoteDownloads(d,async()=>{requests++;return {commands:[command]};},join(dir,"receipts"),()=>dir,{addLocation:async()=>{started();await gate;return {cancelled:true};}});
  try{const active=worker.tick();await begun;await worker.tick();assert.equal(requests,2);finish();await active;}finally{finish?.();await rm(dir,{recursive:true,force:true});}
});

