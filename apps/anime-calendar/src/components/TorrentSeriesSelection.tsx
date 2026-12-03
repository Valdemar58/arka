"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowDownTrayIcon, ChevronDownIcon, ChevronLeftIcon, FolderIcon } from "@heroicons/react/24/outline";
import { Button, cx } from "./ui";
import { bytes, type DownloadFile, type DownloadJob } from "./DownloadInventory";
import { initialTorrentGroup, missingTorrentFolders, numberedFilename, torrentGroups, validTorrentSelection } from "@/lib/torrent-series";

type Entry = {index:number;episode:number};
type Configuration = {mapping:Entry[];selections:number[];prefetch:boolean};

export function TorrentSeriesSelection({job,busy,start,episodeCount,preferredEpisode,management=false,mappingOnly=false}: {
  job:DownloadJob;busy:boolean;episodeCount?:number;preferredEpisode?:number;management?:boolean;mappingOnly?:boolean;
  start:(selections:Entry[],configuration?:Configuration)=>void;
}) {
  const groups=useMemo(()=>torrentGroups(job.files),[job.files]);
  const extending=job.state!=="selecting";
  const main=groups.find(g=>!g.kind&&g.files.some(f=>f.selected||job.mapping?.some(s=>s.index===f.index)));
  const regular=groups.filter(g=>!g.kind);
  const [groupId,setGroupId]=useState(main?.id??groups.find(g=>g.files.some(f=>f.selected))?.id??(management&&regular.length===1?regular[0].id:initialTorrentGroup(groups)));
  const group=groups.find(g=>g.id===groupId);
  const files=group?[...group.files,...(management&&episodeCount&&!group.kind?groups.filter(g=>g.kind&&(g.season===null||g.season===group.season)).flatMap(g=>g.files):[])]:[];
  const primary=new Set(group?.files.map(f=>f.index));
  const inferred=(f:DownloadFile)=>{
    const stored=job.mapping?.find(s=>s.index===f.index)?.episode;
    if(stored||f.selected)return String(stored??f.episode??"");
    if(job.mapping?.some(s=>primary.has(s.index)))return "";
    if(!primary.has(f.index))return "";
    const n=f.episode??(!group?.kind?numberedFilename(f.name):null)??(group?.files.length===1&&episodeCount===1?1:null);
    return n&&(!episodeCount||n<=episodeCount)?String(n):"";
  };
  const initialSelection=()=>{
    if(extending)return job.files.filter(f=>f.selected).map(f=>f.index);
    const candidates=files.filter(f=>Number(inferred(f))>0);
    if(preferredEpisode){
      const matches=candidates.filter(f=>Number(inferred(f))===preferredEpisode);
      return matches.length===1?[matches[0].index]:[];
    }
    return management?[]:candidates.map(f=>f.index);
  };
  const [picked,setPicked]=useState<number[]>(initialSelection);
  const [overrides,setOverrides]=useState<Record<number,string>>({});
  const [mappingExpanded,setMappingExpanded]=useState<boolean|null>(null);
  const [regex,setRegex]=useState("");
  const [mappingSaved,setMappingSaved]=useState(false);
  const [prefetch,setPrefetch]=useState(job.prefetch??false);
  const [confirmed,setConfirmed]=useState(false);
  const anchor=useRef<number|null>(null);
  const drag=useRef<{anchor:number;baseline:number[];selecting:boolean}|null>(null);
  const mouseHandled=useRef(false);
  const savedKey=JSON.stringify(job.files.filter(f=>f.selected).map(f=>[f.index,f.episode]));
  useEffect(()=>{
    if(extending)setPicked(job.files.filter(f=>f.selected).map(f=>f.index));
  },[savedKey,extending]);
  useEffect(()=>{
    if(!extending&&group&&!group.kind&&preferredEpisode){
      const indices=group.files.filter(f=>(f.episode??numberedFilename(f.name))===preferredEpisode).map(f=>f.index);
      if(indices.length===1)setPicked(indices);
    }
  },[groupId]); // Set the default again only when a different season is chosen.
  useEffect(()=>{
    if(management)return;
    try{setOverrides(JSON.parse(localStorage.getItem(`home-theater:episode-numbers:${job.id}`)??"{}"));}catch{}
  },[job.id,management]);
  useEffect(()=>{
    const reset=()=>{drag.current=null;mouseHandled.current=false;};
    window.addEventListener("blur",reset);
    return ()=>window.removeEventListener("blur",reset);
  },[]);
  let matcher:RegExp|null=null;
  if(regex){try{matcher=new RegExp(regex,"du");}catch{}}
  const parsed=files.map(f=>{
    const match=matcher?.exec(f.name);
    const span=match?.indices?.groups?.ep??match?.indices?.[1]??match?.indices?.[0];
    const capture=span?f.name.slice(...span):"";
    const immutable=Boolean(f.selected&&(!management||f.libraryId||f.downloaded>0));
    const value=immutable?String(f.episode??""):overrides[f.index]??(regex?(/^\d{1,5}$/.test(capture)?capture:""):inferred(f));
    return {f,span,value,n:Number(value),immutable};
  });
  const errors=new Set(parsed.filter(({f,n,value})=>value&&(!Number.isSafeInteger(n)||n<1||n>(management?10000:episodeCount??10000)||(!primary.has(f.index)&&!!episodeCount&&n<=episodeCount)||parsed.some(other=>other.f.index!==f.index&&other.n===n))).map(x=>x.f.index));
  const byEpisode=new Map(parsed.filter(x=>x.n>0&&!errors.has(x.f.index)).map(x=>[x.n,x]));
  const next=preferredEpisode===undefined?undefined:byEpisode.get(preferredEpisode+1);
  const protectedIndex=prefetch&&next?.f.selected?next.f.index:undefined;
  const numberSlots=Array.from({length:Math.min(episodeCount??0,2000)},(_,i)=>i+1);
  const slots=[...new Set([...numberSlots,...byEpisode.keys()])].sort((a,b)=>a-b);
  const ordered=slots.flatMap(n=>byEpisode.has(n)?[byEpisode.get(n)!]:[]);
  const baseline=job.files.filter(f=>f.selected);
  const finalPicked=ordered.filter(x=>picked.includes(x.f.index)||x.immutable||x.f.index===protectedIndex);
  const choices=finalPicked.map(x=>({index:x.f.index,episode:x.n}));
  const additions=choices.filter(s=>!baseline.some(f=>f.index===s.index));
  const total=finalPicked.reduce((sum,x)=>sum+x.f.bytes,0);
  const delta=total-baseline.reduce((sum,f)=>sum+f.bytes,0);
  const mapping=ordered.map(x=>({index:x.f.index,episode:x.n}));
  const changed=JSON.stringify(choices.map(c=>[c.index,c.episode]).sort())!==JSON.stringify(baseline.map(f=>[f.index,f.episode]).sort())||prefetch!==!!job.prefetch;
  const updateSelection=(to:number,from:number,base:number[],include:boolean)=>{
    const a=ordered.findIndex(x=>x.f.index===from),b=ordered.findIndex(x=>x.f.index===to);
    if(a<0||b<0)return;
    const values=new Set(base);
    for(const x of ordered.slice(Math.min(a,b),Math.max(a,b)+1)){
      if(x.immutable||x.f.index===protectedIndex)continue;
      if(include)values.add(x.f.index);else values.delete(x.f.index);
    }
    setPicked([...values]);
  };
  const switchGroup=(id:string)=>{setGroupId(id);setPicked([]);setMappingExpanded(null);setOverrides({});setRegex("");setConfirmed(false);setMappingSaved(false);anchor.current=null;};
  const save=(mappingOnly=false)=>{
    if(management){
      if(mappingOnly){
        setOverrides(Object.fromEntries(parsed.map(x=>[x.f.index,x.value])));
        setMappingSaved(true);
        setMappingExpanded(false);
      }
      const indices=mappingOnly?baseline.map(f=>f.index):choices.map(c=>c.index);
      if(mappingOnly&&!extending){
        start([], {mapping,selections:[],prefetch});
        return;
      }
      start(choices,{mapping,selections:indices,prefetch});
      return;
    }
    start(additions);
  };
  const unknown=parsed.some(x=>!x.value&&primary.has(x.f.index));
  const showMapping=mappingOnly||(mappingExpanded??(!mappingSaved&&unknown));
  const valid=management?(!errors.size&&(!regex||!!matcher)&&(extending?changed:choices.length>0)):validTorrentSelection(job.files,[...baseline.map(f=>({index:f.index,episode:f.episode??0})),...additions],episodeCount)&&additions.length>0;

  return <section className="min-w-0 space-y-3" aria-label="Серии раздачи">
    {missingTorrentFolders(job.files)?<p className="text-sm text-amber-300">Обновите desktop, чтобы различать файлы с одинаковым именем в разных папках.</p>:!groups.length?<p className="text-sm text-gray-400">В раздаче нет поддерживаемых видеофайлов.</p>:!group?<div className="space-y-1">
      <p className="text-sm text-gray-300">Выберите сезон</p>
      {groups.map(g=><button key={g.id} type="button" disabled={busy} onClick={()=>switchGroup(g.id)} className="flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300"><FolderIcon className="size-4 shrink-0 text-gray-400"/><span className="min-w-0 break-words">{g.label} <span className="text-xs text-gray-400">· {g.files.length} · {bytes(g.files.reduce((n,f)=>n+f.bytes,0))}</span></span></button>)}
    </div>:<>
      {groups.filter(g=>!g.kind).length>1&&!extending&&<button type="button" className="flex min-h-9 items-center gap-1 text-xs text-gray-300 hover:text-accent-300" onClick={()=>switchGroup("")}><ChevronLeftIcon className="size-4"/> {group.label}</button>}
      <div>
        {!mappingOnly&&<button type="button" className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md text-left text-xs font-medium text-gray-300 hover:text-accent-300 focus-visible:outline-2 focus-visible:outline-accent-300" aria-expanded={showMapping} onClick={()=>setMappingExpanded(!showMapping)}>Указать номера серий<ChevronDownIcon className={cx("size-3.5 transition-transform motion-reduce:transition-none",showMapping&&"rotate-180")}/></button>}
        {showMapping&&<div className="space-y-1.5 rounded-lg bg-gray-900/65 p-2">
          {management&&<input aria-label="Регулярное выражение для номера серии" aria-invalid={Boolean(regex&&!matcher)} value={regex} placeholder={'Regex · Выпуск (\\d+)'} maxLength={150} onChange={e=>{setMappingExpanded(true);setRegex(e.target.value);setOverrides({});}} className="h-9 w-full rounded-md bg-gray-800 px-2 font-mono text-xs focus-visible:outline-2 focus-visible:outline-accent-300 aria-invalid:ring-1 aria-invalid:ring-rose-400"/>}
          <div className="max-h-56 divide-y divide-gray-700/60 overflow-auto">{parsed.map(({f,span,value,immutable})=><label key={f.index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_2rem] items-center gap-1.5 py-1 text-xs">
            <span className="break-all text-gray-300">{span?<>{f.name.slice(0,span[0])}<mark className="rounded bg-accent-400/20 text-accent-300">{f.name.slice(...span)}</mark>{f.name.slice(span[1])}</>:f.name}</span>
            <input aria-label={`Номер серии: ${f.name}`} aria-invalid={errors.has(f.index)||Boolean(regex&&matcher&&!immutable&&!value)} inputMode="numeric" maxLength={5} value={value} disabled={busy||immutable} onChange={e=>{setMappingExpanded(true);const next={...overrides,[f.index]:e.target.value.replace(/\D/g,"")};setOverrides(next);if(!management)try{localStorage.setItem(`home-theater:episode-numbers:${job.id}`,JSON.stringify(next));}catch{}}} className="size-8 rounded-md bg-gray-800 text-center text-xs tabular-nums ring-1 ring-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300 aria-invalid:ring-rose-400"/>
          </label>)}</div>
          {management&&<div className="flex justify-end"><Button size="sm" disabled={busy||!!errors.size||Boolean(regex&&!matcher)} onClick={()=>save(true)}>Сохранить</Button></div>}
        </div>}
      </div>
      {!mappingOnly&&<><div className="flex select-none flex-wrap gap-1.5" aria-label="Серии выбранной группы"
        onPointerMove={e=>{const d=drag.current;if(!d||e.pointerType!=="mouse")return;if(!(e.buttons&1)){drag.current=null;return;}const target=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-torrent-file]");if(target&&e.currentTarget.contains(target))updateSelection(Number(target.dataset.torrentFile),d.anchor,d.baseline,d.selecting);}}
        onPointerUp={e=>{drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
        onPointerCancel={()=>{drag.current=null;mouseHandled.current=false;}} onLostPointerCapture={()=>{drag.current=null;}}>
        {slots.map(n=>{
          const x=byEpisode.get(n);
          if(!x)return <button key={`empty-${n}`} type="button" disabled title={`Серия ${n} · файл не назначен`} className="grid size-9 place-items-center rounded-lg bg-gray-900/70 text-xs text-gray-500">{n}</button>;
          const {f,immutable}=x;
          const selected=picked.includes(f.index)||immutable||f.index===protectedIndex;
          const percent=Math.max(0,Math.min(100,Math.floor(100*f.downloaded/Math.max(1,f.bytes))));
          const done=!!f.libraryId||percent===100;
          const partial=percent>0&&!done;
          const status=f.error?"Ошибка":f.prepareState==="ready"?"Готова":f.prepareState==="preparing"?"Готовится":done?"Скачана":partial?`${job.state==="paused"?"Пауза":"Скачивается"} · ${percent}%`:f.selected?"В очереди":selected?"Выбрана":"Не выбрана";
          return <button key={f.index} type="button" data-torrent-file={f.index} disabled={busy} aria-disabled={immutable||f.index===protectedIndex||undefined} aria-pressed={selected} title={`Серия ${n} · ${status}\n${f.name} · ${bytes(f.bytes)}`} aria-label={`Серия ${n} · ${status}`}
            onPointerDown={e=>{mouseHandled.current=false;if(e.pointerType!=="mouse"||e.button!==0||immutable||f.index===protectedIndex)return;e.preventDefault();e.currentTarget.focus();mouseHandled.current=true;const from=e.shiftKey&&anchor.current!==null?anchor.current:f.index;drag.current={anchor:from,baseline:[...picked],selecting:e.shiftKey||!selected};anchor.current=from;e.currentTarget.parentElement!.setPointerCapture(e.pointerId);updateSelection(f.index,from,picked,drag.current.selecting);}}
            onClick={e=>{if(immutable||f.index===protectedIndex)return;if(e.detail>0&&mouseHandled.current){mouseHandled.current=false;return;}updateSelection(f.index,e.shiftKey?anchor.current??f.index:f.index,picked,e.shiftKey||!selected);anchor.current=f.index;}}
            className={cx("relative isolate grid size-9 place-items-center overflow-hidden rounded-lg text-xs font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-accent-300 focus-visible:outline-offset-2",done?"bg-accent-300 text-gray-950":"bg-gray-900/85 text-gray-100",selected&&!done&&"ring-1 ring-inset ring-accent-300",!immutable&&f.index!==protectedIndex&&!done&&"hover:bg-gray-700")}>
            {n}{partial&&<span aria-hidden="true" style={{"--level":`${100-percent}%`} as CSSProperties} className={cx("release-liquid pointer-events-none absolute inset-0 grid place-items-center bg-accent-300 text-gray-950",job.state==="downloading"&&"release-liquid-active")}>{n}</span>}
          </button>;
        })}
      </div>
      {management&&!!preferredEpisode&&<label className="flex min-h-9 cursor-pointer items-center justify-between gap-2 text-xs text-gray-300">
        Подгружать следующую серию
        <input type="checkbox" role="switch" checked={prefetch} disabled={busy} onChange={e=>setPrefetch(e.target.checked)} className="peer sr-only"/>
        <span aria-hidden="true" className="relative h-5 w-9 shrink-0 rounded-full bg-gray-700 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-gray-300 after:transition-transform peer-checked:bg-accent-500 peer-checked:after:translate-x-4 peer-checked:after:bg-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-300 peer-disabled:opacity-40 motion-reduce:transition-none motion-reduce:after:transition-none"/>
      </label>}
      <p className="flex flex-wrap gap-1.5 text-xs tabular-nums text-gray-400"><span>Всего {bytes(total)}</span>{delta!==0&&<span className={delta<0?"text-rose-300":"text-emerald-300"}>{delta<0?"−":"+"}{bytes(Math.abs(delta))}</span>}</p>
      {!!group.kind&&<label className="flex gap-2 text-xs text-gray-300"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)} className="accent-accent-400"/>Использовать эту группу для тайтла</label>}
      <Button disabled={!valid||busy||Boolean(group.kind&&!confirmed)} variant="primary" className="w-full" onClick={()=>save()}><ArrowDownTrayIcon className="size-4 shrink-0"/>{extending?"Сохранить очередь":"Скачать и подготовить"}</Button></>}
    </>}
  </section>;
}
