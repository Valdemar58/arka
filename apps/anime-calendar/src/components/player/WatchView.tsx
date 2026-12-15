"use client";
import { DesktopDownloads, DownloadSourceLoading } from "../DesktopDownloads";
import { DeviceSelector, useDeviceSelection } from "../DeviceSelector";
import { usePlayerScrollSnap } from "./usePlayerScrollSnap";
import { CheckIcon, EyeIcon, EyeSlashIcon, ChevronLeftIcon, ChevronRightIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { animeFirstOptions, animeOptions, api, desktopDownloadOptions, useArchiveOpenedAnime, useEpisodeStatus, useList, useMe, usePlot, watchRoomsOptions } from "@/lib/client";
import { FORMAT_LABELS, label, STATUS_LABELS } from "@/lib/labels";
import { playable, waitText, type EpisodeStatus } from "@/lib/playback";
import type { PlayInfo } from "@/lib/player";
import { positionAt, type RoomView } from "@/lib/room";
import { displayTitle } from "@/lib/schedule";
import { useAlert } from "../Dialogs";
import { EpisodePanels, WatchStep, WatchTabs, type WatchPhase } from "./WatchExperience";
import { EpisodeAlerts } from "../EpisodeAlerts";

import { Img } from "../Img";
import { ListControl } from "../ListControl";


import { Scores } from "../Scores";
import { Badge, Button, ErrorBox, Skel, cx } from "../ui";
import { usePrepare } from "../WatchButton";
import { clock, Player, type PlayerControls, type RoomSync, type SignsState, type SubSettings } from "./Player";
import { actionDescription, actionText, RoomPanel } from "./RoomPanel";
import { PersonPreview } from "../PersonPreview";
import { useRoom } from "./useRoom";
import { WatchSidebar } from "./WatchSidebar";
import { episodeAvailability } from "@/lib/session-plan";
import { nextSessionItem } from "@/lib/session-playback";
import { SessionTransition } from "./SessionTransition";
import type { WatchHistoryData } from "../WatchHistorySettings";
import { DesktopSource, type DesktopSources } from "./DesktopSource";
import { RoomDownloadSource } from "./RoomDownloadSource";
import { ConnectionDiagnostics } from "./ConnectionDiagnostics";
import type { DesktopDiagnostics } from "@/lib/desktop-transport";

// Страница просмотра серии (по мотивам AniLib): шапка тайтла, плеер и боковая панель «Озвучка / Субтитры», лента
// серий (кадр, готовность, кэш TorrServer, «Подготовить», прогресс), под плеером — серия, сюжет, друзья, обсуждение.

// Общий с «Показать все описания» на странице тайтла (Plot.tsx)
const SPOILERS_KEY = "episodes-show-all";
const watchHeader = "grid min-h-37 grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-xl bg-gray-800/40 p-3 ring-1 ring-gray-700 sm:min-h-22 sm:grid-cols-[3rem_minmax(0,1fr)_auto]";
const watchActions = "col-span-2 flex min-h-9 items-center gap-2 sm:col-span-1";
const framePanel = "grid h-full w-full justify-center content-center-safe overflow-y-auto rounded-xl bg-gray-950 p-4 text-center";
const episodeTrack = "flex snap-x items-start gap-3 overflow-x-auto px-1 py-2 [scrollbar-width:thin]";
const episodeCard = "w-44 shrink-0 snap-start overflow-hidden rounded-lg bg-gray-800/60 ring-1";

function WatchHeaderLoading() {
  return <div className={watchHeader} aria-busy="true">
    <span className="sr-only" role="status">Загружаем данные тайтла…</span>
    <Skel className="h-16 w-12"/>
    <div className="min-w-0 space-y-1">
      <Skel className="h-6 w-3/4 max-w-72"/><Skel className="h-5 w-56"/>
    </div>
    <div className={watchActions}><Skel className="h-9 w-29"/><Skel className="size-9"/></div>
  </div>;
}
function FrameLoading() {
  return <div className={framePanel} aria-busy="true">
    <span className="sr-only" role="status">Проверяем источник серии…</span>
    <Skel className="mx-auto h-6 w-36"/>
    <Skel className="mx-auto mt-2 h-4 w-44"/>
    <Skel className="mx-auto mt-3 h-9 w-28"/>
  </div>;
}
function TrackLoading() {
  return <div className="min-h-18 rounded-xl bg-gray-800/40 px-4 py-4 ring-1 ring-gray-700" aria-busy="true">
    <Skel className="h-3.5 w-4/5"/><Skel className="mt-1.5 h-3.5 w-1/2"/>
  </div>;
}
function EpisodeStripLoading() {
  return <section className="space-y-2" aria-busy="true">
    <div className="flex h-11 items-center gap-3">
      <h2 className="text-lg font-bold">Серии</h2><Skel className="h-4 w-9"/>
      <div className="ml-auto flex gap-1">{[0, 1].map(key => <div key={key} className="grid size-11 place-items-center"><Skel className="size-4"/></div>)}</div>
    </div>
    <div className={cx(episodeTrack, "overflow-hidden")}>
      {Array.from({ length: 14 }, (_, key) => <div key={key} className={cx(episodeCard,"ring-gray-700")}>
        <Skel className="aspect-video w-full rounded-none"/>
        <div className="flex h-[22px] items-end px-2"><Skel className="h-3 w-16"/></div>
        <div className="flex h-7 items-center px-2 pb-1.5"><Skel className="h-2.5 w-24"/></div>
      </div>)}
    </div>
  </section>;
}

export function WatchView({ id: initialId, ep: initialEp }: { id: number; ep: number }) {
  const [connectionMedia, setConnectionMedia] = useState<DesktopDiagnostics | null>(null);
  const [id, setId] = useState(initialId);
  useEffect(() => setId(initialId), [initialId]);
  const router = useRouter();
  const params = useSearchParams();
  // Серия меняется на месте (адрес — history API, без новой страницы): обёртка плеера живёт дальше и остаётся
  // во весь экран при переходе на следующую серию. Назад/вперёд в браузере — Next отдаёт новый номер
  const [ep, setEp] = useState(initialEp);
  // «Сразу смотреть» — своим состоянием: новый плеер создаётся раньше, чем useSearchParams увидит ?play=1
  const [autoPlay, setAutoPlay] = useState(params.get("play") === "1");
  useEffect(() => setEp(initialEp), [initialEp]);
  const stage = useRef<HTMLDivElement>(null);
  usePlayerScrollSnap(stage);
  const showEp = useCallback((n: number, query: URLSearchParams, replace = false) => {
    setEp(n);
    setAutoPlay(query.get("play") === "1");
    const url = `/anime/${id}/watch/${n}${query.size ? `?${query}` : ""}`;
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }, [id]);
  const qc = useQueryClient();
  const [headerPainted, setHeaderPainted] = useState<number>();
  const anime = useQuery({ ...animeOptions(id), enabled: headerPainted === id });
  const header = useQuery({ ...animeFirstOptions(id), enabled: !anime.data });
  const a = anime.data ?? header.data;
  useEffect(() => {
    if (!a || headerPainted === id) return;
    let next = 0;
    const frame = requestAnimationFrame(() => { next = requestAnimationFrame(() => setHeaderPainted(id)); });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(next); };
  }, [a, headerPainted, id]);
  useArchiveOpenedAnime(a?.id);
  const metadataPending = !a && header.isPending;
  const { data: plot } = usePlot(id);
  const { data: st, isPending: episodesPending } = useEpisodeStatus(id);
  const { byId } = useList();
  const { data: me } = useMe();
  const serverEpisode = st?.episodes.find(s => s.ep === ep);
  const serverAvailable = Boolean(serverEpisode && ((serverEpisode.state === "library" && me?.serverLibrary) || (serverEpisode.state === "stream" && me?.ru.stream)));
  const entry = byId.get(id);
  const historyKey = ["watch-history",id];
  const {data:history}=useQuery({queryKey:historyKey,queryFn:()=>api<WatchHistoryData>(`/api/watch-history?title=${id}`)});
  const currentCycle=history?.cycles.find(c=>c.started_at!==null || c.baseline>0);
  const seenEpisode=(n:number)=>currentCycle ? n<=currentCycle.baseline||currentCycle.episodes.includes(n) : n<=(entry?.episodes??0);
  const watched = entry?.status === "completed" ? (a?.episodes ?? entry.episodes) : entry?.episodes ?? 0;
  const info = plot?.episodes.find((e) => e.number === ep);
  const name = a ? displayTitle(a.title) : "";
  // Комната совместного просмотра: из ссылки-приглашения (?room=) или та, где уже вошли
  const alert = useAlert();
  const urlRoom = params.get("room");
  const { data: rooms, isPending: roomsPending, refetch: refetchRooms } = useQuery(watchRoomsOptions(id));
  const mineJoined = rooms?.room?.members.find((m) => m.id === rooms.room!.me)?.status === "joined";
  const rid = urlRoom ?? (!params.get("device") && mineJoined ? rooms!.room!.id : null);
  const rm = useRoom(rid);
  const meInRoom = rm.room?.members.find((m) => m.id === rm.room!.me);
  const inRoom = Boolean(rm.room && !rm.ended && meInRoom?.status === "joined");
  const desktopSources = useQuery({ queryKey: ["desktop-source", rid, id, ep], enabled: inRoom, queryFn: () => api<DesktopSources>(`/api/desktop/stream?room=${rid}`), refetchInterval: 2000 });
  const desktopDevice = desktopSources.data?.selected;
  useEffect(() => setConnectionMedia(null), [rid, id, ep, desktopDevice]);
  const preferredFiles = desktopSources.data?.hosts.find(h => h.id === desktopDevice)?.files ?? [];
  const desktopEpisodes = new Set(preferredFiles.filter(f => desktopSources.data?.hosts.some(h => h.online && h.files.some(copy => copy.ep === f.ep && copy.preparedVersion === f.preparedVersion && copy.preparedBytes === f.preparedBytes))).map(f => f.ep));
  const personalDevice = !inRoom ? params.get("device") : null;
  const personalRelease = personalDevice ? params.get("release") : null;
  const personalDownloads = useQuery({ ...desktopDownloadOptions(personalDevice, false, id), refetchInterval: 2500 });
  const personalJobs = personalDownloads.data?.jobs.filter(j => j.title === id && (!personalRelease || j.id === personalRelease)) ?? [];
  const personalFiles = personalJobs.flatMap(j => j.files).filter(f => f.selected);
  const devices = useDeviceSelection();
  const ownHost = devices?.available.find(d => d.id === desktopDevice) ?? devices?.available.find(d => d.id === desktopSources.data?.active);
  const roomRelease = inRoom ? desktopSources.data?.release : null;
  const roomHost = roomRelease ? devices?.available.find(d => d.id === desktopDevice && d.online) : undefined;
  const roomDownloads = useQuery({ ...desktopDownloadOptions(roomHost?.id, false, id), refetchInterval: 2500 });
  const roomJob = roomDownloads.data?.jobs.find(j=>j.id===roomRelease&&j.title===id&&j.prefetch);
  const nextRoomFile = roomJob?.mapping?.find(f=>f.episode===ep+1);
  const roomPrefetchKey = roomHost&&nextRoomFile&&roomJob&&roomDownloads.data?.capabilities?.includes("release-management-v1")&&
    !["paused","error","cancelled"].includes(roomJob.state)&&roomJob.files.some(f=>f.selected&&f.episode===ep&&f.prepareState==="ready")&&
    !roomJob.files.some(f=>f.selected&&f.index===nextRoomFile.index)?`${roomHost.id}:${roomJob.id}:${ep}`:"";
  const lastRoomPrefetch=useRef("");
  useEffect(()=>{
    if(!roomPrefetchKey){lastRoomPrefetch.current="";return;}
    if(lastRoomPrefetch.current===roomPrefetchKey)return;
    lastRoomPrefetch.current=roomPrefetchKey;
    void api("/api/desktop/downloads",{method:"POST",json:{action:"prefetch-release",device:roomHost!.id,job:roomJob!.id,episode:ep}}).catch(()=>{lastRoomPrefetch.current="";});
  },[roomPrefetchKey,roomHost?.id,roomJob?.id,ep]);
  const extraNames = new Map<number,string>();
  if(a?.episodes)for(const job of personalJobs)for(const item of job.mapping??[]){
    const file=job.files.find(f=>f.index===item.index);
    if(file&&item.episode>a.episodes)extraNames.set(item.episode,file.name);
  }
  const personalFile = personalRelease ? personalFiles.find(f => f.episode === ep && f.prepareState === "ready")?.libraryId : undefined;
  const personalEpisodes = new Set([...personalFiles.filter(f => f.prepareState === "ready" && (!personalRelease || f.libraryId)).map(f => f.episode),...(!personalRelease ? personalDownloads.data?.library?.filter(f=>f.title===id&&f.state==="ready").map(f=>f.ep)??[] : [])]);
  const eps = (st?.episodes?.length?st.episodes:Array.from({length:Math.min(a?.episodes??a?.nextAiringEpisode?.episode??0,2000)},(_,i):EpisodeStatus=>({ep:i+1,state:"aired"}))).map(s => personalDevice ? (s.state !== "upcoming" && personalEpisodes.has(s.ep) ? { ...s, state: "library" as const, desktop: true } : { ...s, state: s.state === "upcoming" ? "upcoming" as const : "aired" as const }) : desktopDevice ? s.state !== "upcoming" && desktopEpisodes.has(s.ep) ? { ...s, state: "library" as const, desktop: true } : { ...s, state: s.state === "upcoming" ? "upcoming" as const : "aired" as const } : {...s});
  for(const n of extraNames.keys())if(!eps.some(s=>s.ep===n))eps.push({ep:n,state:personalEpisodes.has(n)?"library":"aired",desktop:true});
  eps.sort((x,y)=>x.ep-y.ep);
  if(personalDevice)for(const status of eps){
    const file=personalFiles.find(f=>f.episode===status.ep);
    if(file&&status.state!=="upcoming"&&status.state!=="library") {status.state="downloading";status.preparing=file.prepareState==="preparing";status.pct=status.preparing?file.prepareProgress??0:Math.min(1,(file.downloaded??0)/Math.max(1,file.bytes??1));}
  }
  for(const status of eps) if(a&&!extraNames.has(status.ep)&&!episodeAvailability(a,status.ep,Date.now()/1000).selectable)status.state="upcoming";
  const nextEp = personalRelease ? eps.find(s => s.ep === ep + 1 && s.state !== "upcoming" && (playable(s) || personalFiles.some(f => f.episode === s.ep))) : eps.find(s => s.ep > ep && playable(s));
  const sourcePending = Boolean(rid && (!rm.room || (inRoom && desktopSources.isPending)));
  // Пришли по приглашению — войти
  const joining = useRef(false);
  useEffect(() => {
    if (!urlRoom || !rm.room || rm.ended || meInRoom?.status === "joined" || joining.current) return;
    joining.current = true;
    void rm.act({ action: "join" }).catch((e: unknown) => alert({ title: "Не удалось войти в комнату", text: String((e as Error).message ?? e) }))
      .finally(() => { joining.current = false; });
  }, [urlRoom, rm, meInRoom?.status, alert]);
  // Автопереход (конец серии, «следующая») — сразу смотреть; выбор серии в ленте — превью. В комнате — с ней
  const go = useCallback((n: number, play = false) => {
    const q = new URLSearchParams(); if (personalDevice) q.set("device", personalDevice);
    if (!inRoom && personalRelease) q.set("release", personalRelease);
    if (play) q.set("play", "1");
    if (rid && inRoom) q.set("room", rid);
    showEp(n, q);
  }, [showEp, rid, inRoom, personalDevice, personalRelease]);
  // Комната перешла на другую серию — за ней
  const roomEp = inRoom ? rm.room!.state.ep : null;
  const roomTitle = inRoom ? rm.room!.anilistId : null;
  useEffect(() => {
    if (!roomEp || !roomTitle || (roomEp === ep && roomTitle === id)) return;
    setId(roomTitle); setEp(roomEp); setAutoPlay(true);
    window.history.replaceState(null, "", `/anime/${roomTitle}/watch/${roomEp}?room=${rid}&play=1`);
  }, [roomEp, roomTitle, ep, id, rid]);
  const session = inRoom ? rm.room?.state.session : undefined;
  const plannedNext = session ? nextSessionItem(session) : null;
  const nextId = plannedNext?.anilistId;
  const { data: nextAnime } = useQuery({ ...animeFirstOptions(nextId ?? id), enabled: Boolean(nextId && nextId !== id) });
  const nextDetails = nextId === id ? a : nextAnime;
  const nextTitle = nextDetails ? displayTitle(nextDetails.title) : "Следующий тайтл";
  const sync: RoomSync | null = useMemo(() => (inRoom && rm.room ? {
    id: rm.room.id,
    isOrganizer: rm.room.me === rm.room.ownerId,
    policy: rm.room.syncPolicy,
    state: rm.connected ? rm.room.state : { ...rm.room.state, playing: false }, canControl: rm.canControl, serverNow: rm.serverNow,
    report: r => rm.report({ ...r, anilistId: id, ep, revision: rm.room?.state.session?.revision ?? rm.room?.state.generation }),
    command: (action, pos) => rm.act({ action, pos, expectedGeneration: rm.room?.state.generation??0, expectedTitle:id, expectedEp:ep }),
  } : null), [inRoom, rm, id, ep]);
  // Серию в комнате меняет тот, у кого пульт
  const pickEp = (n: number, play = false) => {
    if(eps.find(s=>s.ep===n)?.state==="upcoming")return;
    if (!inRoom) return go(n, play);
    if (!rm.canControl) return alert({ title: "Серию меняет организатор", text: "В этой комнате пульт только у организатора и тех, кому он его дал." });
    void rm.act({ action: "ep", ep: n, expectedGeneration:rm.room?.state.generation??0, expectedTitle:id, expectedEp:ep }).catch(e => alert({ title: "Не удалось сменить серию", text: String(e.message) }));
  };
  // Чужое действие в комнате — подсказка поверх видео на 4 с
  const last = rm.room?.actions.at(-1);
  const [toast, setToast] = useState<ReactNode>(null);
  useEffect(() => {
    if (!inRoom || !last || last.userId === rm.room?.me || Date.now() - last.at > 4000 || ["join", "resume"].includes(last.kind)) return;
    const actor = rm.room?.members.find(member => member.id === last.userId);
    setToast(actor ? <><PersonPreview user={actor} />: {actionDescription(last)}</> : actionText(last, "?"));
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last?.at, inRoom]);
  const waiting = inRoom ? rm.room!.members.filter(member => rm.room!.state.hold.includes(member.id)) : [];
  const onReport = useCallback((r: { marked: boolean }) => {
    void qc.invalidateQueries({ queryKey: ["list"] });
    void qc.invalidateQueries({ queryKey: ["watch-history"] });
  }, [qc]);
  const controls = useRef<PlayerControls | null>(null);
  const [player, setPlayer] = useState<{ info: PlayInfo | null; sub: number | null; subs: SubSettings; signs: number | null; signsState: SignsState; preparing?:boolean; started?:boolean }>(
    { info: null, sub: null, subs: { delay: 0, size: 100 }, signs: null, signsState: null });
  const spoiler = !seenEpisode(ep);
  const [sideTab,setSideTab]=useState("releases");
  const [downloadStage,setDownloadStage]=useState<{phase:WatchPhase;progress?:number}|null>(null);
  const currentStatus=eps.find(s=>s.ep===ep);
  const unavailable=currentStatus?.state==="upcoming";
  const canSelectHost = Boolean(rm.canControl && (rm.room?.groupId || rm.room?.me === rm.room?.ownerId));
  const canPlay = !unavailable && (personalDevice ? personalEpisodes.has(ep) : Boolean(desktopDevice) || serverAvailable);
  const checkingSource = sourcePending || (!canPlay && !unavailable &&
    (metadataPending || (personalDevice ? personalDownloads.isPending : episodesPending || roomsPending)));
  const phase:WatchPhase=canPlay ? player.preparing?"prepare":"watch" : (downloadStage?.phase!=="source"&&downloadStage?.phase!=="watch"?downloadStage?.phase:null)??(currentStatus?.state==="downloading"?"download":currentStatus?.preparing?"prepare":"source");
  useEffect(()=>{setDownloadStage(null);setPlayer(p=>({...p,info:null,preparing:true}));},[id,ep]);

  return (
    <div className="watch-page" data-room={rid ? "" : undefined}>
    <div className="watch-body space-y-4">
      {/* Шапка тайтла */}
      {metadataPending ? <WatchHeaderLoading/> : a ? (
        <div className={watchHeader}>
          <Link href={`/anime/${id}`} className="block h-16 w-12 overflow-hidden rounded-md bg-gray-800" aria-label={name}>
            {a.coverImage.large && <Img src={a.coverImage.large} size="thumb" className="h-16 w-12 rounded-md object-cover" />}
          </Link>
          <div className="min-w-0 flex-1">
            <Link href={`/anime/${id}`} title={name} className="block truncate text-lg font-bold hover:text-accent-200">{name}</Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-400">
              <span>{label(FORMAT_LABELS, a.format)}</span>
              <Badge tone={a.status === "RELEASING" ? "positive" : "neutral"}>{label(STATUS_LABELS, a.status)}</Badge>
              {a.episodes && <span>{a.episodes} серий</span>}
              <Scores media={a} size="sm" />
            </div>
          </div>
          <div className={watchActions}>
            <ListControl media={a} />
            <EpisodeAlerts id={a.id} airing={a.status === "RELEASING" || a.status === "NOT_YET_RELEASED"} />
          </div>
        </div>
      ) : <div className="flex min-h-37 items-center gap-3 rounded-xl bg-gray-800/40 p-3 sm:min-h-22">
        <ErrorBox error={header.error ?? "Не удалось загрузить данные тайтла."}/><Button size="sm" onClick={()=>void header.refetch()}>Повторить</Button>
      </div>}

      {checkingSource ? <div className="flex h-11 items-center gap-3 px-1"><Skel className="size-2 rounded-full"/><Skel className="h-4 w-32"/></div>
        : <WatchStep key={`step:${id}:${ep}`} phase={phase} progress={downloadStage?.progress??currentStatus?.pct}/>}
      {/* Плеер и боковая панель */}
      <div className="watch-layout">
        <div className="min-w-0 space-y-4">
        <div ref={stage} className="watch-stage relative min-w-0 self-start bg-black">
        {inRoom && desktopSources.isError && !desktopSources.data ? <div className={cx(framePanel,"gap-2")}><ErrorBox error={desktopSources.error} /><Button onClick={() => void desktopSources.refetch()}>Повторить подключение к комнате</Button></div> : checkingSource ? <FrameLoading/> : inRoom && !canPlay && !unavailable ? <div className={cx(framePanel,"gap-3")}>
          <p className="font-medium">{canSelectHost ? "Выберите компьютер для этой серии" : "Ожидаем выбора хоста"}</p>
          {canSelectHost && <Button onClick={() => {
            setSideTab(ownHost ? "room" : "releases");
            requestAnimationFrame(() => { const host = document.getElementById("watch-room-host"); host?.focus(); host?.scrollIntoView({ block: "nearest" }); });
          }}>Выбрать компьютер</Button>}
        </div> : !canPlay ? <div className={cx(framePanel,"gap-2 sm:gap-4")}><p className="text-base font-medium sm:text-lg">{unavailable?"Серия ещё не вышла":phase==="download"?"Скачиваем серию":phase==="prepare"?"Подготавливаем серию":"Выберите источник для этой серии"}</p><p className="max-w-sm text-sm text-gray-400">{unavailable?(a?.schedule.find(s=>s.episode===ep)?.airingAt?new Date(a.schedule.find(s=>s.episode===ep)!.airingAt*1000).toLocaleString("ru-RU"):"Дата выхода пока не объявлена") : "Выберите раздачу для загрузки на своё устройство. Подготовка серии начнётся автоматически."}</p>{!unavailable&&<Button onClick={()=>{setSideTab("releases");document.getElementById("watch-tools-releases")?.focus();}}>Выбрать источник</Button>}</div> : <Player key={`${id}:${ep}:${desktopDevice || params.get("device") || "server"}:${(inRoom ? roomRelease : personalRelease)??""}:${personalFile??""}`} anilistId={id} ep={ep} desktopRoom={inRoom ? (desktopDevice ? rid! : undefined) : params.get("device") ? `device:${params.get("device")}` : undefined} desktopFile={personalFile} source={params.get("source") ?? undefined} autoPlay={autoPlay || Boolean(desktopDevice)} fullscreenRoot={stage}
          title={`${name} · ${ep} серия${!spoiler && info?.title ? ` · ${info.title}` : ""}`}
          preview={{ still: spoiler?null:info?.still ?? null, heading: `${ep} серия${!spoiler && info?.title ? ` · ${info.title}` : ""}`, text: spoiler ? null : info?.overview ?? null }}
          next={session ? (plannedNext && rm.canControl ? { label: `${plannedNext.anilistId !== id ? nextTitle + " · " : ""}${plannedNext.ep} серия`, go: () => { void rm.act({ action: "session-next", revision: session.revision }).catch(e => alert({ title: "Не удалось перейти", text: String(e.message) })); } } : null) : nextEp && (!inRoom || rm.canControl) ? { label: `${nextEp.ep} серия`, go: () => pickEp(nextEp.ep, true) } : null}
          onEnded={session ? duration => { void rm.act({ action: "session-ended", revision: session.revision, anilistId: id, ep, duration }).catch(e => alert({ title: "Не удалось завершить серию", text: String(e.message) })); } : undefined}
          onReport={onReport}
          onState={setPlayer} onConnection={setConnectionMedia} controls={controls} room={sync}>
          {() => (toast || waiting.length > 0 || (inRoom && !rm.connected)) && (
            <div className="mx-auto w-fit max-w-full rounded-lg bg-black/80 px-3 py-1.5 text-sm text-white ring-1 ring-white/10">
              {!rm.connected ? "Связь с комнатой потеряна. Восстанавливаем подключение…" : waiting.length
                ? <>Ждём: {waiting.map((person, i) => <span key={person.id}>{i > 0 && ", "}<PersonPreview user={person} /></span>)}</> : toast}
              {waiting.length > 0 && rm.canControl && (!session || session.phase === "watching") && <Button size="sm" className="ml-2" onClick={() => { void rm.act({ action: "play", pos: positionAt(rm.room!.state, rm.serverNow()) }).catch(e => setToast(String(e.message))); }}>Продолжить без ожидающих</Button>}
            </div>
          )}
        </Player>}
        {session && <SessionTransition handle={rm} nextTitle={nextTitle} />}
        </div>
        {rid && <ConnectionDiagnostics room={rm.connection} media={connectionMedia} sourceError={desktopSources.isError && !desktopSources.data} element={() => controls.current?.diagnostics?.() ?? null} />}
      {eps.length > 0 ? (
        <EpisodeStrip id={id} current={ep} statuses={eps} watched={currentCycle?.baseline??watched} seenEpisodes={currentCycle?.episodes ?? []} positions={st?.positions ?? []}
          extraNames={extraNames} schedule={[...(a?.schedule??[]),...(a?.nextAiringEpisode?[a.nextAiringEpisode]:[])]} titles={new Map(plot?.episodes.map((e) => [e.number, e]) ?? [])} onPick={(n) => pickEp(n)} />
      ) : (metadataPending || episodesPending) && <EpisodeStripLoading/>}
        </div>
        <aside className="min-w-0 self-start space-y-4">
          <WatchTabs id="watch-tools" value={sideTab} onChange={setSideTab} items={[["releases","Источник"],["sub","Субтитры"],["room","Комната"]]}/>
          <div hidden={sideTab!=="releases"} role="tabpanel" id="watch-tools-panel-releases" aria-labelledby="watch-tools-releases" className="watch-panel space-y-4">
            {inRoom ? <RoomDownloadSource room={rid!} data={desktopSources.data} ep={ep} loading={desktopSources.isPending} error={desktopSources.isError} retry={()=>void desktopSources.refetch()} canControl={canSelectHost} serverAvailable={serverAvailable} ownHost={!!ownHost}>
              {a && (ownHost || devices?.available.length) ? <DesktopDownloads compact title={id} titleName={name} episodeCount={a.episodes??undefined}
                roomMode requestedDevice={ownHost?.id} watchEpisode={ep} initialRelease={ownHost?.id === desktopDevice ? roomRelease ?? undefined : undefined}
                onReady={canSelectHost ? async (device, release) => {
                  try {
                    await api("/api/desktop/stream", { method:"POST", json:{action:"select",room:rid,device,release} });
                    await desktopSources.refetch();
                  } catch (e) { void alert({ title:"Не удалось выбрать источник комнаты",text:e instanceof Error ? e.message : String(e) }); }
                } : undefined}/> : null}
            </RoomDownloadSource> : metadataPending ? <div className="min-w-0 space-y-5"><DeviceSelector loading/><DownloadSourceLoading/></div> : a && <DesktopDownloads compact title={id} titleName={name} episodeCount={a.episodes??undefined} watchEpisode={ep} onWatchStage={setDownloadStage} activeRelease={personalRelease??""} playbackDevice={personalDevice} onRelease={(device,release)=>{const query=new URLSearchParams(params.toString());query.set("device",device);if(release){query.set("release",release);query.set("play","1");}else{query.delete("release");query.delete("play");}showEp(ep,query,true);}} onReady={(device,release)=>{const query=new URLSearchParams({device,play:"1"});if(release)query.set("release",release);showEp(ep,query,true);}} />}
            {metadataPending ? <TrackLoading/> : a && <WatchSidebar media={a} mode="audio" info={player.info} sub={player.sub} subs={player.subs} signs={player.signs} signsState={player.signsState} controls={controls}/>}
          </div>
          <div hidden={sideTab!=="sub"} role="tabpanel" id="watch-tools-panel-sub" aria-labelledby="watch-tools-sub" className="watch-panel">{metadataPending ? <TrackLoading/> : a&&<WatchSidebar media={a} mode="sub" info={player.info} sub={player.sub} subs={player.subs} signs={player.signs} signsState={player.signsState} controls={controls}/>}</div>
          <div hidden={sideTab!=="room"} role="tabpanel" id="watch-tools-panel-room" aria-labelledby="watch-tools-room" className="watch-panel space-y-4">

          {inRoom && ownHost && canSelectHost && <DesktopSource room={rid!} ep={ep} data={desktopSources.data} serverAvailable={serverAvailable} refresh={()=>void desktopSources.refetch()}/>}
          <RoomPanel handle={rm} friends={rooms?.friends ?? []} groups={rooms?.groups ?? []}
            invited={!inRoom && rooms?.room && rooms.room.members.find((m) => m.id === rooms.room!.me)?.status === "invited" ? rooms.room : null}
            onJoin={(r) => router.replace(`/anime/${id}/watch/${rooms?.room?.state.ep ?? ep}?room=${r}`)}
            onCreate={async (ids, group) => {
              const r = await api<RoomView>("/api/rooms", { method: "POST", json: { anilistId: id, ep, invite: ids, group, ...(personalDevice ? { device: personalDevice, ...(personalRelease?{release:personalRelease}:{}) } : {}), ...controls.current?.position() } });
              await refetchRooms();
              router.replace(`/anime/${id}/watch/${ep}?room=${r.id}`);
            }}
            onLeave={() => { void refetchRooms(); router.replace(`/anime/${id}/watch/${ep}`); }} />
          </div>
        </aside>
      </div>



      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3"><h1 className="text-lg font-semibold">Серия {ep}</h1>
              {a && (seenEpisode(ep) ? (
                <Badge tone="positive"><CheckIcon className="h-3.5 w-3.5" /> Просмотрено</Badge>
              ) : (
                <Button size="sm" onClick={async () => {try{await api("/api/watch-history",{method:"POST",json:{action:"episode",anilistId:id,ep}});await qc.invalidateQueries({queryKey:["watch-history"]});await qc.invalidateQueries({queryKey:["list"]});}catch(e){await alert({title:"Не удалось сохранить отметку",text:String(e)});}}} title="Отметить только эту серию просмотренной">
                  <CheckIcon className="h-4 w-4" /> В просмотренное
                </Button>
              ))}
      </div>
      <EpisodePanels key={`content:${id}:${ep}`} id={id} ep={ep} plot={plot}/>
    </div>
    </div>
  );
}

const STATE_TIP: Record<EpisodeStatus["state"], string> = {
  library: "В библиотеке", stream: "«Стрим»", downloading: "Качается", aired: "Нет раздачи", upcoming: "Ещё не вышла",
};

/** Лента серий: кадр, номер и название, готовность (кэш TorrServer, «Подготовить»), прогресс, галочка. */
function EpisodeStrip({ id, current, statuses, watched, seenEpisodes, positions, titles, extraNames, schedule, onPick }: {
  id: number; current: number; statuses: EpisodeStatus[]; watched: number; seenEpisodes: number[];
  extraNames:Map<number,string>;
  schedule:{episode:number;airingAt:number}[];
  positions: { ep: number; pos: number; dur: number | null }[];
  titles: Map<number, { title: string | null; still: string | null }>; onPick: (ep: number) => void;
}) {
  const { prepare, busy } = usePrepare(id);
  const strip = useRef<HTMLDivElement>(null);
  // Кадры серий дальше следующей непросмотренной — размыты (спойлер); выбор общий с «Показать все описания» тайтла
  const [shots, setShots] = useState(false);
  useEffect(() => {
    try { setShots(localStorage.getItem(SPOILERS_KEY) === "1"); } catch { /* без хранилища — размыто */ }
  }, []);
  const toggleShots = () => setShots((v) => {
    try { localStorage.setItem(SPOILERS_KEY, v ? "0" : "1"); } catch { /* не страшно */ }
    return !v;
  });
  const pos = new Map(positions.map((p) => [p.ep, p]));
  // Текущая серия — в середине ленты
  useEffect(() => {
    const list = strip.current;
    const item = list?.querySelector<HTMLElement>(`[data-ep="${current}"]`);
    if (!list || !item) return;
    const center = (behavior: ScrollBehavior) => list.scrollTo({
      left: list.scrollLeft + item.getBoundingClientRect().left - list.getBoundingClientRect().left - (list.clientWidth - item.clientWidth) / 2,
      behavior,
    });
    center(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");
    let width = list.clientWidth;
    const resize = new ResizeObserver(() => {
      if (width === list.clientWidth) return;
      width = list.clientWidth;
      center("instant");
    });
    resize.observe(list);
    return () => resize.disconnect();
  }, [current, statuses.length]);
  return (
    <section className="space-y-2">
      <div className="flex min-h-11 items-center gap-2 sm:gap-3">
        <h2 className="shrink-0 text-lg font-bold">Серии <span className="text-sm font-normal text-gray-500">{statuses.length}</span></h2>
        {statuses.some((s) => s.ep > watched + 1) && (
          <button onClick={toggleShots} className="flex min-w-0 items-center gap-1.5 text-sm text-gray-400 hover:text-gray-200"
            title="Кадры серий дальше вашей размыты, чтобы не подсмотреть сюжет">
            {shots ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
            <span className="truncate">{shots ? "Размыть кадры дальше моей" : "Показать кадры"}</span>
          </button>
        )}
        <div className="ml-auto flex shrink-0 gap-1">{[-1,1].map(dir=><button key={dir} aria-label={dir<0?"Предыдущие серии":"Следующие серии"} onClick={()=>strip.current?.scrollBy({left:dir*strip.current.clientWidth*.8,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})} className="grid h-11 w-11 place-items-center rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-300">{dir<0?<ChevronLeftIcon className="h-4 w-4"/>:<ChevronRightIcon className="h-4 w-4"/>}</button>)}</div>
      </div>
      <div ref={strip} className={episodeTrack}>
        {statuses.map((s) => {
          const t = extraNames.has(s.ep)?undefined:titles.get(s.ep);
          const p = pos.get(s.ep);
          const can = s.state !== "upcoming";
          const seen = seenEpisodes.includes(s.ep) || s.ep <= watched;
          const progress = seen ? 1 : p?.dur ? Math.min(1, p.pos / p.dur) : 0;
          // Дальше следующей серии — кадр размыт (не подсмотреть сюжет); открытая сейчас — видна
          const hide = !shots && !seen;
          // Название — только у просмотренных и открытой сейчас, у остальных номер (названия серий тоже спойлерят)
          const named = extraNames.get(s.ep) ?? (t?.title && (seen || shots) ? t.title : null);
          return (
            <div key={s.ep} data-ep={s.ep} className={cx(episodeCard,
              s.ep === current ? "ring-2 ring-accent-400" : "ring-gray-700", !can && "opacity-60")}>
              <button aria-label={`Серия ${s.ep}${!can?", ещё не вышла":""}`} aria-current={s.ep===current?"true":undefined} onClick={() => onPick(s.ep)} disabled={!can} title={s.desktop ? "На desktop-хосте" : STATE_TIP[s.state]} className="block w-full text-left disabled:cursor-not-allowed">
                <div className="relative aspect-video overflow-hidden bg-gray-700">
                  {t?.still && <Img src={t.still} size="thumb" className={cx("absolute inset-0 h-full w-full object-cover", hide && "blur-[2px] brightness-75")} />}
                  <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 text-xs font-semibold tabular-nums text-white">{s.ep}</span>
                  {!can && <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-gray-900/60 text-xs text-gray-200"><LockClosedIcon className="h-5 w-5"/>{schedule.find(d=>d.episode===s.ep)?new Date(schedule.find(d=>d.episode===s.ep)!.airingAt*1000).toLocaleString("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"TBA"}</span>}
                  {seen && <span className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-0.5"><CheckIcon className="h-3.5 w-3.5 text-positive-300" /></span>}
                  {p && !seen && p.pos > 5 && <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1 text-[10px] text-gray-200">{clock(p.pos)}</span>}
                  {/* Прогресс просмотра */}
                  {progress > 0 && <span className="absolute inset-x-0 bottom-0 h-1 bg-black/50"><span className="block h-full bg-accent-400" style={{ width: `${progress * 100}%` }} /></span>}
                </div>
                <p className={cx("truncate px-2 pt-1.5 text-xs", named ? "text-gray-200" : "text-gray-400")} title={named ?? undefined}>{named ?? `Серия ${s.ep}`}</p>
              </button>
              <div className="flex h-7 items-center gap-1.5 px-2 pb-1.5 text-[11px] text-gray-400">
                <ReadyLine s={s} />
                {s.state === "stream" && !s.preparing && (s.cached ?? 0) < 0.97 && (
                  <button onClick={() => prepare(s)} disabled={busy} className="ml-auto rounded px-1.5 py-0.5 text-accent-300 hover:bg-gray-700"
                    title="Скачать серию в кэш TorrServer заранее — смотреть без остановок">
                    Подготовить
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Готовность серии одной строкой: библиотека / «Стрим» с кэшем / качается / нет. */
function ReadyLine({ s }: { s: EpisodeStatus }) {
  if (s.desktop) return <span className="text-positive-300">На хосте</span>;
  if (s.state === "library") return <span className="text-positive-300">В библиотеке</span>;
  if (s.state === "downloading") return <span className="text-info-300">{s.preparing?"Подготовка":"Качается"} {Math.round((s.pct ?? 0) * 100)}%</span>;
  if (s.state === "stream") {
    const c = Math.round((s.cached ?? 0) * 100);
    return (
      <span className="flex min-w-0 flex-1 items-center gap-1.5" title={`В кэше TorrServer: ${c}%`}>
        <span className="h-1 w-12 shrink-0 overflow-hidden rounded-full bg-gray-700"><span className="block h-full bg-accent-500" style={{ width: `${c}%` }} /></span>
        <span className={cx("truncate", c >= 97 ? "text-positive-300" : "")}>
          {s.preparing ? `качаю${s.etaSec ? ` · ~${waitText(s.etaSec)}` : ` ${c}%`}` : s.downloaded ? "скачана" : c >= 97 ? "готова" : `${c}%`}
        </span>
      </span>
    );
  }
  return <span>{s.state === "aired" ? "Нет раздачи" : "Не вышла"}</span>;
}
