"use client";
import Link from "next/link";
import { CircleStackIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import { cx } from "./ui";

export type DownloadFile={index:number;name:string;relativePath?:string;bytes:number;video:boolean;episode:number|null;selected:boolean;downloaded:number;libraryId?:string;preparedBytes?:number;removalBytes?:number;removalCount?:number;deleteAt?:number;inUse?:boolean;prepareState?:string;prepareProgress:number;error?:string};
export type ReleaseDetails={size:number;seeders?:number;indexer?:string;audio?:string[];voices?:string[];quality?:string|null;source?:string|null};
export type DownloadJob={id:string;infoHash?:string;title:number;titleName:string;releaseName:string;state:string;error?:string;files:DownloadFile[];speed:number;createdAt?:number;peers?:number;storageId?:string;release?:ReleaseDetails;mapping?:{index:number;episode:number}[];prefetch?:boolean;protected?:boolean};
export type LibraryFile={id:string;title:number;titleName:string;ep:number;bytes:number;preparedBytes:number;state:string;progress:number;inUse:boolean};
export type StorageVolume={id:string;targetId?:string;label:string;total:number;free:number;mediaBytes:number;online?:boolean;default?:boolean;folderName?:string;driveLetter?:string;canDisconnect?:boolean;titles:{id:number;name:string;bytes:number}[]};
export type AvailableVolume={id:string;label:string;total:number;free:number;online:boolean;registered?:string};
export type Storage={available?:AvailableVolume[];scanError?:string|null;at?:number;error?:string;recoveryError?:string;move?:{titles:number[];phase:string;copied:number;total:number};volumes:StorageVolume[]};
type Person={id:number;name:string;hidden:boolean;watched:number[];baseline:number;completed:boolean};
export type DownloadContext={episodes?:number|null;name:string;cover:string|null;status:string|null;groups:{id:number;name:string}[];people:Person[]};
export const bytes=(n:number)=>n>=1024**3?`${(n/1024**3).toFixed(1)} ГБ`:n>0&&n<1024**2?`${Math.ceil(n/1024)} КБ`:`${Math.round(n/1024**2)} МБ`;
const seriesLabel=(n:number)=>`${n} ${n%100>=11&&n%100<=14?"серий":n%10===1?"серия":n%10>=2&&n%10<=4?"серии":"серий"}`;
const colors=["bg-accent-400","bg-sky-400","bg-teal-400","bg-amber-400","bg-rose-400"];
const fraction=(n:number)=>Math.max(0,Math.min(1,n||0));

export const downloadTitleIds=(jobs:DownloadJob[],library:LibraryFile[])=>[...new Set([...jobs.filter(j=>j.state!=="cancelled").map(j=>j.title),...library.map(f=>f.title)])];
export function StoragePanel({storage,online,context={},titleOrder=[],activeTitle=null,selectedVolume,onVolumeChange,onAdd,canAdd=false}:{storage?:Storage|null;online:boolean;context?:Record<number,DownloadContext>;titleOrder?:number[];activeTitle?:number|null;selectedVolume?:string;onVolumeChange?:(id:string)=>void;onAdd?:()=>void;canAdd?:boolean}) {
  const [hover,setHover]=useState<number|null>(null),[volume,setVolume]=useState("");
  const active=hover??activeTitle;
  if(!storage)return <p className="text-sm text-gray-400">Сводка дисков появится после подключения устройства.</p>;
  if(storage.error)return <p role="status" className="text-sm text-amber-300">{storage.error}. Сводка обновится при следующем подключении.</p>;
  const selected=storage.volumes.find(v=>v.id===(selectedVolume??volume))??storage.volumes.find(v=>v.default)??storage.volumes[0];
  return <div className="space-y-4" aria-label="Место на диске"><div className="flex flex-wrap items-center gap-2">{storage.volumes.map(v=><button key={v.id} aria-pressed={selected?.id===v.id} onClick={()=>{setVolume(v.id);onVolumeChange?.(v.id);}} className={cx("flex min-h-14 min-w-32 flex-1 items-center gap-3 rounded-xl px-4 py-2 text-left ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-accent-300",selected?.id===v.id?"bg-gray-800 ring-accent-400":"bg-gray-800/30 ring-gray-700 hover:bg-gray-800")}><CircleStackIcon className="h-5 w-5 shrink-0 text-gray-400"/><span className="min-w-0"><span className="block truncate text-sm font-medium">{v.label}{v.default&&<span className="ml-2 text-xs font-normal text-gray-400">Основной</span>}</span><span className="block text-xs tabular-nums text-gray-400">{v.online===false?"Диск отключён":`${bytes(v.free)} свободно из ${bytes(v.total)}`}</span></span></button>)}{onAdd&&<button type="button" disabled={!canAdd} onClick={onAdd} title={canAdd?"Выбрать папку на компьютере":"Подключите и обновите desktop для добавления дисков"} aria-label="Подключить диск" className="grid h-14 w-12 shrink-0 place-items-center rounded-xl text-gray-400 ring-1 ring-gray-700 hover:bg-gray-800 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-35"><PlusIcon className="h-5 w-5"/></button>}</div>{selected&&(()=>{
    const v=selected,other=Math.max(0,v.total-v.free-v.mediaBytes);
    const titles=[...v.titles].sort((a,b)=>{const rank=(id:number)=>titleOrder.includes(id)?titleOrder.indexOf(id):titleOrder.length+v.titles.findIndex(t=>t.id===id);return rank(a.id)-rank(b.id);});
    return <section className="space-y-3 rounded-xl bg-gray-800/50 p-4">{v.online===false?<p className="text-sm text-gray-400">Подключите диск, чтобы открыть файлы или переместить сюда сезон.</p>:<><div className="flex h-3 overflow-hidden rounded-full bg-gray-900" role="img" aria-label={`${v.label}: аниме ${bytes(v.mediaBytes)}, другие файлы ${bytes(other)}, свободно ${bytes(v.free)}`}><span title={`Другие файлы: ${bytes(other)}`} className="bg-gray-600" style={{width:`${fraction(other/v.total)*100}%`}}/>{titles.map((t,i)=><span key={t.id} onMouseEnter={()=>setHover(t.id)} onMouseLeave={()=>setHover(null)} title={`${context[t.id]?.name||t.name}: ${bytes(t.bytes)}`} className={cx(colors[i%colors.length],"transition-[opacity,filter] duration-150 motion-reduce:transition-none",active!==null&&active!==t.id?"opacity-30":active===t.id?"brightness-125":"")} style={{width:`${fraction(t.bytes/v.total)*100}%`}}/>)}</div><div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-300">{titles.map((t,i)=><Link key={t.id} onMouseEnter={()=>setHover(t.id)} onMouseLeave={()=>setHover(null)} onFocus={()=>setHover(t.id)} onBlur={()=>setHover(null)} href={t.id>0?`/anime/${t.id}`:"/downloads"} className="inline-flex max-w-full items-center gap-2 hover:text-white"><span className={cx("h-2 w-2 shrink-0 rounded-full",colors[i%colors.length])}/><span className="truncate">{context[t.id]?.name||t.name}</span><span className="shrink-0 tabular-nums text-gray-400">{bytes(t.bytes)}</span></Link>)}<span>Другие файлы · {bytes(other)}</span></div></>}{!online&&storage.at&&<p className="text-xs text-gray-400">Последние данные: {new Date(storage.at).toLocaleString("ru-RU")}</p>}</section>;
  })()}</div>;
}

export function DownloadProgress({download,prepare,label}:{download:number;prepare:number;label:string}) {
  const d=fraction(download),p=fraction(prepare),description=`${label}: скачивание ${Math.round(d*100)}%, подготовка ${Math.round(p*100)}%`;
  return <div role="progressbar" title={description} aria-label={description} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(d*80+p*20)} className="flex h-1.5 overflow-hidden rounded-full bg-gray-700"><div className="w-4/5"><div className="h-full bg-accent-400 transition-[width] duration-300 motion-reduce:transition-none" style={{width:`${d*100}%`}}/></div><div className="w-1/5"><div className="h-full bg-emerald-400 transition-[width] duration-300 motion-reduce:transition-none" style={{width:`${p*100}%`}}/></div></div>;
}


