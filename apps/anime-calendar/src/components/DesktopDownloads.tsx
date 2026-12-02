"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ComputerDesktopIcon, MagnifyingGlassIcon, ArrowPathIcon } from "@heroicons/react/24/outline";
import { api, useAnime } from "@/lib/client";
import { TorrentSeriesSelection } from "./TorrentSeriesSelection";
import { StorageConnectDialog } from "./StorageConnectDialog";
import { useCurrentDesktop } from "./CurrentDesktopDevice";
import { useConfirm } from "./Dialogs";
import { StorageMoveDialog } from "./StorageMoveDialog";
import { Button, ErrorBox, MENU_ITEM_CLASS, cx } from "./ui";
import { DownloadInventory, StoragePanel, downloadTitleIds, type DownloadJob, type LibraryFile, type Storage, type DownloadContext } from "./DownloadInventory";

type Device = { id: string; label: string; online: boolean; revoked: number };
type Job = DownloadJob;
type Data = { library:LibraryFile[]; storage:Storage|null; capabilities:string[]; context:Record<number,DownloadContext>; jobs: Job[]; updatedAt: number | null; rooms: {id:number;name:string}[]; grants:{list_id:number;anilist_id:number}[]; commands: { id: string; kind: string; state: string; result: { job?: string; error?: string } }[] };
type Release = { id: string; title: string; size: number; seeders: number; indexer: string; audio?: string[]; subtitles?: string[]; voices?: string[]; quality?: string | null; source?: string | null; complete?: boolean; score?: number; reasons?: string[] };
const size = (v: number) => `${(v / 1024 ** 3).toFixed(1)} ГБ`;

export function DesktopDownloadLink({ id, name, menu = false }: { id: number; name: string; menu?: boolean }) {
  return <Link href={`/downloads?title=${id}&name=${encodeURIComponent(name)}`} role={menu ? "menuitem" : undefined} className={menu ? MENU_ITEM_CLASS : "inline-flex min-h-9 items-center gap-2 rounded-lg bg-gray-800 px-3 text-sm text-gray-200 hover:bg-gray-700"}><ComputerDesktopIcon className="h-4 w-4" />Скачать на устройство</Link>;
}

export function DesktopDownloads({ title, titleName = "", episodeCount, watchEpisode, onReady, compact=false, onWatchStage }: { title?: number; titleName?: string; episodeCount?: number; compact?:boolean; onWatchStage?:(s:{phase:"source"|"download"|"prepare"|"watch";progress?:number})=>void; watchEpisode?:number; onReady?:(device:string)=>void }) {
  const anime = useAnime(title || 0);
  const knownEpisodes = episodeCount ?? anime.data?.episodes ?? 0;
  const devices = useQuery({ queryKey: ["desktop-devices"], queryFn: () => api<Device[]>("/api/desktop/devices"), refetchInterval: 5000 });
  const available = devices.data?.filter(d => !d.revoked) ?? [];
  const [chosen, choose] = useState("");
  const currentDevice=useCurrentDesktop();
  useEffect(()=>{if(currentDevice.data?.active&&currentDevice.data.id)choose(currentDevice.data.id);else if(currentDevice.data&&!new URLSearchParams(location.search).has('device'))choose('local-unlinked');},[currentDevice.data?.id,currentDevice.data?.active]);
  const [volume,setVolume]=useState("");
  const [selectedTitles,setSelectedTitles]=useState<Set<number>>(new Set());
  const [moveOpen,setMoveOpen]=useState(false);
  const [connectOpen,setConnectOpen]=useState(false);
  const confirm=useConfirm();
  useEffect(() => { const remembered = new URLSearchParams(window.location.search).get("device") || sessionStorage.getItem("home-theater-device"); if (remembered) choose(remembered); }, []);
  const device = available.find(d => d.id === chosen) ?? (currentDevice.desktop ? currentDevice.data?.active ? available.find(d=>d.id===currentDevice.data.id) : undefined : available[0]);
  const data = useQuery({ queryKey: ["desktop-downloads", device?.id], enabled: !!device, queryFn: () => api<Data>(`/api/desktop/downloads?device=${device!.id}`), refetchInterval: 2500 });
  const storage=data.data?.storage;
  const selectedVolume=storage?.volumes.find(v=>v.id===volume)??storage?.volumes.find(v=>v.default)??storage?.volumes[0];
  const hasVolumes=data.data?.capabilities?.includes("storage-volumes-v1")??false;
  useEffect(()=>{setSelectedTitles(new Set());setVolume("");setMoveOpen(false);setConnectOpen(false);},[device?.id]);
  const watchFile=data.data?.jobs.filter(j=>j.title===title).flatMap(j=>j.files).find(f=>f.selected&&f.episode===watchEpisode);
  const phase=watchFile?watchFile.prepareState==="ready"?"watch":watchFile.downloaded>=watchFile.bytes?"prepare":"download":"source";
  const stageProgress=watchFile?phase==="download"?watchFile.downloaded/Math.max(1,watchFile.bytes):watchFile.prepareProgress:undefined;
  useEffect(()=>{onWatchStage?.({phase:device?.online?phase:"source",progress:stageProgress});},[phase,stageProgress,onWatchStage,watchEpisode,title,device?.online]);
  const [query, setQuery] = useState(titleName), [releases, setReleases] = useState<Release[]>([]), [warning, setWarning] = useState("");
  const [editQuery, setEditQuery] = useState(false);
  const [audioFilter, setAudioFilter] = useState("");
  const [subtitleFilter, setSubtitleFilter] = useState("");
  const [qualityFilter, setQualityFilter] = useState("");
  const [sort, setSort] = useState("preferred");
  const shownReleases = releases.filter(r =>
    (!audioFilter || r.audio?.includes(audioFilter)) &&
    (!subtitleFilter || r.subtitles?.includes(subtitleFilter)) &&
    (!qualityFilter || r.quality === qualityFilter)
  ).sort((a, b) => sort === "seeders" ? b.seeders - a.seeders : sort === "size" ? a.size - b.size : 0);
  const autoSearch = useRef("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const callInFlight = useRef(false);
  const scope = `${title}:${device?.id}`;
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const [pickedRelease, setPickedRelease] = useState<Release | null>(null);
  const [inspectCommand, setInspectCommand] = useState("");
  const [savedJob, setSavedJob] = useState("");
  const [selectionHidden, setSelectionHidden] = useState(false);
  useEffect(() => { setSavedJob(""); setPickedRelease(null); setInspectCommand(""); setSelectionHidden(false); }, [title, device?.id]);
  const [offlineEpisodes, setOfflineEpisodes] = useState<number[]>([watchEpisode || 1]);
  const [watchRequested, setWatchRequested] = useState(false);
  useEffect(()=>{setOfflineEpisodes([watchEpisode||1]);setWatchRequested(false);},[watchEpisode,title]);
  useEffect(() => {
    if (watchRequested && device?.online && data.data?.jobs.some(j => j.title === title && j.files.some(f => f.selected && f.episode === watchEpisode && f.prepareState === "ready"))) {
      setWatchRequested(false); onReady?.(device.id);
    }
  }, [watchRequested, device, data.data, title, watchEpisode, onReady]);
  useEffect(() => { setQuery(titleName); setReleases([]); setWarning(""); setError(""); }, [titleName, device?.id]);
  const call = async (action: string, body: Record<string, unknown> = {}) => {
    if (!device || callInFlight.current) return;
    callInFlight.current = true;
    setBusy(true); setError(""); if (action === "search") { setWarning(""); setReleases([]); } setMessage(action === "inspect" ? "Получаем список файлов раздачи…" : "");
    try {
      const result = await api<{ releases?: Release[]; queries?: string[]; warning?: string; id?: string }>("/api/desktop/downloads", { method: "POST", json: { action, device: device.id,...(action === "search" ? { title } : {}),...(["start","inspect"].includes(action)&&selectedVolume?.targetId?{target:selectedVolume.targetId}:{}), ...body } });
      if (activeScope.current !== scope) return false;
      if (action === "inspect") { setInspectCommand(result.id || ""); setSelectionHidden(false); }
      if (watchEpisode && (action === "start" || action === "extend" || (action === "inspect" && !device.online))) setWatchRequested(true);
      if (action === "search") { setReleases(result.releases || []); if (result.queries?.length) setQuery(result.queries.join("\n")); setWarning(result.warning || (result.releases?.length ? "" : "Раздачи не найдены. Попробуйте другое название.")); }
      else { setMessage(action === "grant" ? "Доступ комнаты обновлён." : device.online ? "Задание передано устройству. Прогресс появится ниже." : "Задание сохранено. Оно начнётся, когда приложение на компьютере подключится."); await data.refetch(); }
      return true;
    } catch (e) { if (activeScope.current === scope) setError((e as Error).message); return false; } finally { callInFlight.current = false; setBusy(false); }
  };
  useEffect(() => {
    const key = `${title}:${device?.id}`;
    if (!title || !titleName || !device || busy || autoSearch.current === key || watchFile?.prepareState === "ready") return;
    autoSearch.current = key;
    setEditQuery(false);
    void call("search", { query: titleName, automatic: true });
  }, [title, titleName, device?.id, busy]);
  const [activeTitle,setActiveTitle]=useState<number|null>(null);
  const allJobs=data.data?.jobs??[];
  const jobs=allJobs.filter(j=>(!title||j.title===title)&&(!selectedVolume?.targetId||!j.storageId||j.storageId===selectedVolume.targetId));
  const inspectedId = data.data?.commands.find(c => c.id === inspectCommand)?.result?.job;
  const canExtend = data.data?.capabilities?.includes("extend-download-v1");
  const savedReleases = jobs.filter(j => j.state !== "cancelled");
  const selectingJob = title && !selectionHidden ? savedReleases.find(j =>
    savedJob ? j.id === savedJob : inspectedId ? j.id === inspectedId : pickedRelease ? j.releaseName === pickedRelease.title : j.state === "selecting"
  ) : undefined;
  const selectionPanel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (selectingJob) selectionPanel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [selectingJob?.id]);
  const library=(data.data?.library??[]).filter(f=>!selectedVolume||jobs.some(j=>j.title===f.title)||selectedVolume.titles.some(t=>t.id===f.title));
  const canMove=(id:number)=>{
    const batch=allJobs.filter(j=>j.title===id&&j.files.some(f=>f.selected)),count=data.data?.context[id]?.episodes;
    const files=batch.flatMap(j=>j.files.filter(f=>f.selected));
    return !!count&&batch.length>0&&batch.every(j=>!!j.storageId&&!["selecting","downloading","verifying","preparing"].includes(j.state))&&Array.from({length:count},(_,i)=>i+1).every(n=>files.some(f=>f.episode===n&&f.downloaded>=f.bytes&&!!f.libraryId))&&files.every(f=>f.downloaded>=f.bytes&&!!f.libraryId&&!f.inUse&&!["preparing","moving","error"].includes(f.prepareState||""));
  };
  const selectedIds=[...selectedTitles].filter(canMove);
  const moveBytes=(storage?.volumes??[]).flatMap(v=>v.titles).filter(t=>selectedIds.includes(t.id)).reduce((n,t)=>n+t.bytes,0);
  const moving=storage?.move;

  const pending = data.data?.commands.filter(c => c.state === "queued") ?? [];
  return <section className="space-y-5" aria-label="Загрузки на устройства">
    <div className="flex flex-wrap items-start justify-between gap-4"><div hidden={compact}>{title&&<h2 className="text-xl font-semibold">{titleName}</h2>}</div>{(device||currentDevice.desktop||available.length>0) && <label className="flex min-w-0 max-w-full flex-col gap-1 text-sm"><span className="text-gray-400">Устройство</span><select className="max-w-full rounded-lg bg-gray-800 px-3 py-2 ring-1 ring-gray-600" value={device?.id||"local-unlinked"} onChange={e => { choose(e.target.value); setWatchRequested(false); sessionStorage.setItem("home-theater-device", e.target.value); }}>{currentDevice.desktop&&!currentDevice.data?.active&&<option value="local-unlinked">Этот компьютер · не привязано</option>}{available.map(d => <option key={d.id} value={d.id}>{d.label}{d.id===currentDevice.data?.id?" · этот компьютер":""} · {d.online ? "подключён" : "не в сети"}</option>)}</select></label>}</div>
    {devices.isPending && <p role="status" className="text-sm text-gray-400">Загружаем устройства…</p>}
    {(devices.error || data.error || error) && <ErrorBox error={error || devices.error || data.error} />}
    {!devices.isPending && !device && <div className="rounded-xl bg-gray-800/50 p-5"><h3 className="font-medium">Подключите домашний компьютер</h3><p className="mt-2 text-sm text-gray-400">{currentDevice.desktop?"Подключите этот компьютер к аккаунту кнопкой «Подключить» над страницей. Для другого компьютера выберите его в списке устройств.":"Откройте desktop-приложение и привяжите его к своему аккаунту. После этого устройство появится здесь."}</p><Link href="/devices" className="mt-3 inline-block text-sm text-indigo-300">Настройки аккаунта и устройств</Link></div>}
    {device && <>
      {!device.online && <p className="rounded-lg bg-gray-800/50 p-3 text-sm text-gray-300">Компьютер не в сети. Можно оставить задание; для загрузки приложение должно быть запущено.</p>}
      {!compact&&<StoragePanel activeTitle={activeTitle} titleOrder={downloadTitleIds(jobs,data.data?.library??[])} context={data.data?.context} storage={storage} online={device.online} selectedVolume={selectedVolume?.id} onVolumeChange={id=>{setVolume(id);setSelectedTitles(new Set());}} canAdd={hasVolumes&&device.online&&!busy} onAdd={()=>data.data?.capabilities.includes("storage-discovery-v1")?setConnectOpen(true):void call("storage-add")}/>}
      {!compact&&selectedVolume?.folderName&&<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400"><span>Папка медиатеки: {selectedVolume.folderName}</span><button disabled={busy||!device.online||!selectedVolume.canDisconnect} title={selectedVolume.canDisconnect?"Файлы не удаляются; пустую медиатеку можно подключить заново с другой папкой":"Папка закреплена, пока медиатека непустая"} onClick={async()=>{if(await confirm({title:"Отключить пустую медиатеку?",text:"Файлы не удаляются. После отключения можно выбрать другую папку на этом томе.",confirm:"Отключить"}))await call("storage-disconnect",{target:selectedVolume.targetId});}} className="min-h-9 rounded px-2 hover:bg-gray-800 hover:text-gray-100 disabled:opacity-35">Отключить</button></div>}
      {!compact&&hasVolumes&&selectedVolume?.targetId&&!selectedVolume.default&&<button disabled={busy||!device.online||selectedVolume.online===false} onClick={()=>void call("storage-default",{target:selectedVolume.targetId})} className="min-h-9 rounded text-xs text-gray-400 hover:text-gray-100 disabled:opacity-35">Сохранять новые загрузки на этот диск</button>}
      {!compact&&!!data.data&&!hasVolumes&&<p className="text-xs text-gray-400">Для подключения дисков и переноса сезонов обновите desktop до 0.5.0-rc.8.</p>}
      {storage?.recoveryError&&<div role="alert" className="space-y-2 text-sm text-amber-300"><p>{storage.recoveryError}</p><Button size="sm" disabled={busy||!device.online} onClick={()=>void call("storage-recover")}>Повторить восстановление</Button></div>}
      {moving&&<div role="status" className="space-y-2 rounded-xl bg-gray-800/50 p-4"><p className="text-sm">Перенос на другой диск · {Math.round(moving.copied/Math.max(1,moving.total)*100)}%</p><progress value={moving.copied} max={Math.max(1,moving.total)} className="h-1.5 w-full accent-accent-400"/><p className="text-xs text-gray-400">{Math.round(moving.copied/1024**2)} из {Math.round(moving.total/1024**2)} МБ · копируем и проверяем файлы</p></div>}
      {title && <div className="space-y-3">
        {!!savedReleases.length && <section aria-label="Добавленные раздачи" className="space-y-1">
          <h3 className="text-sm font-medium">Добавленные раздачи</h3>
          {savedReleases.map(j => <button key={j.id} type="button" aria-expanded={j.id === selectingJob?.id} onClick={() => {setPickedRelease(null);setInspectCommand("");setSavedJob(j.id);setSelectionHidden(false);}} className="w-full break-words rounded-lg px-2 py-2 text-left text-xs text-gray-300 hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300">{j.releaseName}<span className="mt-1 block text-gray-400">{j.files.filter(f => f.prepareState === "ready").length} готово · {j.files.filter(f => f.selected).length} выбрано</span></button>)}
        </section>}
        <div className="flex items-center justify-between gap-2"><p role="status" className="text-sm text-gray-300">{busy ? "Ищем раздачи…" : releases.length ? `Найдено: ${releases.length}` : "Поиск раздач"}</p><button type="button" onClick={() => setEditQuery(v => !v)} className="min-h-11 rounded-lg px-2 text-xs text-gray-400 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-300">{editQuery ? "Скрыть запрос" : "Изменить запрос"}</button></div>
        {editQuery ? <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); const [first, ...queries] = query.split("\n").map(q => q.trim()).filter(Boolean); if (first) void call("search", { query: first, queries }); }}><textarea rows={Math.min(4, Math.max(1, query.split("\n").length))} aria-label="Запросы поиска, по одному на строку" value={query} onChange={e => setQuery(e.target.value)} className="min-h-11 min-w-0 flex-1 py-3 rounded-lg bg-gray-800 px-3 text-sm ring-1 ring-gray-600 focus-visible:outline-2 focus-visible:outline-accent-300" placeholder="По одному запросу на строку" /><button type="submit" aria-label="Найти раздачи" title="Найти раздачи" disabled={busy || query.trim().length < 2} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-gray-700 text-gray-200 hover:bg-gray-600 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-40">{busy ? <ArrowPathIcon className="h-5 w-5 animate-spin motion-reduce:animate-none"/> : <MagnifyingGlassIcon className="h-5 w-5"/>}</button></form> : <button type="button" disabled={busy} onClick={() => void call("search", { query: titleName, automatic: true })} className="flex min-h-11 items-center gap-2 rounded-lg text-sm text-gray-400 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-40"><ArrowPathIcon className={`h-4 w-4 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`}/>Повторить поиск</button>}
        {!device.online && <div><h3 className="text-sm font-medium">Какие серии скачать после подключения</h3>{!knownEpisodes && <p className="mt-2 text-sm text-gray-400">Количество серий пока неизвестно. Сначала подключите устройство, чтобы выбрать файлы раздачи.</p>}<div className="mt-2 flex flex-wrap gap-2">{Array.from({ length: Math.min(knownEpisodes, 500) }, (_, i) => i + 1).map(n => <button key={n} aria-pressed={offlineEpisodes.includes(n)} onClick={() => setOfflineEpisodes(v => v.includes(n) ? v.filter(e => e !== n) : [...v, n])} className={cx("min-h-11 min-w-11 rounded-lg px-2 text-sm", offlineEpisodes.includes(n) ? "tone-accent solid" : "bg-gray-800 hover:bg-gray-700")}>{n}</button>)}</div><p className="mt-2 text-xs text-gray-400">Номера будут сверены с файлами раздачи. Если соответствие неоднозначно, потребуется ваше уточнение.</p></div>}
        {warning && <p className="text-sm text-amber-300">{warning}</p>}
        {!!releases.length && !selectingJob && <div className="grid grid-cols-2 gap-2">
          {([
            ["Озвучка", audioFilter, setAudioFilter, releases.flatMap(r => r.audio ?? [])],
            ["Субтитры", subtitleFilter, setSubtitleFilter, releases.flatMap(r => r.subtitles ?? [])],
            ["Качество", qualityFilter, setQualityFilter, releases.flatMap(r => r.quality ? [r.quality] : [])],
          ] as const).map(([label, value, setValue, options]) => <label key={label} className="min-w-0 text-xs text-gray-300">{label}<select aria-label={label} value={value} onChange={e => setValue(e.target.value)} className="mt-1 h-9 w-full rounded-md bg-gray-800 px-2 text-sm"><option value="">Любые</option>{[...new Set(options)].map(option => <option key={option}>{option}</option>)}</select></label>)}
          <label className="min-w-0 text-xs text-gray-300">Порядок<select aria-label="Порядок" value={sort} onChange={e => setSort(e.target.value)} className="mt-1 h-9 w-full rounded-md bg-gray-800 px-2 text-sm"><option value="preferred">По предпочтениям</option><option value="seeders">По раздающим</option><option value="size">По размеру</option></select></label>
          {!shownReleases.length && <p className="col-span-2 text-sm text-gray-300">По этим фильтрам ничего не найдено.</p>}
        </div>}
        {(selectingJob || (pickedRelease && (busy || pending.some(c => c.kind === "inspect")))) && <div ref={selectionPanel} className="min-w-0 space-y-3">
          <Button size="sm" variant="ghost" disabled={busy || pending.some(c => c.kind === "inspect")} onClick={() => { setSelectionHidden(true); setSavedJob(""); setPickedRelease(null); setInspectCommand(""); }}>К списку раздач</Button>
          {selectingJob && selectingJob.state !== "selecting" && !canExtend && <p className="text-xs text-gray-400">Обновите desktop, чтобы добавить серии к раздаче.</p>}
          {selectingJob ? <TorrentSeriesSelection key={selectingJob.id} job={selectingJob} busy={busy || !device.online || (selectingJob.state !== "selecting" && !canExtend) || pending.some(c => ["start", "extend"].includes(c.kind))} episodeCount={knownEpisodes || undefined} preferredEpisode={watchEpisode} start={selections => void call(selectingJob.state === "selecting" ? "start" : "extend", { job: selectingJob.id, selections })}/> : <p role="status" className="text-sm text-gray-300">Получаем список файлов «{pickedRelease?.title}»…</p>}
        </div>}
        {!selectingJob && !pending.some(c => c.kind === "inspect") && <div role="region" aria-label="Найденные раздачи" tabIndex={compact ? 0 : undefined} className={cx("divide-y divide-gray-700/60", compact && "max-h-[min(60dvh,36rem)] overflow-y-auto overscroll-contain pr-1 focus-visible:outline-2 focus-visible:outline-accent-300")}>{shownReleases.map(r => <div key={r.id} className="flex flex-wrap items-center gap-3 py-4"><div className="min-w-0 flex-1 basis-64"><h3 className="break-words text-sm font-medium">{r.title}</h3>
          <p className="mt-1 text-xs text-gray-300">Озвучка {r.audio?.join(", ") || "не указана"}{r.voices?.length ? ` · ${r.voices.join(", ")}` : ""}</p>
          {!!r.subtitles?.length && <p className="text-xs text-gray-300">Субтитры {r.subtitles.join(", ")}</p>}
          {(r.quality || r.source || r.complete) && <p className="text-xs text-gray-300">{[r.quality, r.source, r.complete && "Весь сезон по описанию"].filter(Boolean).join(" · ")}</p>}
          {!!r.reasons?.length && <details className="mt-1 text-xs text-gray-400"><summary className="cursor-pointer">Почему выше в выдаче</summary><p>{r.reasons.join(" · ")}</p></details>}<p className="mt-1 text-xs text-gray-400">{size(r.size)} · раздают {r.seeders} · {r.indexer}</p></div><Button size="sm" disabled={busy || (!device.online && (!knownEpisodes || !offlineEpisodes.length))} onClick={async () => { setSavedJob(""); setPickedRelease(r); setInspectCommand(""); setSelectionHidden(false); if (!await call("inspect", { release: r.id, title, titleName, ...(!device.online ? { episodes: offlineEpisodes } : {}) })) setPickedRelease(null); }}>{device.online ? "Выбрать серии" : "Поставить в очередь"}</Button></div>)}</div>}
      </div>}

      {compact&&watchFile?.prepareState==="ready"&&<Button variant="primary" disabled={!device.online} onClick={()=>onReady?.(device.id)}>Смотреть серию {watchEpisode}</Button>}
      {compact&&jobs.filter(j=>["paused","error"].includes(j.state)&&j.files.some(f=>f.selected&&f.episode===watchEpisode)).map(j=><div key={j.id} className="space-y-2"><p className="text-sm text-gray-400">{j.error||"Загрузка приостановлена"}</p><Button size="sm" disabled={busy} onClick={()=>{setWatchRequested(true);void call("resume",{job:j.id});}}>Продолжить загрузку</Button></div>)}
      {compact&&watchFile?.error&&<ErrorBox error={watchFile.error}/>}
      {message && <p role="status" className="text-sm text-indigo-300">{message}</p>}
      {!!pending.length && <p role="status" className="text-sm text-gray-400">{device.online ? "Устройство обрабатывает задания" : "Ожидают подключения"}: {pending.length}</p>}
      {!!data.data?.commands.some(c => c.state === "error") && <details className="text-sm text-gray-400"><summary className="cursor-pointer py-2 focus-visible:outline-accent-400">Ошибки прошлых заданий</summary><div className="mt-2 space-y-2">{data.data.commands.filter(c => c.state === "error").slice(0, 3).map(c => <ErrorBox key={c.id} error={c.result.error || "Действие не выполнено"} />)}</div></details>}
      {!title && !jobs.length && !library.length && !pending.length && <p className="text-sm text-gray-400">На этом диске пока нет загрузок. Откройте тайтл и выберите «Скачать на устройство».</p>}
      <div hidden={compact}>
      <DownloadInventory onActiveTitle={setActiveTitle} storage={data.data?.storage} jobs={jobs} library={library} selectedTitles={selectedTitles} onSelectTitle={!compact&&hasVolumes?id=>setSelectedTitles(old=>{const next=new Set(old);next.has(id)?next.delete(id):next.add(id);return next;}):undefined} canMoveTitle={canMove} context={data.data?.context??{}} device={device} canDelete={data.data?.capabilities?.includes("episode-delete-v1")??false} busy={busy||pending.some(c=>["remove-episode","prepare-episode","move-titles"].includes(c.kind))} focusTitle={title}
        remove={async body=>{await call("remove-episode",body);}} prepareEpisode={async body=>{await call("prepare-episode",body);}} canPrepare={data.data?.capabilities.includes("episode-prepare-v1")}
        renderJob={j=><><div className="flex flex-wrap items-center justify-between gap-3"><p className="min-w-0 flex-1 break-words text-xs text-gray-400">{j.releaseName}{device.online&&j.speed>0?` · ${(j.speed/1e6).toFixed(1)} МБ/с`:""}{j.state==="paused"?" · приостановлено":""}</p><div className="flex flex-wrap gap-2">{["downloading","verifying"].includes(j.state)&&<Button size="sm" disabled={busy} onClick={()=>void call("pause",{job:j.id})}>Пауза</Button>}{["paused","error"].includes(j.state)&&<Button size="sm" disabled={busy} onClick={()=>void call("resume",{job:j.id})}>Продолжить</Button>}{["selecting","downloading","verifying","paused","error"].includes(j.state)&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>void call("cancel",{job:j.id})}>Отменить загрузку</Button>}</div></div>{j.error&&<ErrorBox error={j.error}/ >}{j.state==="selecting"&&j.id!==selectingJob?.id&&<TorrentSeriesSelection job={j} busy={busy} episodeCount={knownEpisodes||data.data?.context[j.title]?.episodes||undefined} start={selections=>void call("start",{job:j.id,selections})}/>}</>}
        renderAccess={id=>!!data.data?.rooms?.length&&<details><summary className="cursor-pointer py-2 text-sm text-gray-300">Доступ для совместного просмотра</summary><div className="mt-2 space-y-2">{data.data.rooms.map(room=><label key={room.id} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={data.data!.grants.some(g=>g.list_id===room.id&&g.anilist_id===id)} onChange={e=>void call("grant",{title:id,room:room.id,enabled:e.target.checked})}/>{room.name}<Link href={`/groups/${room.id}`} className="ml-auto text-accent-300">В комнату</Link></label>)}</div></details>}/>
      </div>
      {!!selectedIds.length&&!compact&&<div className="sticky bottom-20 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-800 p-3 shadow-lg sm:bottom-4"><span className="text-sm">Выбрано сезонов: {selectedIds.length}</span><div className="flex gap-2"><Button size="sm" variant="ghost" onClick={()=>setSelectedTitles(new Set())}>Сбросить</Button><Button size="sm" disabled={busy||!device.online||!!moving||pending.some(c=>c.kind==="move-titles")} onClick={()=>setMoveOpen(true)}>Переместить</Button></div></div>}
      {connectOpen&&<StorageConnectDialog volumes={storage?.available??[]} error={storage?.scanError} busy={busy} onClose={()=>setConnectOpen(false)} onRefresh={()=>void call("storage-scan")} onChoose={v=>{if(v.registered){const known=storage?.volumes.find(d=>d.targetId===v.registered);if(known)setVolume(known.id);setConnectOpen(false);}else{setConnectOpen(false);void call("storage-add",{volume:v.id});}}}/>}
      {moveOpen&&<StorageMoveDialog volumes={(storage?.volumes??[]).filter(v=>v.targetId&&v.targetId!==selectedVolume?.targetId)} titles={selectedIds.map(id=>data.data?.context[id]?.name||`Тайтл ${id}`)} needed={moveBytes} busy={busy} onClose={()=>setMoveOpen(false)} onMove={async target=>{if(await call("move-titles",{target,titles:selectedIds})){setMoveOpen(false);setSelectedTitles(new Set());}}}/>}
    </>}
  </section>;
}
