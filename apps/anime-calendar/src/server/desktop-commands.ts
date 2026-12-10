import "server-only";
import { randomUUID } from "node:crypto";
import { db, now } from "./db";
import { ApiError } from "./route";
import { hostRooms, grantsFor } from "./desktop";
import { downloadContext, downloadLibraryContext } from "./download-context";
import { savedReleaseDetails } from "./desktop-releases";
import { DEFAULT_POLICY } from "@/lib/prep";

export type RetentionJob = {id:string;title:number;state:string;protected?:boolean;files:{index:number;episode:number|null;libraryId?:string;selected?:boolean;prepareState?:string;inUse?:boolean;deleteAt?:number}[]};
type ReportedJob = Omit<RetentionJob, "files"> & {titleName:string;releaseName?:string;storageId?:string;createdAt?:number;speed:number;files:(RetentionJob["files"][number]&{selected:boolean;bytes:number;downloaded:number;prepareProgress:number})[];release?:{audio?:string[];voices?:string[];size?:number;seeders?:number;quality?:string|null;source?:string|null}};

export function desktopRetention<T extends RetentionJob>(user:number,jobs:T[]):T[] {
  if(process.env.DESKTOP_WATCHED_CLEANUP!=="1")return jobs;
  const marks=db.prepare<[number,number],{ep:number;at:number}>(`SELECT e.ep,MAX(e.created_at) AS at
    FROM watch_episode_events e JOIN watch_cycles c ON c.id=e.cycle_id
    WHERE c.id=(SELECT id FROM watch_cycles WHERE user_id=? AND anilist_id=? ORDER BY created_at DESC LIMIT 1)
      AND e.revoked_at IS NULL GROUP BY e.ep`);
  const cached=new Map<number,Map<number,number>>();
  return jobs.map(job=>{
    if(!Array.isArray(job.files))return job;
    const eligible=!job.protected&&["paused","ready","downloaded"].includes(job.state)&&job.files.some(file=>file?.selected&&file.prepareState==="ready");
    if(!eligible)return {...job,files:job.files.filter(Boolean).map(file=>({...file,deleteAt:undefined}))};
    let watched=cached.get(job.title);
    if(!watched){watched=new Map(marks.all(user,job.title).map(mark=>[mark.ep,mark.at]));cached.set(job.title,watched);}
    return {...job,files:job.files.filter(Boolean).map(file=>{
      const at=file.episode&&watched.get(file.episode);
      return {...file,deleteAt:at&&file.selected&&file.libraryId&&file.prepareState==="ready"?at+DEFAULT_POLICY.keepAfterWatchSec:undefined};
    })};
  });
}

type Command = { id: string; device_id: string; kind: string; payload: string; state: string; result: string; created_at: number };
export function ownedDevice(user: number, device: string) {
  const d = db.prepare<[string, number], { id: string }>("SELECT id FROM desktop_devices WHERE id=? AND user_id=? AND revoked=0").get(device, user);
  if (!d) throw new ApiError(404, "Устройство не найдено или доступ отозван");
  return d;
}
export function enqueue(user: number, device: string, kind: string, payload: unknown) {
  ownedDevice(user, device);
  const count = db.prepare<[string], { n: number }>("SELECT COUNT(*) AS n FROM desktop_commands WHERE device_id=? AND state='queued'").get(device)!.n;
  if (count >= 30) throw new ApiError(429, "В очереди уже 30 действий. Дождитесь подключения устройства.");
  const id = randomUUID();
  const previous = db.prepare<[string], { latest: number | null }>("SELECT MAX(created_at) AS latest FROM desktop_commands WHERE device_id=?").get(device)?.latest ?? 0;
  db.prepare("INSERT INTO desktop_commands(id,device_id,kind,payload,created_at) VALUES(?,?,?,?,?)").run(id, device, kind, JSON.stringify(payload), Math.max(Date.now(), Number(previous) + 1));
  return { id };
}
export function pendingCommands(device: string) {
  return db.prepare<[string], Command>("SELECT * FROM desktop_commands WHERE device_id=? AND state='queued' ORDER BY created_at,id LIMIT 1").all(device).map(c => ({ id: c.id, kind: c.kind, payload: JSON.parse(c.payload) }));
}
export function queuedDownloadCommands(device: string) {
  const rows = db.prepare<[string], Command>(`SELECT id,kind,payload FROM desktop_commands
    WHERE device_id=? AND state='queued' AND kind IN ('inspect','start','extend','configure-release','prefetch-release','prepare-episode')
    ORDER BY created_at,id LIMIT 100`).all(device);
  return rows.map(({id,kind,payload}) => {
    const data = JSON.parse(payload);
    return {id,kind,payload:{title:data.title,titleName:data.titleName,job:data.job,episodes:data.episodes}};
  });
}
export function finishCommand(device: string, id: string, result: unknown, error?: string) {
  const text = JSON.stringify(error ? { error: error.slice(0, 1000) } : result);
  if (text.length > 500000) throw new ApiError(413, "Слишком большой результат");
  db.prepare("UPDATE desktop_commands SET state=?,result=?,payload='{}' WHERE id=? AND device_id=? AND state='queued'").run(error ? "error" : "done", text, id, device);
  db.prepare("DELETE FROM desktop_commands WHERE device_id=? AND state<>'queued' AND created_at<?").run(device, Date.now() - 7 * 86400000);
}
export function reportDownloads(device: string, snapshot: unknown, extra?: {storage?:unknown;library?:unknown;capabilities?:unknown}) {
  if (!Array.isArray(snapshot) || snapshot.length > 100 || JSON.stringify(snapshot).length > 2000000) throw new ApiError(413, "Слишком большая очередь");
  // Дата команды создания сохраняется в сводке: очистка очереди команд её не потеряет.
  // Для старых загрузок без истории не подставляем дату очередного heartbeat.
  const previous=db.prepare<[string],{snapshot:string}>("SELECT snapshot FROM desktop_download_state WHERE device_id=?").get(device);
  const old=JSON.parse(previous?.snapshot||"[]");
  const dates=new Map<string,number>();
  for(const job of Array.isArray(old)?old:old.jobs??[])if(job?.id&&Number.isFinite(job.createdAt))dates.set(job.id,job.createdAt);
  for(const command of db.prepare<[string],Command>("SELECT result,created_at FROM desktop_commands WHERE device_id=? AND kind='inspect' AND state='done' ORDER BY created_at").all(device)) {
    const result=JSON.parse(command.result);
    if(typeof result.job==="string"&&!dates.has(result.job))dates.set(result.job,Math.floor(command.created_at/1000));
  }
  const jobs=snapshot.map(job=>job&&typeof job==="object"&&typeof job.id==="string"&&dates.has(job.id)?{...job,createdAt:dates.get(job.id)}:job);
  const value=extra ? {jobs,storage:extra.storage,library:Array.isArray(extra.library)?extra.library:[],capabilities:Array.isArray(extra.capabilities)?extra.capabilities:[]} : jobs;
  if(JSON.stringify(value).length>2400000)throw new ApiError(413,"Слишком большая сводка устройства");
  db.prepare("INSERT INTO desktop_download_state(device_id,snapshot,updated_at) VALUES(?,?,?) ON CONFLICT(device_id) DO UPDATE SET snapshot=excluded.snapshot,updated_at=excluded.updated_at").run(device, JSON.stringify(value), now());
}
export function deviceDownloads(user: number, device: string, title?: number, libraryView = false) {
  ownedDevice(user, device);
  const snapshot = db.prepare<[string], { snapshot: string; updated_at: number }>("SELECT snapshot,updated_at FROM desktop_download_state WHERE device_id=?").get(device);
  const value=JSON.parse(snapshot?.snapshot || "[]");
  const allJobs: ReportedJob[] = Array.isArray(value) ? value : value.jobs ?? [];
  const jobs=(title ? allJobs.filter(job => job.title === title) : allJobs).map(job=>{
    if(typeof job?.releaseName!=="string"||!Array.isArray(job.files)||(job.release?.audio?.length&&job.release?.voices?.length))return job;
    const detected=savedReleaseDetails(job.releaseName,job.release?.size??job.files.reduce((sum,f)=>sum+(Number(f?.bytes)||0),0));
    return {...job,release:{
      ...job.release,...detected,
      audio: job.release?.audio?.length?job.release.audio:detected.audio,
      voices: job.release?.voices?.length?job.release.voices:detected.voices,
      quality: job.release?.quality??detected.quality,
      source: job.release?.source??detected.source,
    }};
  });
  const allLibrary: {title:number;titleName?:string}[] = Array.isArray(value) ? [] : value.library ?? [];
  const library = title ? allLibrary.filter(file => file.title === title) : allLibrary;
  const titles=[...new Set<number>([...jobs,...library].map((j:{title:number})=>j.title).filter((id:number)=>Number.isSafeInteger(id)&&id>0))];
  const storage = Array.isArray(value) ? null : value.storage;
  const scopedStorage = title && storage?.volumes
    ? { ...storage, volumes: storage.volumes.map((volume: { titles: {id:number}[] }) => ({
      ...volume, titles: volume.titles?.filter(item => item.id === title) ?? [],
    })) }
    : storage;
  const context = libraryView ? downloadLibraryContext(titles, [...jobs, ...library]) : downloadContext(user, titles);
  return { jobs:desktopRetention(user,jobs), storage:scopedStorage,library,capabilities:Array.isArray(value)?[]:value.capabilities,context, updatedAt: snapshot?.updated_at ?? null, rooms: hostRooms(user), grants: grantsFor(device),
    commands: db.prepare<[string], Command>("SELECT id,kind,state,result,created_at FROM desktop_commands WHERE device_id=? ORDER BY created_at DESC,id DESC LIMIT 100").all(device).map(c => ({ id: c.id, kind: c.kind, state: c.state, result: JSON.parse(c.result) })) };
}

export function dashboardDownloads(user: number) {
  const devices = db.prepare<[number], {
    id: string; label: string; last_seen: number; snapshot: string | null; updated_at: number | null; queued: number;
  }>(`
    SELECT d.id, d.label, d.last_seen, s.snapshot, s.updated_at,
      (SELECT COUNT(*) FROM desktop_commands c WHERE c.device_id = d.id AND c.state = 'queued') AS queued
    FROM desktop_devices d LEFT JOIN desktop_download_state s ON s.device_id = d.id
    WHERE d.user_id = ? AND d.revoked = 0 ORDER BY d.created_at DESC`).all(user);
  const onlineSince = now() - 45;
  return devices.map(device => {
    const value = JSON.parse(device.snapshot ?? "[]") as ReportedJob[] | { jobs?: ReportedJob[] };
    const active = (Array.isArray(value) ? value : value.jobs ?? []).filter(job => job.state !== "ready" && job.state !== "cancelled");
    const jobs = active.slice(0, 3).map(job => {
      const files = (job.files ?? []).filter(file => file.selected);
      const total = files.reduce((sum, file) => sum + file.bytes, 0);
      const downloaded = total ? Math.min(1, files.reduce((sum, file) => sum + file.downloaded, 0) / total) : 0;
      const prepared = files.length ? files.reduce((sum, file) => sum + (file.prepareState === "ready" ? 1 : Math.max(0, Math.min(1, file.prepareProgress ?? 0))), 0) / files.length : 0;
      return { id: job.id, titleName: job.titleName, state: job.state, downloaded, prepared };
    });
    return { id: device.id, label: device.label, online: device.last_seen > onlineSince, updatedAt: device.updated_at,
      queued: Number(device.queued), jobCount: active.length, jobs };
  });
}
