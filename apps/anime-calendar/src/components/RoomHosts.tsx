"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { api } from "@/lib/client";
import { episodeLabel, type SessionBlock } from "@/lib/session-plan";
import type { MediaLite } from "@/lib/types";
import { PersonIdentity } from "./PersonPreview";
import { RoomMemberStack } from "./RoomMemberStack";
import { ErrorBox, cx } from "./ui";
import styles from "./RoomLayout.module.css";
import { RoomPoster } from "./RoomPoster";
import { hostEpisodeCounts, hostEpisodeFiles, hostEpisodeReady as playable, type HostEpisode, type RoomHostDevice as Device } from "@/lib/room-hosts";

type Host = { id: number; name: string; devices: Device[] };
type Coverage = { device: Device; files: Map<number, HostEpisode>; ready: number; downloaded: number; total: number };

export function useRoomHosts(room: number, session: {id:number;revision?:number} | undefined, detailed: boolean, enabled: boolean) {
  const scope = detailed ? "detail" : "summary";
  return useQuery({
    queryKey: ["desktop-hosts", room, scope, session?.id, session?.revision],
    queryFn: ({signal}) => api<Device[]>(`/api/desktop/hosts?room=${room}&scope=${scope}${session ? `&session=${session.id}` : ""}`, {signal}),
    enabled, staleTime: 3000, refetchInterval: detailed ? 5000 : 15000,
  });
}
function devicesByUser(devices: Device[]) {
  const people = new Map<number, Host>();
  for (const device of devices) {
    const host = people.get(device.userId) ?? { id: device.userId, name: device.name, devices: [] };
    host.devices.push(device);
    people.set(host.id, host);
  }
  return [...people.values()];
}
function coverage(device: Device, block: SessionBlock): Coverage {
  const files = hostEpisodeFiles(device.files ?? [],block);
  const counts = device.counts?.[block.anilistId] ?? hostEpisodeCounts(files);
  return { device,files,...counts,total:block.episodes.length };
}
function bestCoverage(host: Host, block: SessionBlock, online: boolean) {
  return host.devices.filter(device => device.online === online).map(device => coverage(device, block))
    .sort((a,b) => online
      ? b.ready - a.ready || b.downloaded - a.downloaded || b.device.lastSeen - a.device.lastSeen
      : b.downloaded - a.downloaded || b.ready - a.ready || b.device.lastSeen - a.device.lastSeen)[0];
}
function lastReport(timestamp: number) {
  const minutes = Math.max(0, Math.floor((Date.now() / 1000 - timestamp) / 60));
  return minutes < 1 ? "Данные только что" : minutes < 60 ? `Данные ${minutes} мин назад` :
    minutes < 1440 ? `Данные ${Math.floor(minutes / 60)} ч назад` : `Данные ${Math.floor(minutes / 1440)} дн. назад`;
}
function Readiness({ value, full = false }: { value: Coverage; full?: boolean }) {
  const { device, ready, downloaded, total } = value;
  const report = `${device.online ? "" : lastReport(device.lastSeen) + " · "}Подготовлено ${ready}/${total} · Скачано ${downloaded}/${total} · ${device.label}`;
  const segments = [[ready, "bg-positive-400"], [downloaded - ready, "bg-accent-400"], [total - downloaded, "bg-gray-600"]] as const;
  return <div className={cx("grid items-center gap-1.5 text-xs font-semibold tabular-nums", full ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-[clamp(28px,10vw,62px)_minmax(1.625rem,auto)]", value.ready===value.total&&"text-positive-300")}>
    <span role="img" aria-label={report} title={report} tabIndex={0} className="flex h-1 gap-0.5 rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-300">
      {segments.map(([weight,color]) => weight > 0 && <span key={color} aria-hidden="true" className={cx("h-full min-w-0 rounded-xs",color)} style={{ flex: `${weight} 1 0px` }} />)}
    </span>
    <span aria-hidden="true" className="text-right">{device.online ? ready : downloaded}<span className="font-medium text-gray-400">/{total}</span></span>
  </div>;
}
const online = (host: Host) => host.devices.some(device => device.online);
function HostName({ host, detail=false }: { host: Host; detail?:boolean }) {
  return <PersonIdentity user={host} link avatarClass={cx(detail?"size-8":"size-5", "text-[10px]", online(host) ? "ring-1 ring-positive-400" : "opacity-75")} className={cx("min-w-0 gap-2 text-xs",!online(host)&&"text-gray-300")} />;
}
function OfflineHosts({ hosts }: { hosts: Host[] }) {
  const offline = hosts.filter(host => !online(host));
  return offline.length > 0 && <div className="flex items-center gap-2 text-xs text-gray-400">
    <span>Не в сети</span><RoomMemberStack members={offline} label="Хосты не в сети" limit={3} compact />
  </div>;
}
function Legend() {
  return <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-400">
    {([["Подготовлено","bg-positive-400"],["Скачано","bg-accent-400"],["Не скачано","bg-gray-600"]] as const).map(([label,color]) =>
      <span className="inline-flex items-center gap-1.5" key={label}><i aria-hidden className={cx("size-1.5 rounded-full",color)} />{label}</span>)}
  </div>;
}
function EpisodeGrid({ value, block }: { value: Coverage; block: SessionBlock }) {
  const [offset,setOffset] = useState(0);
  const [pinned,setPinned] = useState<number | null>(null);
  const [hover,setHover] = useState<number | null>(null);
  const pageSize = 32;
  const page = Math.min(offset, Math.max(0, Math.ceil(block.episodes.length / pageSize) - 1));
  const shown = block.episodes.slice(page * pageSize, (page + 1) * pageSize);
  const selected = hover ?? pinned;
  const file = selected === null ? undefined : value.files.get(selected);
  const prepared = file && playable(file) ? 100 : file?.state === "preparing" ? Math.round(file.progress * 100) : 0;
  const label = (ep: number) => {
    const f = value.files.get(ep);
    return !f ? "не скачана" : playable(f) ? "подготовлена" : f.state === "preparing" ? `готовится · ${Math.round(f.progress * 100)}%` : "скачана";
  };
  return <div className="mt-2 space-y-2">
    <div className="grid grid-cols-[repeat(auto-fill,minmax(1.9rem,1fr))] gap-1" onMouseLeave={() => setHover(null)}>
      {shown.map(ep => { const f = value.files.get(ep); return <button type="button" key={ep}
        className={cx("min-h-8 rounded-sm text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-accent-300", !f ? "bg-gray-700 text-gray-300" : playable(f) ? "tone-positive soft" : "tone-accent soft", pinned === ep && "ring-2 ring-inset ring-accent-300")}
        aria-label={`Серия ${ep} · ${label(ep)}`} aria-pressed={pinned === ep} onMouseEnter={() => setHover(ep)}
        onFocus={() => setHover(ep)} onBlur={() => setHover(null)} onClick={() => setPinned(pinned === ep ? null : ep)}>{ep}</button>; })}
    </div>
    {block.episodes.length > pageSize && <div className="flex items-center justify-between text-xs text-gray-400">
      <button type="button" disabled={!page} aria-label="Предыдущие серии" className="p-2 disabled:opacity-30" onClick={() => {setHover(null);setOffset(page-1);}}><ChevronLeftIcon className="size-4" /></button>
      <span>{page*pageSize+1}–{page*pageSize+shown.length} из {block.episodes.length}</span>
      <button type="button" disabled={(page+1)*pageSize >= block.episodes.length} aria-label="Следующие серии" className="p-2 disabled:opacity-30" onClick={() => {setHover(null);setOffset(page+1);}}><ChevronRightIcon className="size-4" /></button>
    </div>}
    <div className={cx("grid h-11 content-center gap-1 rounded-md px-2 text-xs text-gray-300",selected!==null&&"bg-gray-700/40")}>
      {selected !== null && <>
        <p>Серия {selected} · {label(selected)}</p>
        <div className="grid max-w-56 grid-cols-[4fr_1fr] gap-0.5" role="img" aria-label={`Скачивание ${file ? 100 : 0}% · Подготовка ${prepared}%`}>
          <span className={cx("h-1 overflow-hidden rounded-sm", file ? "bg-accent-400" : "bg-gray-700")} />
          <span className="h-1 overflow-hidden rounded-sm bg-gray-700"><span className="block h-full bg-positive-400" style={{ width: `${prepared}%` }} /></span>
        </div>
      </>}
    </div>
  </div>;
}
export function RoomHosts({ query, titles, blocks, media, detail = false }: {
  query: Pick<ReturnType<typeof useRoomHosts>,"data"|"isLoading"|"error">; titles: Record<number,string>;
  blocks: SessionBlock[]; media?: Map<number,MediaLite>; detail?: boolean;
}) {
  const hosts = devicesByUser(query.data ?? []);
  const byBlock = blocks.map(block => ({block, rows: hosts.flatMap(host => {
    const connected = bestCoverage(host,block,true);
    const saved = bestCoverage(host,block,false);
    return [
      ...(connected ? [{host,value:connected}] : []),
      ...(saved?.downloaded && (!connected || saved.downloaded > connected.downloaded) ? [{host,value:saved}] : []),
    ];
  })}));
  return <div className="min-w-0 space-y-3">
    {query.isLoading && <p role="status" className="text-sm text-gray-400">Проверяем устройства…</p>}
    {query.error && <ErrorBox error={query.error} />}
    {query.data?.length === 0 && <p className="text-sm text-gray-400">В комнате пока нет подключённых устройств.</p>}
    {detail&&hosts.length > 0&&blocks.length > 0&&<Legend/>}
    {hosts.length > 0 && (detail ? <div className={styles.hostGrid}>
      {hosts.map(host => <article key={host.id} className="min-w-0 space-y-3 rounded-xl bg-gray-800/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><HostName host={host} detail/>{!online(host) && <span className="text-xs text-gray-400">Не в сети</span>}</div>
        {byBlock.map(({block,rows}) => rows.filter(row => row.host.id === host.id).map(({value}) => <section key={`${block.anilistId}-${value.device.id}`} className="space-y-2 border-t border-gray-700 pt-3">
          <h3 title={titles[block.anilistId]} className="line-clamp-2 break-words text-sm font-medium">{titles[block.anilistId] ?? `Тайтл #${block.anilistId}`}</h3>
          <Readiness value={value} full />{value.device.online&&<EpisodeGrid value={value} block={block}/>}
          {!value.device.online && <div className="space-y-1 text-xs text-gray-400">
            <p>{lastReport(value.device.lastSeen)}</p>
            <p>Скачаны серии {episodeLabel(block.episodes.filter(ep=>value.files.has(ep)))}</p>
            {value.ready > 0 && <p>Подготовлены серии {episodeLabel(block.episodes.filter(ep=>{const file=value.files.get(ep);return file&&playable(file);}))}</p>}
          </div>}
        </section>))}
      </article>)}
    </div> : blocks.length > 0 ? <div className="space-y-3">
      {byBlock.map(({block,rows}) => <section key={block.anilistId} className="space-y-1.5 border-b border-gray-700/70 pb-2 last:border-b-0">
        <h3 className="flex items-center gap-2 break-words text-[13px] font-semibold"><RoomPoster media={media?.get(block.anilistId)} className="h-[26px] w-[18px] text-[8px]"/>{titles[block.anilistId] ?? `Тайтл #${block.anilistId}`}</h3>
        {rows.map(({host,value}) => <div key={value.device.id} className="grid min-h-6 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pl-[26px]">
          <HostName host={host}/><Readiness value={value}/>
        </div>)}
        {!rows.length && <p className="text-xs text-gray-400">Готовность пока неизвестна</p>}
      </section>)}
    </div> : hosts.filter(online).map(host => <HostName key={host.id} host={host}/>))}
    {!detail && <OfflineHosts hosts={hosts}/>}
    {!detail&&hosts.length > 0 && blocks.length > 0 && <Legend/>}
  </div>;
}
export function sessionHostStatus(devices: Device[], blocks: SessionBlock[]) {
  const ready = new Set<number>();
  let working = false;
  for (const device of devices) {
    if (!device.online || blocks.length === 0) continue;
    const titles = blocks.map(block => coverage(device, block));
    if (titles.every(title => title.ready === title.total)) ready.add(device.userId);
    if (titles.some(title => title.downloaded > 0)) working = true;
  }
  return { ready: ready.size, working };
}
