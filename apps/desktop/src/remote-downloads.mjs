import { readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { storageSnapshot } from "./storage.mjs";
import { volumeFor } from "./volumes.mjs";

function offlineSelection(job, episodes) {
  // A saved mapping is authoritative even when filenames are ambiguous across seasons.
  if (job.mapping?.length) {
    return episodes.map(episode => {
      const file = job.mapping.find(entry => entry.episode === episode);
      if (!file) throw new Error(`Для серии ${episode} нужно уточнить файл в загрузках.`);
      return file;
    });
  }
  // An offline request names episodes, not a season/folder. Never guess a group.
  const videos = job.files.filter(f => f.video);
  const folders = new Set(videos.map(f => (f.path || f.name || "").replaceAll("\\", "/").split("/").slice(0, -1).join("/")));
  const seasons = new Set(videos.map(f => (f.path || f.name || "").match(/(?:^|[\s._\-\[\]()/])S(?:EASON)?[ ._-]*0*(\d{1,2})(?=E\d|\b|[._-])/i)?.[1]).filter(Boolean).map(Number));
  const titles = new Set(videos.map(f => (f.name || "").match(/^(.*?)(?:S\d{1,2}E\d|\bEP?\s*\d|\s-\s\d)/i)?.[1]?.replace(/\[[^\]]*\]/g, "").replace(/[._-]+/g, " ").trim().toLowerCase()).filter(Boolean));
  const extra = videos.some(f => /(?:^|[\s._\-\[\]()/])(?:S\d{1,2})?(?:NCOP|NCED|OP|ED|OADS?|OVAS?|SP|SPECIALS?|EXTRAS?|PV|CM|SAMPLE)(?=$|[\s._\-\[\]()/\d])/i.test(f.path || f.name || ""));
  if (folders.size > 1 || seasons.size > 1 || titles.size > 1 || extra) throw new Error("В раздаче несколько групп или дополнительные материалы. Выберите группу и файлы в загрузках; автоматический выбор остановлен.");
  return episodes.map(episode => {
    const matches = job.files.filter(f => f.video && f.episode === episode);
    if (matches.length !== 1) throw new Error(`Для серии ${episode} нужно уточнить файл в загрузках. Автоматический выбор остановлен.`);
    return { index: matches[0].index, episode };
  });
}

// Commands may be delivered again after a lost acknowledgement. Persist receipts
// before sending; inspect also persists its command ID with the actual local job.
export class RemoteDownloads {
  constructor(downloads, request, file, folder, options={}) {
    this.downloads = downloads; this.request = request; this.file = file; this.folder = folder; this.receipts = {}; this.busy = false;
    this.options=options; this.pending=[];
  }
  async load() {
    try { this.receipts = JSON.parse(await readFile(this.file, "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; }
  }
  snapshot() {
    const snapshot=this.downloads.snapshot();
    const links=new Map();
    for(const job of snapshot)for(const file of job.files)if(file.libraryId)links.set(file.libraryId,(links.get(file.libraryId)||0)+1);
    const allocations=this.allocations;
    return snapshot.map(({folder,...job})=>{
      const location=folder&&this.options.locations?.locationFor(folder);
      const files=job.files.map(({path:relativePath,...file})=>{
        if(!allocations||!folder||typeof relativePath!=="string")return {...file,relativePath};
        const source=path.resolve(folder,relativePath);
        const output=file.libraryId&&links.get(file.libraryId)===1?this.downloads.library.files.find(item=>item.id===file.libraryId)?.output:undefined;
        const prepared=output&&path.resolve(output);
        const paths=[source,...(prepared&&prepared!==source?[prepared]:[])];
        const present=paths.filter(candidate=>allocations.has(candidate));
        return {...file,relativePath,removalBytes:present.reduce((sum,candidate)=>sum+allocations.get(candidate),0),removalCount:present.length};
      });
      return {...job,storageId:job.storageId||location?.id,files};
    });
  }
  async report() {
    await this.options.locations?.scan();
    if(!this.storageAt || Date.now()-this.storageAt>30000) {
    this.storageAt=Date.now();
      try{
        const allocations=new Map();
        this.storage=await storageSnapshot(this.downloads,this.folder(),this.options.locations?.locations.map(l=>({...l,default:l.id===this.options.locations.defaultId,online:!l.volumeId||volumeFor(l.folder,this.options.locations.detected)?.id===l.volumeId})),allocations);
        this.allocations=allocations;
      }catch{this.allocations=undefined;this.storage={error:"Не удалось прочитать место на диске",volumes:[]};}
      if(this.options.locations)for(const volume of this.storage.volumes)if(volume.targetId)volume.canDisconnect=await this.options.locations.canDisconnect(volume.targetId);
    }
    return {jobs:this.snapshot(),storage:{...this.storage,available:await this.options.locations?.available(),scanError:this.options.locations?.scanError,move:this.options.locations?.progress,recoveryError:this.options.locations?.recoveryError},capabilities:["episode-delete-v1","episode-prepare-v1","extend-download-v1","release-management-v1",...(this.options.locations?["storage-volumes-v1","storage-discovery-v1","storage-management-v2"]:[])],library:this.downloads.library.files.map(f=>({id:f.id,title:f.title,titleName:f.titleName||`Тайтл ${f.title}`,ep:f.ep,bytes:f.bytes,preparedBytes:f.preparedBytes||0,state:f.state,progress:f.progress||0,inUse:!!this.downloads.options.isInUse?.(f.id)}))};
  }
  async execute(c) {
    const p = c.payload, d = this.downloads;
    if (c.kind === "remove-release") { await d.removeRelease(p.job); this.storageAt = 0; return {removed:true,job:p.job}; }
    if (c.kind === "quote-release") return {bytes:await d.serial(() => d.releaseBytes(d.get(p.job)))};
    if(c.kind==="prepare-episode") {
      const id=p.library||d.get(p.job).selected.find(s=>s.index===p.index)?.libraryId;
      const file=d.library.files.find(f=>f.id===id);
      if(!file)throw new Error("Сначала скачайте серию");
      if(file.state==="ready")return {prepared:true};
      const job=d.jobs?.find(j=>j.selected.some(s=>s.libraryId===id));
      if(job)await this.options.locations?.validateFolder(job.folder,job.storageId);
      d.checkRemoval(file);
      if(d.preparing)throw new Error("Дождитесь подготовки текущей серии");
      d.preparing=true;
      try{await d.prepare(d.library,id);}finally{d.preparing=false;this.storageAt=0;}
      return {prepared:true};
    }
    if(c.kind==="storage-add") {const result=await this.options.addLocation(p.volume,p.name);this.storageAt=0;return result;}
    if(c.kind==="storage-rename") {const result=await this.options.locations.renameLocation(p.target,p.name);this.storageAt=0;return result;}
    if(c.kind==="storage-remove") {try{return await this.options.locations.removeLocation(p.target,p.jobs);}finally{this.storageAt=0;}}
    if(c.kind==="move-release") {const result=await this.options.locations.moveTitles([{title:p.title}],p.target,c.id,p.job);this.storageAt=0;return result;}
    if(c.kind==="protect-release") {await d.serial(async()=>{d.get(p.job).protected=p.enabled;await d.save();});return {updated:true};}
    if(c.kind==="storage-scan") {await this.options.locations.scan(true);this.storageAt=0;return {scanned:true};}
    if(c.kind==="storage-disconnect") {const result=await this.options.locations.disconnect(p.target);this.storageAt=0;return result;}
    if(c.kind==="storage-recover") {await d.serial(()=>this.options.locations.recover());this.storageAt=0;return {recovered:true};}
    if(c.kind==="storage-default") {await this.options.locations.setDefault(p.target);this.storageAt=0;return {updated:true};}
    if(c.kind==="move-titles") {const result=await this.options.locations.moveTitles(p.titles,p.target,c.id);this.storageAt=0;return result;}
    if(c.kind==="remove-episode") {
      if(p.library)await d.removeLibrary(p.library);else await d.removeEpisode(p.job,p.index);
      this.storageAt=0;return {removed:true};
    }
    if (c.kind === "inspect") {
      const j = await (p.magnet ? d.inspectMagnet(p.magnet, p.title, p.titleName, p.releaseName, c.id) : d.inspect(p.torrent, p.title, p.titleName, p.releaseName, c.id));
      if (p.release) await d.serial(async () => {
        const job = d.get(j.id);
        const seeders = p.release.seeders ?? job.release?.seeders;
        job.release = { ...p.release, seeders };
        await d.save();
      });
      if (p.episodes?.length) {
        const job = d.get(j.id);
        const requested = p.episodes.filter(episode => !job.selected?.some(file => file.episode === episode));
        if (!requested.length) return { job: j.id };
        const selections = offlineSelection(job, requested);
        if (job.state === "selecting") {
          if(this.options.locations)job.storageId=p.target||this.options.locations.defaultId;
          await d.start(j.id, selections,this.options.locations?await this.options.locations.checkedRoot(p.target):this.folder(),true);
        } else await d.extend(j.id, selections);
      }
      return { job: j.id };
    }
    const j = d.get(p.job);
    if (c.kind === "configure-release") {
      let folder;
      if (!j.folder && p.selections.length) {
        folder = this.options.locations ? await this.options.locations.checkedRoot(p.target) : this.folder();
        if (this.options.locations) j.storageId = p.target || this.options.locations.defaultId;
      }
      await d.configureRelease(j.id, p, folder);
    } else if (c.kind === "prefetch-release") {
      const next = j.mapping?.find(f => f.episode === p.episode + 1);
      if (j.prefetch && next && !["paused","selecting","error","cancelled"].includes(j.state) && !j.selected.some(f => f.index === next.index || f.episode === next.episode) &&
        d.library.files.some(f => f.id === j.selected.find(s => s.episode === p.episode)?.libraryId && f.state === "ready")) await d.extend(j.id, [next]);
    } else if (c.kind === "start") {
      if (j.state === "selecting") {if(this.options.locations)j.storageId=p.target||this.options.locations.defaultId;await d.start(j.id,p.selections,this.options.locations?await this.options.locations.checkedRoot(p.target):this.folder(),true);}
      // A start may have persisted selections before the process stopped.
      else if (j.state === "paused" && j.folder) await d.resume(j.id);
    } else if (c.kind === "extend") { await d.extend(j.id, p.selections); }
    else if (c.kind === "pause") { if (j.state !== "paused" && j.state !== "cancelled") await d.pause(j.id); }
    else if (c.kind === "resume") { if (["paused", "error"].includes(j.state)) await d.resume(j.id); }
    else if (c.kind === "cancel") { if (j.state !== "cancelled") await d.cancel(j.id); }
    else throw new Error("Неизвестное действие очереди");
    return { job: j.id };
  }
  async tick() {
    if (this.busy) {
      const { queuedDownloads } = await this.request(await this.report());
      if (queuedDownloads) this.pending = queuedDownloads.filter(command => !this.receipts[command.id]);
      return;
    }
    this.busy = true;
    try {
      const { commands, queuedDownloads, cleanup } = await this.request(await this.report());
      this.pending = (queuedDownloads ?? commands).filter(command => !this.receipts[command.id]);
      for (const c of commands) {
        let receipt = this.receipts[c.id];
        if (!receipt) {
          try { receipt = { id: c.id, result: await this.execute(c) }; }
          catch (e) { receipt = { id: c.id, error: e.message }; }
          this.receipts[c.id] = receipt;
          await writeFile(this.file + ".tmp", JSON.stringify(this.receipts), { mode: 0o600 });
          await rename(this.file + ".tmp", this.file);
        }
        await this.request({ receipt, ...await this.report() });
        this.pending = this.pending.filter(command => command.id !== c.id);
      }
      if(!commands.length&&cleanup?.length){
        const candidate=cleanup[0],d=this.downloads;
        await d.serial(async()=>{
          const job=d.jobs.find(item=>item.id===candidate.job);
          const selected=job?.selected.find(item=>item.index===candidate.index&&item.libraryId===candidate.library);
          if(!job||!selected||job.protected||d.active.has(job.id)||!["paused","ready","downloaded"].includes(job.state))return;
          const file=d.library.files.find(item=>item.id===selected.libraryId);
          if(file?.state!=="ready"||d.options.isInUse?.(file.id))return;
          await d._removeEpisode(job.id,selected.index);
          this.storageAt=0;
        });
      }
    } finally { this.busy = false; }
  }
}
