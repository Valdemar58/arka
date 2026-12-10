"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ComputerDesktopIcon } from "@heroicons/react/24/outline";
import { api, desktopDownloadOptions, useAnime } from "@/lib/client";
import { TorrentSeriesSelection } from "./TorrentSeriesSelection";
import { ReleaseSource, type DownloadAction, type Release } from "./ReleaseSource";
import { StorageConnectDialog, StorageNameField } from "./StorageConnectDialog";
import { DeviceSelector, useDeviceSelection } from "./DeviceSelector";
import { StorageMoveDialog } from "./StorageMoveDialog";
import { Button, ErrorBox, MENU_ITEM_CLASS, Modal, Skel } from "./ui";
import { bytes, type DownloadFile, type DownloadJob, type StorageVolume } from "./DownloadInventory";
import { DownloadDisks, DownloadLibraryLoading, ReleaseDownloadLibrary, releaseBusy, releaseRemoval, type Removal } from "./ReleaseDownloadLibrary";

type Job = DownloadJob;
const EMPTY_JOBS: Job[] = [];

export function DownloadSourceLoading() {
  return <div className="space-y-3" aria-busy="true">
    <span className="sr-only" role="status">Загружаем источники…</span>
    <Skel className="h-5 w-28"/>
    <div className="@container">
      <div className="grid gap-2 @min-[23rem]:grid-cols-2">
        {[0, 1].map(key => <div key={key} className="min-h-14 space-y-1 rounded-lg bg-gray-800 px-2.5 py-2">
          <div className="flex items-center justify-between"><Skel className="h-3 w-24"/><Skel className="size-3.5"/></div>
          <Skel className="h-4 w-13"/>
        </div>)}
      </div>
    </div>
    <Skel className="h-4 w-28"/><div className="h-0.5"/>
  </div>;
}

export function DesktopDownloadLink({ id, name, menu = false }: { id: number; name: string; menu?: boolean }) {
  return <Link href={`/downloads?title=${id}&name=${encodeURIComponent(name)}`} role={menu ? "menuitem" : undefined} className={menu ? MENU_ITEM_CLASS : "inline-flex min-h-9 items-center gap-2 rounded-lg bg-gray-800 px-3 text-sm text-gray-200 hover:bg-gray-700"}><ComputerDesktopIcon className="h-4 w-4" />Скачать на устройство</Link>;
}

export function DesktopDownloads({ title, titleName = "", episodeCount, watchEpisode, onReady, compact=false, onWatchStage, activeRelease, playbackDevice, requestedDevice, initialRelease, roomMode=false, onRelease }: { title?: number; titleName?: string; episodeCount?: number; compact?:boolean; onWatchStage?:(s:{phase:"source"|"download"|"prepare"|"watch";progress?:number})=>void; watchEpisode?:number; onReady?:(device:string,release:string)=>void; activeRelease?:string; playbackDevice?:string|null; requestedDevice?:string; initialRelease?:string; roomMode?:boolean; onRelease?:(device:string,release:string)=>void }) {
  const anime = useAnime(title || 0);
  const knownEpisodes = episodeCount ?? anime.data?.episodes ?? 0;
  const shared=useDeviceSelection();
  const devices=shared?.devices;
  const [move,setMove]=useState<Job|null>(null);
  const [mapping,setMapping]=useState<Job|null>(null);
  const [rename,setRename]=useState<StorageVolume|null>(null);
  const [newName,setNewName]=useState("");
  const [removals,setRemovals]=useState<Removal[]>([]);
  const [connectOpen,setConnectOpen]=useState(false);
  const queryDevice=useRef<string | undefined>(undefined);
  useEffect(()=>{
    if (!requestedDevice) queryDevice.current = undefined;
    else if (queryDevice.current !== requestedDevice && shared?.available.some(item => item.id === requestedDevice)) {
      shared.choose(requestedDevice);
      queryDevice.current = requestedDevice;
    }
  },[requestedDevice,shared]);
  const initialDevice = queryDevice.current === requestedDevice ? undefined : shared?.available.find(item => item.id === requestedDevice);
  const device=initialDevice ?? shared?.selected;
  const data = useQuery({ ...desktopDownloadOptions(device?.id, false, compact ? title : undefined), refetchInterval: 2500 });
  const pendingDownloads = Boolean(devices?.isPending || (device && data.isPending));
  const storage=data.data?.storage;
  const selectedVolume=storage?.volumes.find(v=>v.default)??storage?.volumes[0];
  const hasVolumes=data.data?.capabilities?.includes("storage-volumes-v1")??false;
  useEffect(()=>{setMove(null);setMapping(null);setRename(null);setRemovals([]);setConnectOpen(false);},[device?.id]);
  const [localRelease,setLocalRelease]=useState("");
  const allJobs=data.data?.jobs??EMPTY_JOBS;
  const jobs=useMemo(() => title ? allJobs.filter(job => job.title === title) : allJobs, [allJobs,title]);
  const releaseKey=device&&title?`home-theater:active-release:${device.id}:${title}`:"";
  useEffect(()=>{
    setLocalRelease("");
    if(!releaseKey)return;
    if (initialRelease && device?.id === requestedDevice) { setLocalRelease(initialRelease); return; }
    try { setLocalRelease(localStorage.getItem(releaseKey)??""); } catch { /* selection still works in this view */ }
  },[releaseKey, initialRelease, requestedDevice, device?.id]);
  const releaseId=(device && playbackDevice===device.id ? activeRelease : "")||(jobs.some(job=>job.id===localRelease)?localRelease:"");
  const watchFile=jobs.filter(j=>!releaseId||j.id===releaseId).flatMap(j=>j.files).find(f=>f.selected&&f.episode===watchEpisode);
  const phase=watchFile?watchFile.prepareState==="ready"?"watch":watchFile.downloaded>=watchFile.bytes?"prepare":"download":"source";
  const stageProgress=watchFile?phase==="download"?watchFile.downloaded/Math.max(1,watchFile.bytes):watchFile.prepareProgress:undefined;
  useEffect(()=>{onWatchStage?.({phase:device?.online?phase:"source",progress:stageProgress});},[phase,stageProgress,onWatchStage,watchEpisode,title,device?.online]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
  const callInFlight=useRef(false);
  const scope=`${title}:${device?.id}`;
  const activeScope=useRef(scope);
  activeScope.current=scope;
  useEffect(()=>{setError("");setMessage("");},[scope]);
  const call:DownloadAction=async(action,body={},options)=>{
    if(!device||callInFlight.current)return;
    callInFlight.current=true;
    setBusy(true);setError("");setMessage("");
    try{
      const result=await api<{releases?:Release[];warning?:string|null;id?:string}>("/api/desktop/downloads",{method:"POST",json:{
        action,device:device.id,...(action==="search"?{title}:{}),
        ...(["start","inspect","configure-release"].includes(action)&&selectedVolume?.targetId?{target:selectedVolume.targetId}:{}),...body,
      }});
      if(activeScope.current!==scope)return false;
      if(action!=="search"){
        if(!options?.quiet)setMessage(device.online?"Задание передано устройству.":"Задание начнётся, когда компьютер подключится.");
        await data.refetch();
      }
      return result;
    }catch(e){if(activeScope.current===scope)setError((e as Error).message);return false;}
    finally{callInFlight.current=false;setBusy(false);}
  };
  const managed=data.data?.capabilities.includes("storage-management-v2")??false;
  const supported=data.data?.capabilities?.includes("release-management-v1")??false;
  const canExtend=data.data?.capabilities?.includes("extend-download-v1")??false;
  const names=anime.data?.title;
  const aliases=[
    {id:"ru",label:"RU",value:names?.ru||""},
    {id:"romaji",label:"Romaji",value:names?.romaji||""},
    {id:"en",label:"EN",value:names?.english||""},
  ].filter(a=>a.value.length>=2);
  if(!aliases.length&&titleName.length>=2)aliases.push({id:"title",label:titleName,value:titleName});
  const needsReleaseDetails=jobs.some(j=>j.state!=="cancelled"&&j.files.some(f=>f.selected)&&j.release?.seeders===undefined);
  const savedReleaseQuery = titleName || aliases[0]?.value || "";
  const releaseDetails=useQuery({
    queryKey:["saved-release-details",device?.id,title,savedReleaseQuery],
    enabled:Boolean(device&&title&&savedReleaseQuery.length>=2&&needsReleaseDetails),
    staleTime:15*60_000,retry:false,
    queryFn:()=>api<{releases:Release[]}>("/api/desktop/downloads",{method:"POST",json:{action:"search",device:device!.id,title,query:savedReleaseQuery,automatic:true}}),
  });
  const sourcedJobs=jobs.map(job=>{
    const saved = job.release;
    if(!saved||saved.seeders!==undefined)return job;
    const releases = releaseDetails.data?.releases ?? [];
    const byHash = job.infoHash ? releases.find(r => r.infoHash === job.infoHash && r.seeders !== undefined) : undefined;
    const comparable = (name: string) => name.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase();
    const matches = byHash ? [byHash] : releases.filter(r =>
      (!job.infoHash || !r.infoHash) && r.seeders !== undefined && r.size === saved.size
      && (!saved.indexer || saved.indexer === r.indexer) && comparable(r.title) === comparable(job.releaseName));
    if (matches.length !== 1) return job;
    return {...job,release:{...saved,seeders:matches[0].seeders}};
  });
  const [activeTitle,setActiveTitle]=useState<number|null>(null);
  const library=data.data?.library??[];
  const moving=storage?.move;
  const volumes=storage?.volumes??[];
  const linux=device?.platform==="linux";
  const pending=data.data?.commands.filter(c=>c.state==="queued")??[];
  const working=busy||pending.some(c=>["remove-episode","remove-release","prepare-episode","move-release","configure-release","storage-remove","storage-rename","protect-release"].includes(c.kind));
  const affected=new Set(removals.filter(item=>item.action==="storage-remove").map(item=>item.target));
  const staged=removals.filter(item=>item.action==="storage-remove"||!affected.has(item.target)).filter(item=>item.action!=="remove-episode"||!removals.some(other=>other.action==="remove-release"&&other.body.job===item.body.job&&item.body.job));
  const mark=(item:Removal)=>setRemovals(items=>items.some(entry=>entry.key===item.key)?items.filter(entry=>entry.key!==item.key):[...items,item]);
  const queue=(job:Job,file:DownloadFile,episode:number)=>{
    const selection=job.files.filter(item=>item.selected);
    const numbers=job.mapping?.length?job.mapping:selection.flatMap(item=>item.episode?[{index:item.index,episode:item.episode}]:[]);
    if(!file.selected&&!numbers.some(item=>item.index===file.index)&&numbers.some(item=>item.episode===episode)){setMapping(job);return;}
    const mapping=numbers.some(item=>item.index===file.index)?numbers:[...numbers,{index:file.index,episode}];
    const selections=file.selected?selection.filter(item=>item.index!==file.index).map(item=>item.index):[...selection.map(item=>item.index),file.index];
    void call("configure-release",{job:job.id,mapping,selections,prefetch:!!job.prefetch});
  };
  const submitRemovals=async()=>{
    for(const item of staged){
      if(!await call(item.action,item.body))return;
      setRemovals(items=>items.filter(entry=>entry.key!==item.key&&!(item.action==="storage-remove"&&entry.target===item.target)&&!(item.action==="remove-release"&&entry.body.job===item.body.job)));
    }
  };
  return <section className="space-y-5" aria-label="Загрузки на устройства">
    <div className="flex flex-wrap items-center justify-between gap-3">
      {!compact&&<h1 className="text-2xl font-bold">{title?titleName:"Загрузки"}</h1>}<DeviceSelector busy={busy} loading={devices?.isPending}/>
    </div>
    {pendingDownloads && (compact ? <DownloadSourceLoading/> : <DownloadLibraryLoading linux={linux}/>)}
    {(devices?.error||data.error||error)&&<ErrorBox error={error||devices?.error||data.error}/>}
    {!pendingDownloads&&!device&&!devices?.isError&&<div className="min-h-31 rounded-xl bg-gray-800/50 p-4"><h2 className="font-medium">{shared?.available.length?"Выберите устройство":"Подключите компьютер"}</h2><p className="mt-2 text-sm text-gray-400">{shared?.available.length?"Диски и раздачи относятся к выбранному устройству.":"Откройте desktop-приложение и привяжите его через список устройств."}</p><Link href="/settings#devices" className="mt-3 inline-block text-sm text-accent-300">Мои устройства</Link></div>}
    {device&&data.data&&<>
      {compact&&!device.online&&<p className="rounded-lg bg-gray-800/50 p-3 text-sm text-gray-300">Компьютер не в сети. Можно оставить задание; для загрузки приложение должно быть запущено.</p>}
      {!compact&&<DownloadDisks volumes={volumes} linux={linux} enabled={managed&&device.online&&!working} canAdd={hasVolumes&&device.online&&!busy} onAdd={()=>setConnectOpen(true)} activeTitle={activeTitle} removals={staged.flatMap(item=>item.action==="storage-remove"?allJobs.filter(job=>job.storageId===item.target).map(releaseRemoval):[item])}
        onAction={(action,volume)=>{
          if(action==="rename"){setNewName(volume.label);setRename(volume);}
          if(action==="default")void call("storage-default",{target:volume.targetId});
          if(action==="delete"){
            const batch=allJobs.filter(job=>job.storageId===volume.targetId);
            if(batch.some(releaseBusy)){setError("На диске есть серии в просмотре, подготовке или переносе.");return;}
            const estimates=batch.map(releaseRemoval);
            mark({key:"disk:"+volume.targetId,target:volume.targetId,title:0,bytes:estimates.reduce((n,item)=>n+item.bytes,0),count:estimates.reduce((n,item)=>n+item.count,0),action:"storage-remove",body:{target:volume.targetId,jobs:batch.map(job=>job.id)}});
          }
        }}/>}
      {!compact&&!!data.data&&!managed&&<p className="text-xs text-gray-400">Обновите desktop для переименования, защиты раздач и переноса между дисками.</p>}
      {storage?.recoveryError&&<div role="alert" className="space-y-2 text-sm text-amber-300"><p>{storage.recoveryError}</p><Button size="sm" disabled={busy||!device.online} onClick={()=>void call("storage-recover")}>Повторить восстановление</Button></div>}
      {moving&&<div role="status" className="space-y-2 rounded-xl bg-gray-800/50 p-4"><p className="text-sm">Перенос на другой диск · {Math.round(moving.copied/Math.max(1,moving.total)*100)}%</p><progress value={moving.copied} max={Math.max(1,moving.total)} className="h-1.5 w-full accent-accent-400"/><p className="text-xs text-gray-400">{Math.round(moving.copied/1024**2)} из {Math.round(moving.total/1024**2)} МБ · копируем и проверяем файлы</p></div>}
      {title&&data.data&&<ReleaseSource roomMode={roomMode} key={scope} jobs={sourcedJobs} commands={data.data.commands} aliases={aliases} title={title} titleName={titleName} knownEpisodes={knownEpisodes} episode={watchEpisode} ready={watchFile?.prepareState==="ready"}
        active={releaseId} onActive={id=>{setLocalRelease(id);try{if(id)localStorage.setItem(releaseKey,id);else localStorage.removeItem(releaseKey);}catch{}onRelease?.(device.id,id);}} onWatch={onReady && !(roomMode && requestedDevice === device.id && releaseId === initialRelease) ?()=>onReady(device.id,releaseId):undefined}
        online={device.online} busy={busy} supported={supported} canExtend={canExtend} call={call}/>}
      {compact&&watchFile?.error&&<ErrorBox error={watchFile.error}/>}
      {message && <p role="status" className="text-sm text-indigo-300">{message}</p>}
      {!!pending.length && <p role="status" className="text-sm text-gray-400">{device.online ? "Устройство обрабатывает задания" : "Ожидают подключения"}: {pending.length}</p>}
      {!!data.data?.commands.some(c => c.state === "error") && !compact && <details className="text-sm text-gray-400"><summary className="cursor-pointer py-2 focus-visible:outline-accent-400">Ошибки прошлых заданий</summary><div className="mt-2 space-y-2">{data.data.commands.filter(c => c.state === "error").slice(0, 3).map(c => <ErrorBox key={c.id} error={c.result.error || "Действие не выполнено"} />)}</div></details>}
      {!compact&&<ReleaseDownloadLibrary key={device.id} jobs={jobs} library={library} context={data.data?.context??{}} volumes={volumes} device={device.id} online={device.online} busy={working} managed={managed}
        canDelete={supported} canPrepare={data.data?.capabilities.includes("episode-prepare-v1")??false} focusTitle={title} removals={staged.flatMap(item=>item.action==="storage-remove"?allJobs.filter(job=>job.storageId===item.target).map(releaseRemoval):[item])}
        onMark={mark} onHover={setActiveTitle} onMap={setMapping} onMove={setMove} onAction={(action,body)=>void call(action,body)} onQueue={queue}
        renderAccess={id=>!!data.data?.rooms?.length&&<details className="py-2"><summary className="cursor-pointer text-sm text-gray-300">Доступ для совместного просмотра</summary><div className="mt-2 space-y-2">{data.data.rooms.map(room=><label key={room.id} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={data.data!.grants.some(g=>g.list_id===room.id&&g.anilist_id===id)} onChange={e=>void call("grant",{title:id,room:room.id,enabled:e.target.checked})}/>{room.name}<Link href={"/groups/"+room.id} className="ml-auto text-accent-300">В комнату</Link></label>)}</div></details>}/>}
      {!title && !jobs.length && !library.length && !pending.length && <p className="text-sm text-gray-400">На этом диске пока нет загрузок. Откройте тайтл и выберите «Скачать на устройство».</p>}
      {!compact&&!device.online&&<p className="rounded-lg bg-gray-800/50 p-3 text-sm text-gray-300">Компьютер не в сети. Можно оставить задание; для загрузки приложение должно быть запущено.</p>}
      {!!staged.length&&!compact&&<div aria-live="polite" className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-800 p-3 shadow-xl ring-1 ring-gray-700 md:bottom-4">
        <div><p className="text-sm font-medium">{staged.reduce((sum,item)=>sum+item.count,0)>0?"Файлов к удалению · ≈ "+staged.reduce((sum,item)=>sum+item.count,0):"Удалить выбранное?"}</p><p className="text-xs text-gray-400">Освободится около {bytes(staged.reduce((sum,item)=>sum+item.bytes,0))}{staged.some(item=>item.action==="storage-remove")?" · Хранилище будет отключено":""}</p></div>
        <div className="flex gap-2"><Button size="sm" variant="ghost" disabled={busy} onClick={()=>setRemovals([])}>Отменить</Button><Button size="sm" variant="danger" disabled={working||!device.online} onClick={()=>void submitRemovals()}>Удалить</Button></div>
      </div>}
      {connectOpen&&<StorageConnectDialog volumes={storage?.available??[]} connected={volumes} linux={linux} naming={managed} error={storage?.scanError} busy={busy} onClose={()=>setConnectOpen(false)} onRefresh={()=>void call("storage-scan")} onChoose={(v,name)=>{setConnectOpen(false);void call("storage-add",{volume:v.id,...(name?{name}:{})});}}/>}
      {rename&&<Modal open onClose={()=>setRename(null)} title="Переименовать хранилище"><form className="space-y-4" onSubmit={async e=>{e.preventDefault();if(newName.trim()&&await call("storage-rename",{target:rename.targetId,name:newName.trim()}))setRename(null);}}><StorageNameField name={newName} setName={setNewName} letter={rename.driveLetter||rename.label} linux={linux} connected={volumes.filter(item=>item!==rename)}/><Button type="submit" disabled={working||!newName.trim()}>Сохранить</Button></form></Modal>}
      {mapping&&<Modal open wide onClose={()=>setMapping(null)} title="Номера серий"><TorrentSeriesSelection job={jobs.find(job=>job.id===mapping.id)??mapping} busy={working} management={supported} mappingOnly={supported&&mapping.state!=="selecting"} episodeCount={data.data?.context[mapping.title]?.episodes??undefined} start={async(selections,configuration)=>{const saved=supported&&configuration?await call("configure-release",{job:mapping.id,...configuration}):await call("start",{job:mapping.id,selections});if(saved)setMapping(null);}}/></Modal>}
      {move&&<StorageMoveDialog volumes={volumes.filter(v=>v.targetId&&v.targetId!==move.storageId)} titles={[move.releaseName]} needed={releaseRemoval(move).bytes} busy={working} onClose={()=>setMove(null)} onMove={async target=>{if(await call("move-release",{target,job:move.id}))setMove(null);}}/>}
    </>}
  </section>;
}
