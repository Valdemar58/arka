"use client";

import Link from "next/link";
import { ArrowTopRightOnSquareIcon, ArrowDownTrayIcon, CheckIcon, ChevronDownIcon, EllipsisHorizontalIcon, ExclamationTriangleIcon, FolderArrowDownIcon, FolderIcon, ListBulletIcon, MinusIcon, PauseIcon, PlayIcon, PlusIcon, ShieldCheckIcon, TrashIcon } from "@heroicons/react/24/outline";
import { useState, type ReactNode } from "react";
import { Button, cx } from "./ui";
import { bytes, DownloadProgress, downloadTitleIds, type DownloadContext, type DownloadFile, type DownloadJob, type LibraryFile, type StorageVolume } from "./DownloadInventory";

export type Removal = { key:string; target?:string; title:number; bytes:number; count:number; action:string; body:Record<string,unknown> };
export const releaseBusy = (job:DownloadJob) => job.files.some(file=>file.inUse||["preparing","moving"].includes(file.prepareState||""));
const fileSize = (file:DownloadFile) => Math.min(file.downloaded,file.bytes)+(file.preparedBytes||0);
const stored = (volume:StorageVolume|undefined) => volume?.driveLetter || volume?.label;
const removalCount = (file:DownloadFile) => file.removalCount??Number(file.downloaded>0)+Number((file.preparedBytes||0)>0);
const removalBytes = (file:DownloadFile) => file.removalBytes??fileSize(file);
const iconClass = "size-4 shrink-0";

function Hourglass() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={iconClass}><path d="M6 3h12M6 21h12M7 3v3c0 3 2 4.5 5 6-3 1.5-5 3-5 6v3m10-18v3c0 3-2 4.5-5 6 3 1.5 5 3 5 6v3"/></svg>;
}

function DownloadIcon({label,disabled,onClick,children,pressed}:{label:string;disabled?:boolean;onClick:()=>void;children:ReactNode;pressed?:boolean}) {
  return <button type="button" title={label} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick} className="grid size-9 shrink-0 place-items-center rounded-md text-gray-400 hover:bg-gray-700 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-35 aria-pressed:bg-emerald-500/10 aria-pressed:text-emerald-300">{children}</button>;
}

export function releaseRemoval(job:DownloadJob):Removal {
  return {key:job.id,target:job.storageId,title:job.title,count:job.files.reduce((n,f)=>n+removalCount(f),0),bytes:job.files.reduce((n,f)=>n+removalBytes(f),0),action:"remove-release",body:{job:job.id}};
}

export function DownloadDisks({volumes,linux,enabled,canAdd,onAdd,onAction,activeTitle,removals}:{volumes:StorageVolume[];linux:boolean;enabled:boolean;canAdd:boolean;onAdd:()=>void;onAction:(action:string,volume:StorageVolume)=>void;activeTitle:number|null;removals:Removal[]}) {
  return <section aria-label="Хранилища" className="rounded-xl bg-gray-800/45 px-4 py-3 ring-1 ring-gray-700/70">
    <header className="mb-1 flex items-center justify-between"><h2 className="font-semibold">{linux?"Папки хранения":"Диски"}</h2><DownloadIcon label={linux?"Подключить папку":"Подключить диск"} disabled={!canAdd} onClick={onAdd}><PlusIcon className={iconClass}/></DownloadIcon></header>
    {!volumes.length&&<p className="py-2 text-sm text-gray-400">Подключите хранилище для загрузок.</p>}
    <div className="divide-y divide-gray-700/70">{volumes.map(volume=>{
      const {label,free,total,titles,targetId}=volume;
      const pending=removals.filter(item=>item.target&&item.target===targetId);
      const gain=pending.reduce((sum,item)=>sum+item.bytes,0);
      const other=Math.max(0,total-free-volume.mediaBytes);
      const percent=(n:number)=>`${100*Math.max(0,Math.min(1,n/Math.max(1,total)))}%`;
      return <div key={volume.id} className="space-y-1.5 pb-3 pt-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0">
          <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium"><FolderIcon className={iconClass}/><span className="truncate" title={volume.folderName||label}>{label}{volume.driveLetter&&volume.driveLetter!==label?` (${volume.driveLetter})`:""}</span>{volume.default&&<span className="text-xs font-normal text-gray-400">Основной</span>}</div>
          <span className="order-last basis-full text-xs tabular-nums text-gray-400 sm:order-none sm:basis-auto">{volume.online===false?"Отключено":`Свободно ${bytes(free)} из ${bytes(total)}`}{gain>0&&<span className="ml-2 text-emerald-300">≈ +{bytes(gain)}</span>}</span>
          {targetId&&<details className="relative">
            <summary role="button" title={`Действия · ${label}`} aria-label={`Действия · ${label}`} className="grid size-9 cursor-pointer list-none place-items-center rounded-md text-gray-400 hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300"><EllipsisHorizontalIcon className={iconClass}/></summary>
            <div className="absolute right-0 z-30 grid w-64 gap-1 rounded-lg bg-gray-800 p-2 text-left shadow-xl ring-1 ring-gray-700">
              {[[ "rename", "Переименовать" ],["default","Сохранять новые загрузки сюда"],["delete","Удалить хранилище и раздачи"]].map(([action,text])=><button key={action} type="button" disabled={!enabled||volume.online===false||action==="default"&&volume.default} onClick={event=>{event.currentTarget.closest("details")?.removeAttribute("open");onAction(action,volume);}} className={cx("rounded px-2 py-2 text-left text-xs hover:bg-gray-700 disabled:opacity-45",action==="delete"&&"text-rose-300")}>{text}</button>)}
            </div>
          </details>}
        </div>
        {volume.online!==false&&<div className="flex h-3 overflow-hidden rounded bg-gray-900" role="img" aria-label={`${label}: другие файлы ${bytes(other)}, аниме ${bytes(volume.mediaBytes)}, свободно ${bytes(free)}`}>
          <span className="bg-gray-600" style={{width:percent(other)}} title={`Другие файлы · ${bytes(other)}`}/>
          {titles.map(item=>{
            const delta=pending.filter(p=>p.title===item.id).reduce((sum,p)=>sum+p.bytes,0);
            return <span key={item.id} title={`${item.name} · ${bytes(item.bytes)}`} style={{width:percent(item.bytes)}} className={cx("relative bg-accent-400",activeTitle!==null&&activeTitle!==item.id&&"opacity-55")}>{delta>0&&<span className="absolute inset-y-0 right-0 bg-rose-950 [background-image:repeating-linear-gradient(130deg,transparent_0_4px,var(--color-rose-300)_4px_5px,transparent_5px_8px)]" style={{width:`${Math.min(100,delta/Math.max(1,item.bytes)*100)}%`}}/>}</span>;
          })}
        </div>}
      </div>;
    })}</div>
    {!!volumes.length&&<div className="flex flex-wrap gap-3 text-xs text-gray-400">
      {[[ "bg-gray-600","Другие файлы" ],["bg-accent-400","Аниме"],["bg-gray-900","Свободно"],...(removals.length?[["bg-rose-300","К удалению"]]:[])].map(([color,label])=><span key={label} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={cx("size-2 rounded-sm",color)}/>{label}</span>)}
    </div>}
  </section>;
}

type Props = {
  jobs:DownloadJob[];library:LibraryFile[];context:Record<number,DownloadContext>;volumes:StorageVolume[];
  device:string;online:boolean;busy:boolean;managed:boolean;canDelete:boolean;canPrepare:boolean;focusTitle?:number;
  removals:Removal[];onMark:(item:Removal)=>void;onHover:(title:number|null)=>void;
  onMap:(job:DownloadJob)=>void;onMove:(job:DownloadJob)=>void;onAction:(action:string,body:Record<string,unknown>)=>void;
  onQueue:(job:DownloadJob,file:DownloadFile,episode:number)=>void;renderAccess:(title:number)=>ReactNode;
};

function EpisodeState({job,file,download,prepare,marked}:{job:DownloadJob;file:DownloadFile;download:number;prepare:number;marked:boolean}) {
  const until=file.deleteAt===undefined?null:Math.max(0,file.deleteAt-Date.now()/1000);
  const time=until===null?"":until>=86400?`${Math.floor(until/86400)} д ${Math.floor(until%86400/3600)} ч`:until>=3600?`${Math.ceil(until/3600)} ч`:`${Math.ceil(until/60)} мин`;
  const [Icon,label,value]=marked?[TrashIcon,"К удалению",""]:!file.selected?[]:
    file.error?[ExclamationTriangleIcon,file.error,""]:
    file.prepareState==="preparing"?[Hourglass,"Подготовка",`${Math.round(prepare*100)}%`]:
    file.prepareState==="ready"&&job.protected?[ShieldCheckIcon,"Под защитой",""]:
    file.prepareState==="ready"&&time?[Hourglass,"До автоудаления",time]:
    file.prepareState==="ready"?[CheckIcon,"Готова",""]:
    job.state==="paused"&&download<1?[PauseIcon,"Пауза",download?`${Math.round(download*100)}%`:""]:
    job.state==="downloading"&&download<1?[ArrowDownTrayIcon,"Скачивание",`${Math.round(download*100)}%`]:
    download<1?[ListBulletIcon,"В очереди",""]:[CheckIcon,"Скачана",""];
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs tabular-nums text-gray-400">{Icon&&<span tabIndex={0} role="img" aria-label={`${label} ${value}`.trim()} title={label} className={cx("inline-flex items-center gap-1",marked&&"text-rose-300")}><Icon className={iconClass}/>{value}</span>}</span>;
}

export function ReleaseDownloadLibrary({jobs,library,context,volumes,device,online,busy,managed,canDelete,canPrepare,focusTitle,removals,onMark,onHover,onMap,onMove,onAction,onQueue,renderAccess}:Props) {
  const [showAll,setShowAll]=useState<Set<string>>(new Set());
  const ids=downloadTitleIds(jobs,library);
  return <section className="space-y-3" aria-label="Библиотека">
    <header className="flex items-center justify-between gap-2"><h2 className="font-semibold">Библиотека</h2>{jobs.some(j=>j.speed>0)&&<span className="text-xs tabular-nums text-accent-300">↓ {bytes(jobs.reduce((sum,j)=>sum+j.speed,0))}/с</span>}</header>
    {ids.map(id=>{
      const batch=jobs.filter(job=>job.title===id&&job.state!=="cancelled");
      const linked=new Set(batch.flatMap(job=>job.files.map(file=>file.libraryId)));
      const loose=library.filter(file=>file.title===id&&!linked.has(file.id));
      const title=context[id]?.name||batch[0]?.titleName||loose[0]?.titleName||`Тайтл ${id}`;
      const planned=batch.flatMap(job=>job.files.filter(file=>file.selected));
      const total=planned.reduce((sum,file)=>sum+file.bytes,0);
      const storedBytes=planned.reduce((sum,file)=>sum+fileSize(file),0)+loose.reduce((sum,file)=>sum+file.bytes+file.preparedBytes,0);
      return <details key={id} open={focusTitle===id||batch.some(job=>job.state==="selecting")||undefined} onMouseEnter={()=>onHover(id)} onMouseLeave={()=>onHover(null)} className="group/title rounded-xl bg-gray-800/45 ring-1 ring-gray-700/70">
        <summary className="flex min-w-0 cursor-pointer list-none items-center gap-3 p-3 focus-visible:outline-2 focus-visible:outline-accent-300">
          {context[id]?.cover&&<div className="h-12 w-9 shrink-0 overflow-hidden rounded bg-gray-800">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={context[id].cover!} alt="" className="size-full object-cover"/></div>}
          <div className="min-w-0 flex-1"><h3 className="truncate font-semibold" title={title}>{title}</h3><span className="text-xs text-gray-400">Раздачи · {batch.length}</span></div>
          <div className="hidden w-28 sm:block"><DownloadProgress download={planned.reduce((sum,file)=>sum+Math.min(file.downloaded,file.bytes),0)/Math.max(1,total)} prepare={planned.reduce((sum,file)=>sum+file.bytes*(file.prepareState==="ready"?1:file.prepareProgress||0),0)/Math.max(1,total)} label={title}/></div>
          <span className="shrink-0 text-xs tabular-nums text-gray-400">{bytes(storedBytes)}</span>
          <Link href={`/anime/${id}`} aria-label={`Открыть страницу «${title}»`} title="Открыть страницу тайтла"
            onClick={event => event.stopPropagation()} className="grid size-8 shrink-0 place-items-center rounded-md text-gray-400 hover:bg-gray-700 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-accent-300">
            <ArrowTopRightOnSquareIcon className="size-4" />
          </Link>
          <ChevronDownIcon className="size-4 shrink-0 text-gray-400 group-open/title:rotate-180"/>
        </summary>
        <div className="divide-y divide-gray-700/70 px-3">{batch.map(job=>{
          const disk=volumes.find(volume=>volume.targetId===job.storageId);
          const removable=releaseRemoval(job);
          const selected=removals.some(item=>item.key===job.id);
          const files=job.files.filter(file=>file.video||file.selected).map(file=>({file,ep:job.mapping?.find(entry=>entry.index===file.index)?.episode??(job.mapping?.length&&!file.selected?null:file.episode)})).sort((a,b)=>(a.ep??10001)-(b.ep??10001)||a.file.index-b.file.index);
          const visible=showAll.has(job.id)?files:files.filter(({file},index)=>file.selected||index<6);
          const blocked=busy||!online||releaseBusy(job)||disk?.online===false;
          const canMove=managed&&disk&&volumes.some(volume=>volume.targetId&&volume.targetId!==disk.targetId&&volume.online!==false)&&job.files.some(file=>file.selected)&&job.files.filter(file=>file.selected).every(file=>file.downloaded>=file.bytes&&file.libraryId);
          return <section key={job.id} aria-label={job.releaseName} className="space-y-2 py-3">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="min-w-0 flex-1 basis-52 space-y-1"><h4 title={job.releaseName} className="line-clamp-2 break-words text-sm font-medium">{job.releaseName}</h4>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-400">{[...(job.release?.audio??[]),...(job.release?.voices??[]),job.release?.quality].filter(Boolean).map(tag=><span key={tag} className="max-w-40 truncate rounded bg-gray-700/75 px-1.5 py-0.5">{tag}</span>)}{job.release?.size!==undefined&&<span>{bytes(job.release.size)}</span>}{job.release?.seeders!==undefined&&<span title="Раздающих">{job.release.seeders} раздают</span>}{disk&&<span className="inline-flex max-w-36 items-center gap-1 truncate rounded bg-gray-700/75 px-1.5 py-0.5" title={disk.label}><FolderIcon className="size-3 shrink-0"/><span className="truncate">{stored(disk)}</span></span>}</div>
              </div>
              <div className="flex flex-wrap items-center">
                {["downloading","verifying","paused","error"].includes(job.state)&&<DownloadIcon label={job.state==="paused"||job.state==="error"?"Продолжить":"Поставить на паузу"} disabled={blocked||selected} onClick={()=>onAction(job.state==="paused"||job.state==="error"?"resume":"pause",{job:job.id})}>{job.state==="paused"||job.state==="error"?<PlayIcon className={iconClass}/>:<PauseIcon className={iconClass}/>}</DownloadIcon>}
                <DownloadIcon label="Номера серий" disabled={blocked||selected} onClick={()=>onMap(job)}><ListBulletIcon className={iconClass}/></DownloadIcon>
                {managed&&<DownloadIcon label={job.protected?"Снять защиту от автоудаления":"Защитить от автоудаления"} disabled={busy||!online||selected} pressed={job.protected||false} onClick={()=>onAction("protect-release",{job:job.id,enabled:!job.protected})}><ShieldCheckIcon className={iconClass}/></DownloadIcon>}
                <DownloadIcon label="Перенести раздачу" disabled={blocked||selected||!canMove} onClick={()=>onMove(job)}><FolderArrowDownIcon className={iconClass}/></DownloadIcon>
                <DownloadIcon label={selected?"Отменить удаление раздачи":"Удалить раздачу"} disabled={blocked||!canDelete} pressed={selected} onClick={()=>onMark(removable)}><TrashIcon className={iconClass}/></DownloadIcon>
              </div>
            </header>
            <div className="divide-y divide-gray-700/60 rounded-lg bg-gray-900/65">{visible.map(({file,ep})=>{
              const key=`${job.id}:${file.index}`,marked=selected||removals.some(item=>item.key===key);
              const download=Math.min(1,file.downloaded/Math.max(1,file.bytes)),prepare=file.prepareState==="ready"?1:file.prepareProgress||0;
              const item={key,target:job.storageId,title:id,bytes:removalBytes(file),count:removalCount(file),action:"remove-episode",body:{job:job.id,index:file.index}};
              return <div key={file.index} className={cx("grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 px-2 sm:grid-cols-[6rem_minmax(2rem,1fr)_5rem_4rem_auto] sm:gap-x-3",marked&&"bg-rose-500/10")}>
                {ep&&file.prepareState==="ready"&&online?<Link className="text-sm hover:text-accent-300" href={`/anime/${id}/watch/${ep}?device=${device}&release=${job.id}&play=1`}>Серия {ep}</Link>:<span title={file.name} className="truncate text-sm">{ep?`Серия ${ep}`:"Без номера"}</span>}
                <div className="col-span-2 row-start-2 pb-2 sm:col-span-1 sm:row-start-auto sm:pb-0"><DownloadProgress download={download} prepare={prepare} label={ep?`Серия ${ep}`:file.name}/></div>
                <EpisodeState job={job} file={file} download={download} prepare={prepare} marked={marked}/>
                <span className="row-start-2 justify-self-end pb-2 text-xs tabular-nums text-gray-400 sm:row-start-auto sm:pb-0">{bytes(file.bytes)}</span>
                <div className="col-start-3 row-start-1 flex min-h-9 min-w-9 justify-end sm:col-start-5">
                  {file.selected&&(file.downloaded>0||file.libraryId)?<>
                    {canPrepare&&download>=1&&file.libraryId&&!["ready","preparing"].includes(file.prepareState||"")&&<DownloadIcon label="Подготовить серию" disabled={blocked||marked} onClick={()=>onAction("prepare-episode",item.body)}><Hourglass/></DownloadIcon>}
                    <DownloadIcon label={marked?"Отменить удаление серии":`Удалить серию ${ep??""}`.trim()} disabled={blocked||selected||!canDelete} pressed={marked} onClick={()=>onMark(item)}><TrashIcon className={iconClass}/></DownloadIcon>
                  </>:ep&&<DownloadIcon label={file.selected?"Убрать из очереди":"Добавить в очередь"} disabled={blocked||selected} onClick={()=>onQueue(job,file,ep)}>{file.selected?<MinusIcon className={iconClass}/>:<PlusIcon className={iconClass}/>}</DownloadIcon>}
                </div>
              </div>;
            })}</div>
            {(visible.length<files.length||showAll.has(job.id))&&<Button size="sm" variant="ghost" onClick={()=>setShowAll(previous=>{const next=new Set(previous);next.has(job.id)?next.delete(job.id):next.add(job.id);return next;})}>{showAll.has(job.id)?"Свернуть серии":`Ещё ${files.length-visible.length} вне очереди`}</Button>}
            {job.error&&<p role="status" className="text-xs text-amber-300">{job.error}</p>}
          </section>;
        })}
        {loose.map(file=><div key={file.id} className="flex items-center justify-between gap-2 py-2 text-sm"><span>Серия {file.ep} · Локальная библиотека</span><span className="text-xs text-gray-400">{bytes(file.bytes)}</span><DownloadIcon label="Удалить подготовленную копию" disabled={busy||!online||!canDelete||file.inUse} onClick={()=>onMark({key:file.id,title:id,bytes:file.preparedBytes,count:Number(file.preparedBytes>0),action:"remove-episode",body:{library:file.id}})}><TrashIcon className={iconClass}/></DownloadIcon></div>)}
        {(loose.some(file=>file.state==="ready")||planned.some(file=>file.prepareState==="ready"))&&renderAccess(id)}
        </div>
      </details>;
    })}
  </section>;
}
