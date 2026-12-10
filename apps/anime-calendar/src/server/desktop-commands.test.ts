import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import type { RetentionJob } from "./desktop-commands";
vi.mock("server-only", () => ({}));
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "desktop-commands-"));
const { db } = await import("./db");
const h = await import("./desktop");
const q = await import("./desktop-commands");
let device: string;
beforeEach(() => {
  db.exec("DELETE FROM desktop_devices; DELETE FROM users;");
  db.exec("INSERT INTO users(id,jellyfin_id,name,created_at) VALUES(1,'one','One',0),(2,'two','Two',0)");
  const p = h.beginPairing("Home", "win32"); h.approveDevice(p.id, 1); device = p.id;
});
it("offers cleanup only for explicitly watched files and respects release protection",()=>{
  const job={id:"release",title:42,state:"ready",files:[{index:0,episode:1,libraryId:"f1",selected:true,prepareState:"ready"},{index:1,episode:2,libraryId:"f2",selected:true,prepareState:"ready"}]};
  db.prepare("INSERT INTO watch_cycles(id,user_id,anilist_id,baseline,prior_completed,last_activity,created_at,initial_status) VALUES('cycle',1,42,0,0,100,100,'watching')").run();
  db.prepare("INSERT INTO watch_episode_events(id,cycle_id,ep,source,actor_id,created_at) VALUES('watched','cycle',1,'manual',1,100)").run();
  const old=process.env.DESKTOP_WATCHED_CLEANUP;
  try{
    process.env.DESKTOP_WATCHED_CLEANUP="0";
    expect(q.desktopRetention<RetentionJob>(1,[job])[0].files[0].deleteAt).toBeUndefined();
    process.env.DESKTOP_WATCHED_CLEANUP="1";
    const active=q.desktopRetention<RetentionJob>(1,[job])[0];
    expect(active.files[0].deleteAt).toBe(100+3*86400);
    expect(active.files[1].deleteAt).toBeUndefined();
    expect(q.desktopRetention<RetentionJob>(1,[{...job,protected:true}])[0].files[0].deleteAt).toBeUndefined();
  }finally{
    if(old===undefined)delete process.env.DESKTOP_WATCHED_CLEANUP;
    else process.env.DESKTOP_WATCHED_CLEANUP=old;
  }
});
it("keeps an offline command in SQL until acknowledged by its device", () => {
  const c = q.enqueue(1, device, "inspect", { magnet: "fixture", episodes: [1, 3] });
  expect(h.ownDevices(1)[0].online).toBe(false);
  expect(q.pendingCommands(device)[0].id).toBe(c.id);
  q.finishCommand("another-device", c.id, { job: "wrong" });
  expect(q.pendingCommands(device)).toHaveLength(1);
  q.finishCommand(device, c.id, { job: "correct" });
  q.finishCommand(device, c.id, { job: "duplicate" });
  expect(q.pendingCommands(device)).toHaveLength(0);
  expect(q.deviceDownloads(1, device).commands[0].result).toEqual({ job: "correct" });
});
it("reports a device's waiting download titles while delivering one command at a time", () => {
  const first = q.enqueue(1, device, "inspect", { title: 11, titleName: "Первый", magnet: "fixture", episodes: [2] });
  const second = q.enqueue(1, device, "inspect", { title: 22, titleName: "Второй", torrent: "fixture" });
  q.enqueue(1, device, "pause", { job: "paused" });
  expect(q.pendingCommands(device)).toHaveLength(1);
  expect(q.queuedDownloadCommands(device)).toEqual(expect.arrayContaining([
    { id: first.id, kind: "inspect", payload: { title: 11, titleName: "Первый", episodes: [2], job: undefined } },
    { id: second.id, kind: "inspect", payload: { title: 22, titleName: "Второй", episodes: undefined, job: undefined } },
  ]));
  expect(q.queuedDownloadCommands(device)).toHaveLength(2);
  expect(q.queuedDownloadCommands("other-device")).toEqual([]);
});
it("prevents another account or revoked device from reading or queueing actions", () => {
  expect(() => q.enqueue(2, device, "pause", {})).toThrow();
  expect(() => q.deviceDownloads(2, device)).toThrow();
  h.revokeDevice(device, 1);
  expect(() => q.enqueue(1, device, "pause", {})).toThrow();
});
it("limits pending commands and retains last reported progress", () => {
  for (let i = 0; i < 30; i++) q.enqueue(1, device, "pause", {});
  expect(() => q.enqueue(1, device, "pause", {})).toThrow(/30/);
  q.reportDownloads(device, [{ id: "job", state: "preparing" }]);
  expect(q.deviceDownloads(1, device).jobs[0].state).toBe("preparing");
});
it("recovers badges for old saved jobs while keeping the indexer seeder count", () => {
  const releaseName="Фрирен / Sousou no Frieren [S02] WEBRip 1080p | DreamCast, AniBaza RUS";
  q.reportDownloads(device, [
    {id:"legacy",title:42,releaseName,files:[{bytes:100},{bytes:250}]},
    {id:"indexed",title:42,releaseName,files:[{bytes:100}],release:{audio:[],seeders:23,size:500}},
  ]);
  const [legacy,indexed]=q.deviceDownloads(1,device).jobs;
  expect(legacy.release).toMatchObject({audio:["RU"],voices:["Dream Cast","AniBaza"],size:350});
  expect(legacy.release?.seeders).toBeUndefined();
  expect(indexed.release).toMatchObject({audio:["RU"],voices:["Dream Cast","AniBaza"],seeders:23,size:500});
});
it("accepts storage and library from a new host while keeping old snapshots readable",()=>{
  const storage={at:1,volumes:[{id:"disk",total:1000,free:500,mediaBytes:100,titles:[]}]};
  q.reportDownloads(device,[{id:"job",title:42,state:"ready"}],{storage,library:[{id:"file",title:42,ep:1}],capabilities:["episode-delete-v1"]});
  expect(q.deviceDownloads(1,device)).toMatchObject({storage,library:[{id:"file"}],capabilities:["episode-delete-v1"]});
  q.reportDownloads(device,[]);
  expect(q.deviceDownloads(1,device)).toMatchObject({jobs:[],storage:null,library:[],capabilities:[]});
});

it("keeps local download names when the metadata provider has no entry", () => {
  q.reportDownloads(device, [{id:"job",title:42,titleName:"  Первый  "},{id:"old",title:43,titleName:"43"}], {
    library:[{title:42,titleName:"Другой"},{title:43,titleName:"Второй"},{title:44,titleName:" "}],
  });
  expect(q.deviceDownloads(1, device, undefined, true).context).toMatchObject({
    42:{name:"Первый"}, 43:{name:"Второй"}, 44:{name:"Тайтл 44"},
  });
});

it("returns only the requested title with the download labels and device controls", () => {
  const titles = [{id:42,name:"First",bytes:100},{id:43,name:"Second",bytes:50}];
  const storage = {volumes:[{id:"D",targetId:"D",titles}]};
  q.reportDownloads(device,[{id:"first",title:42},{id:"second",title:43}],{
    storage,library:[{id:"file-first",title:42,ep:1},{id:"file-second",title:43,ep:1}],capabilities:["episode-delete-v1"],
  });
  q.enqueue(1,device,"pause",{job:"first"});
  const scoped = q.deviceDownloads(1,device,42,true);
  expect(scoped.jobs.map(job=>job.id)).toEqual(["first"]);
  expect(scoped.library).toMatchObject([{id:"file-first"}]);
  expect(scoped.storage.volumes[0].titles).toEqual(titles.slice(0,1));
  expect(scoped.context).toEqual({42:{name:"Тайтл 42",cover:null,episodes:null}});
  expect(scoped.capabilities).toEqual(["episode-delete-v1"]);
  expect(scoped.commands).toMatchObject([{kind:"pause"}]);
  expect(q.deviceDownloads(1,device).jobs).toHaveLength(2);
  expect(() => q.deviceDownloads(2,device,42,true)).toThrow();
});

it("retains the actual addition date after command history is cleaned without dating old jobs today",()=>{
  const c=q.enqueue(1,device,"inspect",{});
  q.finishCommand(device,c.id,{job:"dated"});
  q.reportDownloads(device,[{id:"dated"},{id:"unknown"}]);
  const added=q.deviceDownloads(1,device).jobs[0].createdAt;
  expect(added).toBeGreaterThan(0);
  expect(q.deviceDownloads(1,device).jobs[1].createdAt).toBeUndefined();
  db.prepare("DELETE FROM desktop_commands WHERE device_id=?").run(device);
  q.reportDownloads(device,[{id:"dated",state:"ready"}]);
  expect(q.deviceDownloads(1,device).jobs[0].createdAt).toBe(added);
});
