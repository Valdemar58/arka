import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("./sync",()=>({schedulePush:vi.fn()}));
process.env.DATABASE_DRIVER=process.env.POSTGRES_TEST==="1"?"postgres":"sqlite";
process.env.DATA_DIR=mkdtempSync(path.join(tmpdir(),"home-"));
const {db,now}=await import("./db");
const {saveMedia,upsertEntry}=await import("./lists");
const {markEpisode,ensureCycle,applyCoverage}=await import("./watch-history");
const {recordCoverage}=await import("./watch-coverage");
const {homeData}=await import("./home");
const {beginPairing,approveDevice,revokeDevice}=await import("./desktop");
const {enqueue,reportDownloads}=await import("./desktop-commands");
const media=(id=10,status="FINISHED",nextAiringEpisode:null|{episode:number;airingAt:number}=null)=>({id,idMal:null,title:{romaji:`Title ${id}`},episodes:12,duration:24,status,nextAiringEpisode,coverImage:{large:null,color:null}} as unknown as import("@/lib/types").MediaLite);
beforeEach(()=>{
  vi.restoreAllMocks();
  db.exec("DELETE FROM shared_lists; DELETE FROM desktop_devices; DELETE FROM users; DELETE FROM media;");
  db.exec("INSERT INTO users(id,jellyfin_id,name,created_at) VALUES(1,'one','One',0),(2,'two','Two',0)");
  saveMedia([media()]);
});
it("does not offer unreleased episodes and keeps gaps in the current cycle",()=>{
  markEpisode(1,10,1);markEpisode(1,10,3);
  expect(homeData(1).continuing[0].ep).toBe(2);
  saveMedia([media(10,"RELEASING",{episode:2,airingAt:now()+3600})]);
  expect(homeData(1).continuing[0].available).toBe(false);
  expect(homeData(2).continuing).toEqual([]);
});
it("shows only owned, non-revoked device queues",()=>{
  const one=beginPairing("Home","win32"),two=beginPairing("Other","linux");
  approveDevice(one.id,1);approveDevice(two.id,2);enqueue(1,one.id,"pause",{});
  expect(homeData(1).devices.map(d=>[d.id,d.queued,d.online])).toEqual([[one.id,1,false]]);
  revokeDevice(one.id,1);expect(homeData(1).devices).toEqual([]);
});
it("summarizes only the first three active jobs on each device", () => {
  const device = beginPairing("Home", "win32");
  approveDevice(device.id, 1);
  const files = [
    { selected: true, bytes: 100, downloaded: 50, prepareState: "ready" },
    { selected: true, bytes: 100, downloaded: 50, prepareProgress: 0.5 },
    { selected: false, bytes: 200, downloaded: 0, prepareProgress: 0 },
  ];
  reportDownloads(device.id, ["ready", "downloading", "preparing", "paused", "error", "cancelled"]
    .map((state, index) => ({ id: String(index), titleName: state, state, files })));
  expect(homeData(1).devices[0]).toMatchObject({
    jobCount: 4,
    jobs: [
      { id: "1", downloaded: 0.5, prepared: 0.75 },
      { id: "2", downloaded: 0.5, prepared: 0.75 },
      { id: "3", downloaded: 0.5, prepared: 0.75 },
    ],
  });
});
it("excludes invitations and expired plans, prioritizes live sessions",()=>{
  const group=Number(db.prepare("INSERT INTO shared_lists(name,owner_id,created_at) VALUES('Room',1,0)").run().lastInsertRowid);
  db.prepare("INSERT INTO shared_list_members(list_id,user_id,status,joined_at) VALUES(?,1,'member',0),(?,2,'invited',0)").run(group,group);
  const add=(start:number,status:string)=>Number(db.prepare("INSERT INTO group_sessions(list_id,anilist_id,ep,count,starts_at,created_by,created_at,status) VALUES(?,10,1,2,?,1,0,?)").run(group,start,status).lastInsertRowid);
  add(now()-7201,"planned");const future=add(now()+3600,"planned");
  expect(homeData(1).next?.id).toBe(future);expect(homeData(2).next).toBeNull();
  const live=add(now(),"live");expect(homeData(1).next?.id).toBe(live);
});
it("does not start a new rewatch from a completed list entry",()=>{
  upsertEntry(1,media(),{status:"completed"});expect(homeData(1).continuing).toEqual([]);
});
it("continues the recently played unfinished episode, including non-sequential viewing",()=>{
  upsertEntry(1,media(),{status:"watching",episodes:0});
  db.prepare("INSERT INTO playback_pos(user_id,anilist_id,ep,pos,dur,updated_at) VALUES(1,10,4,120,1440,?)").run(now());
  expect(homeData(1).continuing[0]).toMatchObject({ep:4,position:120,available:true});
});
it("limits continuation to three titles ordered by last playback, not later list edits or another user's playback",()=>{
  saveMedia([10,11,12,13,14].map(id=>media(id)));
  for(const id of [10,11,12,13,14])upsertEntry(1,media(id),{status:"watching"});
  const watchedAt=[200,500,400,300,100];
  for(const [i,id] of [10,11,12,13,14].entries())db.prepare("INSERT INTO playback_pos(user_id,anilist_id,ep,pos,dur,updated_at) VALUES(1,?,1,900,1000,?)").run(id,watchedAt[i]);
  upsertEntry(1,media(10),{score:8});
  db.prepare("INSERT INTO playback_pos(user_id,anilist_id,ep,pos,dur,updated_at) VALUES(2,10,1,50,1000,?)").run(now()+100);
  expect(homeData(1).continuing.map(i=>[i.media.id,i.updatedAt])).toEqual([[11,500],[12,400],[13,300]]);
});
it("does not invent a recent watch date for imported entries or a freshly adopted inactivity cycle",()=>{
  saveMedia([media(11),media(12)]);
  for(const id of [10,11,12])upsertEntry(1,media(id),{status:"watching",episodes:2});
  const c=ensureCycle(1,10);db.prepare("UPDATE watch_cycles SET started_at=?,last_activity=? WHERE id=?").run(now(),now(),c.id);
  db.prepare("INSERT INTO playback_pos(user_id,anilist_id,ep,pos,dur,updated_at) VALUES(1,12,3,50,1000,100)").run();
  expect(homeData(1).continuing.map(i=>[i.media.id,i.updatedAt])).toEqual([[12,100],[10,0],[11,0]]);
});
it("keeps paused position heartbeats from outranking actual watched coverage",()=>{
  saveMedia([media(11)]);
  const report=(title:number,at:number)=>{
    vi.spyOn(Date,"now").mockReturnValue(at*1000);
    const s={sid:`home-${title}`,userId:1,anilistId:title,ep:1,duration:1000};
    const e=recordCoverage(s,[[0,120]]);applyCoverage(1,title,1,s.sid,1000,e.changed);
  };
  report(10,2000);report(11,4000);
  db.prepare("INSERT INTO playback_pos(user_id,anilist_id,ep,pos,dur,updated_at) VALUES(1,10,1,120,1000,6000)").run();
  db.prepare("UPDATE playback_coverage SET updated_at=6000 WHERE anilist_id=10").run();
  expect(homeData(1).continuing.map(i=>[i.media.id,i.updatedAt])).toEqual([[11,4000],[10,2000]]);
});
it("keeps the current rewatch's episode separate from saved positions of the completed cycle",()=>{
  vi.spyOn(Date,"now").mockReturnValue(1000000);
  for(let ep=1;ep<=12;ep++)markEpisode(1,10,ep);
  expect(homeData(1).continuing).toEqual([]);
  db.prepare("INSERT INTO playback_pos(user_id,anilist_id,ep,pos,dur,updated_at) VALUES(1,10,8,200,1000,1001)").run();
  vi.spyOn(Date,"now").mockReturnValue(2000000);
  const s={sid:"rewatch-home",userId:1,anilistId:10,ep:1,duration:1000};const e=recordCoverage(s,[[0,100]]);applyCoverage(1,10,1,s.sid,1000,e.changed);
  expect(homeData(1).continuing).toHaveLength(1);
  expect(homeData(1).continuing[0]).toMatchObject({status:"rewatching",ep:1,position:0,updatedAt:2000});
});
it("uses the legacy watch journal when there is no local playback or watch-cycle evidence",()=>{
  upsertEntry(1,media(),{status:"watching",episodes:3});
  db.prepare("INSERT INTO watch_log(user_id,anilist_id,episodes,minutes,at) VALUES(1,10,3,72,123)").run();
  expect(homeData(1).continuing[0]).toMatchObject({ep:4,updatedAt:123});
});
