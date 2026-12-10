"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDownIcon, PauseIcon, PlayIcon, PlusIcon, TrashIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { bytes, type DownloadJob, type ReleaseDetails } from "./DownloadInventory";
import { TorrentSeriesSelection } from "./TorrentSeriesSelection";
import { Button, cx } from "./ui";

export type Release = ReleaseDetails & { id: string; title: string; infoHash?: string | null };
export type DownloadAction = (action: string, body?: Record<string, unknown>, options?: {quiet?: boolean}) => Promise<{id?:string;releases?:Release[];warning?:string|null} | false | undefined>;
type Command = {id:string;kind:string;state:string;result:{job?:string;bytes?:number;error?:string}};
type Option = {id:string;label:string;value:string};
type View =
  | {mode:"saved"; selected?:string|null}
  | {mode:"search"}
  | {mode:"inspect"; command:string};

const iconButton = "grid size-9 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-gray-700 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-40";
const languageNames: Record<string,string> = { RU:"Русский", JP:"Японский", EN:"Английский" };
const releaseSize = (value:number) => value >= 1024**3
  ? `${new Intl.NumberFormat("ru",{maximumFractionDigits:2}).format(value/1024**3)} ГБ`
  : bytes(value);

function Chips({label, emptyLabel, options, chosen, onChange, onCustom}: {
  label:string; emptyLabel:string; options:Option[]; chosen:string[]; onChange:(ids:string[])=>void; onCustom?:(name:string)=>void;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const [custom,setCustom] = useState("");
  function closeOutside(e:PointerEvent) {
    if (details.current?.open && !details.current.contains(e.target as Node)) details.current.open = false;
  }
  useEffect(() => {
    document.addEventListener("pointerdown",closeOutside);
    return () => document.removeEventListener("pointerdown",closeOutside);
  }, []);
  const selected = options.filter(o=>chosen.includes(o.id));
  return <details ref={details} className="min-w-0" onKeyDown={e=>{if(e.key==="Escape"&&details.current?.open){e.stopPropagation();details.current.open=false;details.current.querySelector("summary")?.focus();}}}>
    <summary className="grid min-h-14 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-lg bg-gray-800 px-2.5 py-2 text-xs hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300 [&::-webkit-details-marker]:hidden">
      <span className="truncate text-gray-300">{label}</span>
      <ChevronDownIcon aria-hidden="true" className="size-3.5 text-gray-400" />
      <span className="col-span-2 flex min-w-0 items-center gap-1">
        {selected.length?selected.slice(0,3).map(o=><span key={o.id} title={o.value} className="min-w-0 max-w-24 truncate rounded bg-accent-400/15 px-1.5 py-0.5 text-accent-300">{o.label}</span>):<span className="truncate text-gray-400">{emptyLabel}</span>}
        {selected.length>3&&<span className="shrink-0 text-gray-400" title={selected.slice(3).map(o=>o.value).join(", ")}>+{selected.length-3}</span>}
      </span>
    </summary>
    <div className="absolute inset-x-0 top-full z-30 mt-1 min-w-0 rounded-lg bg-gray-800 p-1.5 shadow-xl ring-1 ring-gray-700">
      <fieldset aria-label={label} className="max-h-52 overflow-auto">
        {options.map(o=><label key={o.id} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-xs hover:bg-gray-700">
          <input type="checkbox" className="shrink-0 accent-accent-400" checked={chosen.includes(o.id)} onChange={()=>onChange(chosen.includes(o.id)?chosen.filter(id=>id!==o.id):[...chosen,o.id])} />
          <span className="min-w-0 break-words">{o.label!==o.value&&<><span className="mr-1 font-medium text-accent-300">{o.label}</span>{" "}</>}{o.value}</span>
        </label>)}
      </fieldset>
      {onCustom&&<form className="p-1" onSubmit={e=>{e.preventDefault();if(custom.trim().length>=2){onCustom(custom.trim());setCustom("");}}}>
        <input aria-label="Добавить название" placeholder="Своё название ↵" maxLength={150} value={custom} onChange={e=>setCustom(e.target.value)} className="h-9 w-full rounded-md bg-gray-900 px-2 text-xs focus-visible:outline-2 focus-visible:outline-accent-300"/>
      </form>}
    </div>
  </details>;
}

function ReleaseCardText({name, release, expanded=false, footer}: {name:string;release?:ReleaseDetails;expanded?:boolean;footer:ReactNode}) {
  return <div className="min-w-0 space-y-1.5">
    <div className="flex min-h-5 flex-wrap items-center gap-1.5">
      {(release?.audio?.length?release.audio:["—"]).map(l=><span key={l} title={languageNames[l]??"Язык не указан"} className="rounded bg-accent-400/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent-300">{l}</span>)}
      {[...new Set([...(release?.voices??[]),release?.quality,release?.source].filter(Boolean))].map(v=><span key={v} className="max-w-40 truncate rounded bg-gray-700/70 px-1.5 py-0.5 text-[11px] text-gray-300" title={v??undefined}>{v}</span>)}
    </div>
    <p title={name} className={cx("break-words text-sm font-medium leading-5",!expanded&&"line-clamp-2 min-h-10")}>{name}</p>
    <div className="flex flex-wrap gap-x-1.5 text-xs tabular-nums text-gray-400">{footer}</div>
  </div>;
}

function Stats({size,seeders}: {size:string;seeders?:number}) {
  return <><span>{size}</span>{seeders !== undefined && <span title="По последним данным индексатора">· {seeders} раздают</span>}</>;
}

function RemoveRelease({job,quote,busy,onClose,onRemove}: {job:DownloadJob;quote:Command|undefined;busy:boolean;onClose:()=>void;onRemove:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const element=dialog.current;
    const trigger=document.activeElement;
    element?.showModal();
    return ()=>{element?.close();if(trigger instanceof HTMLElement&&trigger.isConnected)trigger.focus();};
  },[]);
  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}} aria-labelledby="release-remove-title" className="m-auto w-[min(calc(100%-2rem),28rem)] max-w-none overflow-visible rounded-2xl bg-gray-900 text-gray-100 shadow-xl ring-1 ring-gray-700 backdrop:bg-black/65">
    <div className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2"><h3 id="release-remove-title" className="font-semibold">Удалить раздачу?</h3><button autoFocus type="button" aria-label="Закрыть" onClick={onClose} className={iconButton}><XMarkIcon className="size-4"/></button></div>
      <ReleaseCardText name={job.releaseName} release={job.release} expanded footer={quote?.state==="error"?quote.result.error:<Stats size={typeof quote?.result.bytes==="number"?`Освободится ${releaseSize(quote.result.bytes)}`:"Считаем размер файлов…"} seeders={job.release?.seeders}/>}/>
      <div className="flex justify-end pt-1"><button type="button" disabled={busy||typeof quote?.result.bytes!=="number"} onClick={onRemove} className="min-h-10 rounded-lg bg-rose-400/15 px-3 text-sm font-semibold text-rose-300 hover:bg-rose-400/25 focus-visible:outline-2 focus-visible:outline-rose-300 disabled:opacity-40">Удалить с файлами</button></div>
    </div>
  </dialog>;
}

export function ReleaseSource({jobs, commands, aliases, title, titleName, knownEpisodes, episode, ready, active, onActive, onWatch, roomMode=false, online, busy, supported, canExtend, call}: {
  jobs:DownloadJob[];commands:Command[];aliases:Option[];title:number;titleName:string;knownEpisodes:number;episode?:number;ready?:boolean;
  active:string;onActive:(id:string)=>void;onWatch?:()=>void;roomMode?:boolean;online:boolean;busy:boolean;supported:boolean;canExtend:boolean;call:DownloadAction;
}) {
  const [view,setView]=useState<View>({mode:"saved"});
  const [selectionCommand,setSelectionCommand]=useState<{id:string;origin:View}|null>(null);
  const [removing,setRemoving]=useState<{job:DownloadJob;quote:string}|null>(null);
  const [custom,setCustom]=useState<Option[]>([]);
  const [enabledAliases,setEnabledAliases]=useState<string[]|null>(null);
  const [languages,setLanguages]=useState<string[]>([]);
  const [includeUnseeded,setIncludeUnseeded]=useState(false);
  const [releases,setReleases]=useState<Release[]>([]);
  const [warning,setWarning]=useState("");
  const [searching,setSearching]=useState(false);
  const [retry,setRetry]=useState(0);
  const [actionCommand,setActionCommand]=useState("");
  const [offlineEpisodes,setOfflineEpisodes]=useState<number[]>(episode?[episode]:[]);
  const lastSearch=useRef("");
  const lastPrefetch=useRef("");
  const latestCall=useRef(call); latestCall.current=call;
  const saved=jobs.filter(j=>j.files.some(f=>f.selected)&&j.state!=="cancelled");
  const activeJob=view.mode==="saved"?saved.find(j=>j.id===(view.selected===undefined?active:view.selected)):undefined;
  const inspect=commands.find(c=>view.mode==="inspect"&&c.id===view.command);
  const inspected=jobs.find(j=>j.id===inspect?.result.job);
  const saving=commands.find(c=>c.id===selectionCommand?.id);
  const actionResult=commands.find(c=>c.id===actionCommand);
  const edited=inspected??activeJob;
  const showSearch=view.mode==="search"||(view.mode==="saved"&&!saved.length);
  const options=[...aliases,...custom];
  const selectedAliases=enabledAliases??aliases.map(a=>a.id);
  const query=JSON.stringify([...new Set(options.filter(o=>selectedAliases.includes(o.id)).map(o=>o.value))]);

  useEffect(()=>{
    if (!showSearch) return;
    const names=JSON.parse(query) as string[];
    if(!names.length){setReleases([]);setWarning("");lastSearch.current="";return;}
    if(lastSearch.current===query||busy)return;
    const timer=setTimeout(()=>{
      lastSearch.current=query;
      setSearching(true);setWarning("");
      void latestCall.current("search",{query:names[0],queries:names.slice(1,4),seasonAware:true},{quiet:true}).then(result=>{
        setReleases(result?result.releases??[]:[]);
        setWarning(result?result.warning||(!result.releases?.length?"Раздачи не найдены.":""):"Поиск не завершился.");
      }).finally(()=>setSearching(false));
    },250);
    return ()=>clearTimeout(timer);
  },[showSearch,query,busy,retry]);
  useEffect(()=>{
    if(saving?.state!=="done")return;
    if(selectionCommand?.origin!==view){setSelectionCommand(null);return;}
    const job=jobs.find(j=>j.id===saving.result.job);
    if(!job)return;
    if(view.mode==="inspect"&&job.files.some(f=>f.selected)){
      setView({mode:"saved",selected:job.id});
      if(active!==job.id)onActive(job.id);
    }else if(view.mode==="inspect"&&job.mapping?.length&&active!==job.id)onActive(job.id);
    setSelectionCommand(null);
  },[saving?.state,jobs,onActive,saving?.result.job,selectionCommand,view,active]);
  useEffect(()=>{
    if(actionResult?.kind==="remove-release"&&actionResult.state==="done"&&actionResult.result.job===active)onActive("");
  },[actionResult?.kind,actionResult?.state,actionResult?.result.job,active,onActive]);
  const toggleRelease=(id:string)=>{
    const selected=activeJob?.id===id?null:id;
    setView({mode:"saved",selected});
    if((selected??"")!==active)onActive(selected??"");
  };
  const matching=releases.filter(r=>!languages.length||r.audio?.some(l=>languages.includes(l)));
  const unseeded=matching.filter(r=>r.seeders===0).length;
  const shown=includeUnseeded?matching:matching.filter(r=>r.seeders!==0);
  const working=busy||saving?.state==="queued"||commands.some(c=>c.state==="queued"&&c.kind==="configure-release");
  const next=episode===undefined?undefined:activeJob?.mapping?.find(f=>f.episode===episode+1);
  const canPrefetch=Boolean(!roomMode&&supported&&online&&ready&&activeJob?.prefetch&&next&&(!knownEpisodes||next.episode<=knownEpisodes)&&
    !["paused","error","cancelled"].includes(activeJob.state)&&!activeJob.files.some(f=>f.index===next.index&&f.selected));
  useEffect(()=>{
    if(!canPrefetch){lastPrefetch.current="";return;}
    const key=`${activeJob?.id}:${episode}`;
    if(working||searching||lastPrefetch.current===key)return;
    lastPrefetch.current=key;
    void latestCall.current("prefetch-release",{job:activeJob?.id,episode},{quiet:true});
  },[canPrefetch,activeJob?.id,episode,working,searching]);
  const chooseRelease=async(r:Release)=>{
    const pending:View={mode:"inspect",command:""};
    if(online)setView(pending);
    const result=await call("inspect",{release:r.id,title,titleName,...(!online?{episodes:offlineEpisodes}:{})},{quiet:online});
    if(online)setView(current=>current!==pending?current:result&&result.id?{mode:"inspect",command:result.id}:{mode:"search"});
  };
  const applyAction=async(action:string,job:string)=>{
    const result=await call(action,{job},{quiet:true});
    if(result&&result.id)setActionCommand(result.id);
    return result;
  };
  const editor=edited&&<TorrentSeriesSelection key={edited.id} job={edited} busy={working||!online||(!supported&&edited.state!=="selecting"&&!canExtend)} episodeCount={knownEpisodes||undefined} preferredEpisode={episode}
    start={async(selections,configuration)=>{
      const result=supported&&configuration
        ?await call("configure-release",{job:edited.id,...configuration},{quiet:true})
        :await call(edited.state==="selecting"?"start":"extend",{job:edited.id,selections},{quiet:true});
      if(result&&result.id)setSelectionCommand({id:result.id,origin:view});
    }} management={supported}/>;
  return <div className="min-w-0 space-y-3">
    {!!saved.length&&<section aria-label="Добавленные раздачи" className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-gray-400">
        <h3>Добавленные</h3><span className="tabular-nums">{saved.length}</span>
      </div>
      {saved.map(j=>{
        const selected=j.id===activeJob?.id;
        const paused=j.state==="paused"||j.state==="error";
        const downloading=j.files.some(f=>f.selected&&!f.libraryId&&f.downloaded<f.bytes);
        return <div key={j.id} className="min-w-0 border-b border-gray-700/60 pb-2 last:border-b-0">
          <div className={cx("flex items-center gap-1 rounded-xl p-2.5",selected?"bg-accent-400/10 ring-1 ring-inset ring-accent-400/50":"hover:bg-gray-800/55")}>
            <button type="button" aria-pressed={selected} aria-expanded={selected} onClick={()=>toggleRelease(j.id)} className="block min-w-0 flex-1 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-accent-300">
              <ReleaseCardText name={j.releaseName} release={j.release} footer={<Stats size={bytes(j.release?.size??j.files.reduce((n,f)=>n+f.bytes,0))} seeders={j.release?.seeders}/>}/>
            </button>
            <div className="-mr-1 flex items-center">
              {downloading&&<button type="button" className={iconButton} disabled={working||!online||actionResult?.state==="queued"} title={paused?"Продолжить загрузку":"Приостановить загрузку"} aria-label={paused?"Продолжить загрузку":"Приостановить загрузку"} onClick={()=>void applyAction(paused?"resume":"pause",j.id)}>{paused?<PlayIcon className="size-4"/>:<PauseIcon className="size-4"/>}</button>}
              <button type="button" className={iconButton} disabled={working||!online||!supported} title={supported?"Удалить раздачу":"Обновите desktop, чтобы удалить раздачу"} aria-label="Удалить раздачу" onClick={async()=>{const result=await call("quote-release",{job:j.id},{quiet:true});if(result&&result.id)setRemoving({job:j,quote:result.id});}}><TrashIcon className="size-4"/></button>
            </div>
          </div>
          {selected&&editor&&<div className="px-2.5 pb-1 pt-2">{editor}{ready&&onWatch&&<Button size="sm" className="mt-2 w-full" onClick={onWatch}>{roomMode ? "Выбрать для комнаты" : `Смотреть серию ${episode}`}</Button>}</div>}
        </div>;
      })}
      {view.mode==="saved"&&<button type="button" onClick={()=>setView({mode:"search"})} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-sm text-gray-300 hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300"><PlusIcon className="size-4"/>Добавить раздачу</button>}
    </section>}
    {view.mode==="inspect"&&<div className="space-y-2">
      <button type="button" disabled={working} className="min-h-9 rounded-md px-1 text-xs text-gray-300 hover:text-accent-300 focus-visible:outline-2 focus-visible:outline-accent-300" onClick={()=>setView({mode:"search"})}>← К результатам</button>
      {inspect?.state==="error"?<p role="alert" className="text-sm text-rose-300">{inspect.result.error}</p>:inspected?editor:<p role="status" className="text-sm text-gray-400">Получаем список файлов…</p>}
    </div>}
    {saving?.state==="error"&&<p role="alert" className="text-sm text-rose-300">{saving.result.error}</p>}
    {actionResult?.state==="error"&&<p role="alert" className="text-sm text-rose-300">{actionResult.result.error}</p>}
    {showSearch&&<>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Найти раздачу</h3>
        {!!saved.length&&<Button size="sm" variant="ghost" onClick={()=>setView({mode:"saved",selected:null})}>Назад</Button>}
      </div>
      <div className="@container">
        <div className="relative grid grid-cols-1 gap-2 @min-[23rem]:grid-cols-2">
          <Chips label="Озвучка" emptyLabel="Любая" options={Object.entries(languageNames).map(([id,value])=>({id,label:id,value}))} chosen={languages} onChange={setLanguages}/>
          <Chips label="Названия для поиска" emptyLabel="Выберите название" options={options} chosen={selectedAliases} onChange={setEnabledAliases} onCustom={value=>{const match=options.find(o=>o.value.toLowerCase()===value.toLowerCase());const id=match?.id??value;if(!match)setCustom(items=>[...items,{id,label:value,value}]);setEnabledAliases([...new Set([...selectedAliases,id])]);}}/>
        </div>
      </div>
      <div className="min-h-4">{searching?<p role="status" className="text-xs text-gray-400">Ищем раздачи…</p>:warning?<p role="status" className="text-xs text-gray-400">{warning} <button type="button" className="underline hover:text-gray-100" onClick={()=>{lastSearch.current="";setRetry(x=>x+1);}}>Повторить</button></p>:null}</div>
      {!searching&&unseeded>0&&<label className="flex min-h-9 w-fit cursor-pointer items-center gap-2 text-xs text-gray-300">
        <input type="checkbox" checked={includeUnseeded} onChange={e=>setIncludeUnseeded(e.target.checked)} className="accent-accent-400"/>
        Показать без раздающих ({unseeded})
      </label>}
      {!searching&&releases.length>0&&!shown.length&&<p className="text-xs text-gray-400">{matching.length?"Нет раздач с активными раздающими.":"Нет раздач с выбранной озвучкой."}</p>}
      {!online&&(knownEpisodes?<div className="space-y-2"><p className="text-xs text-gray-300">Серии для загрузки после подключения</p><div className="flex flex-wrap gap-1">{Array.from({length:Math.min(knownEpisodes,500)},(_,i)=>i+1).map(n=><button key={n} type="button" aria-pressed={offlineEpisodes.includes(n)} className="size-9 rounded-lg bg-gray-900 text-xs aria-pressed:ring-1 aria-pressed:ring-accent-300" onClick={()=>setOfflineEpisodes(old=>old.includes(n)?old.filter(x=>x!==n):[...old,n])}>{n}</button>)}</div></div>:<p className="text-xs text-gray-400">Подключите компьютер для выбора файлов раздачи.</p>)}
      <div role="region" aria-label="Найденные раздачи" tabIndex={0} className="max-h-[min(60dvh,36rem)] space-y-2 overflow-auto overscroll-contain p-px focus-visible:outline-2 focus-visible:outline-accent-300">
        {shown.map(r=><button type="button" key={r.id} disabled={working||(!online&&!offlineEpisodes.length)} onClick={()=>void chooseRelease(r)} className="block w-full min-w-0 rounded-xl bg-gray-800/55 p-2.5 text-left ring-1 ring-gray-700/65 hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-60">
          <ReleaseCardText name={r.title} release={r} footer={<Stats size={bytes(r.size)} seeders={r.seeders}/>}/>
        </button>)}
      </div>
    </>}
    {removing&&<RemoveRelease job={removing.job} quote={commands.find(c=>c.id===removing.quote)} busy={working} onClose={()=>setRemoving(null)} onRemove={async()=>{if(await applyAction("remove-release",removing.job.id))setRemoving(null);}}/>}
  </div>;
}
