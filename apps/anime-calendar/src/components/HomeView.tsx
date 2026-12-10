"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useDeviceSelection } from "./DeviceSelector";
import { PlayIcon, ArrowRightIcon, ComputerDesktopIcon, CalendarDaysIcon } from "@heroicons/react/24/outline";
import { api } from "@/lib/client";
import { displayTitle } from "@/lib/schedule";
import { episodeLabel, sessionTimeline } from "@/lib/session-plan";
import type { homeData } from "@/server/home";
import { RoomMemberStack } from "./RoomMemberStack";
import { Button, ErrorBox, Skel } from "./ui";

type Home = ReturnType<typeof homeData>;
const action = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm @min-[30rem]/feature:px-4 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-300";
const quiet = `${action} bg-gray-800 text-gray-200 hover:bg-gray-700`;
const primary = `${action} tone-accent solid hover:brightness-110`;
const continueCard = "min-h-63 rounded-2xl @min-[30rem]/feature:min-h-62";
const featureLayout = `${continueCard} flex flex-col gap-6 bg-gray-800/70 p-5 @min-[30rem]/feature:flex-row @min-[30rem]/feature:items-center @min-[30rem]/feature:p-7`;
const sessionCard = "min-h-62 rounded-2xl p-5 @min-[30rem]/feature:min-h-50 @min-[30rem]/feature:p-6";
const sessionHeader = "flex flex-col items-start justify-between gap-x-5 gap-y-3 @min-[30rem]/feature:flex-row @min-[30rem]/feature:flex-wrap";
const date = (t:number) => new Date(t*1000).toLocaleString("ru-RU", {day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"});
const clock = (t:number) => new Date(t*1000).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"});
const position = (t:number) => `${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,"0")}`;
const states:Record<string,string> = {selecting:"Выберите серии",paused:"На паузе",error:"Требуется внимание",verifying:"Проверка файлов",downloading:"Скачивание",preparing:"Подготовка"};
function Cover({media,large=false}:{media:Home["continuing"][number]["media"]|null;large?:boolean}) {
  return <div className={`${large ? "w-24 @min-[30rem]/feature:w-28" : "w-12"} aspect-[2/3] shrink-0 overflow-hidden rounded-lg bg-gray-700`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {media?.coverImage.large && <img src={media.coverImage.large} alt="" className="h-full w-full object-cover" />}
  </div>;
}
function ContinueLoading() {
  const buttons = <><Skel className="h-11 w-35 rounded-lg"/><Skel className="h-11 w-23 rounded-lg"/></>;
  return <div aria-hidden className={featureLayout}>
    <div className="flex items-start gap-5 @min-[30rem]/feature:contents">
      <Skel className="aspect-2/3 w-24 shrink-0 rounded-lg @min-[30rem]/feature:w-28"/>
      <div className="min-w-0 flex-1">
        <Skel className="h-7 w-3/4"/><Skel className="mt-3 h-6 w-24"/><Skel className="mt-2 h-5 w-4/5"/>
        <div className="mt-6 hidden gap-3 @min-[30rem]/feature:flex">{buttons}</div>
      </div>
    </div>
    <div className="flex gap-2 @min-[30rem]/feature:hidden">{buttons}</div>
  </div>;
}
function SessionLoading() {
  return <div aria-hidden className={`${sessionCard} bg-gray-800/50`}>
    <div className={sessionHeader}><div className="space-y-2"><Skel className="h-6 w-28"/><Skel className="h-7 w-29"/></div><Skel className="h-11 w-37 rounded-lg"/></div>
    <div className="mt-5 flex items-center gap-4"><Skel className="h-18 w-12 shrink-0 rounded-lg"/><div className="min-w-0 flex-1 space-y-1"><Skel className="h-6 w-3/5"/><Skel className="h-5 w-2/5"/></div></div>
  </div>;
}
function HomeDownloadsLoading() {
  return <div aria-hidden className="min-h-38">
    <div className="flex items-center justify-between gap-2"><Skel className="h-6 w-32"/><Skel className="h-5 w-14"/></div>
    <div className="-mx-2 mt-4 rounded-lg p-2"><div className="flex items-center justify-between gap-3"><Skel className="h-5 w-2/5"/><Skel className="h-5 w-18"/></div><Skel className="mt-2 h-1.5 w-full rounded-full"/></div>
  </div>;
}
export function HomeView() {
  const q = useQuery({queryKey:["home"],queryFn:()=>api<Home>("/api/home"),refetchInterval:10000});
  const data=q.data, feature=data?.continuing[0], next=data?.next;
  const timeline=next?.plan ? sessionTimeline(next.plan.blocks,next.startsAt,next.plan.skipCredits) : [];
  return <div className="page-wide @container/home space-y-8 pb-8">
    <header><h1 className="text-3xl font-semibold tracking-tight">Главная</h1><p className="mt-2 text-gray-400">Ваш просмотр, планы и устройства.</p></header>
    {q.isError && <div role="alert"><ErrorBox error="Не удалось обновить главную. Проверьте соединение." /><Button onClick={()=>q.refetch()}>Повторить</Button></div>}
    {q.isPending && <span className="sr-only" role="status">Загружаем ваш просмотр и планы…</span>}
    {(data || q.isPending) && <>
      <div className="grid grid-cols-1 items-start gap-8 @min-[64rem]/home:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="@container/feature" aria-labelledby="continue-heading" aria-busy={q.isPending || undefined}><div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><h2 id="continue-heading" className="text-xl font-semibold">Продолжить просмотр</h2><Link href="/lists" className="py-2 text-sm text-accent-300 hover:underline">Мои списки</Link></div>
        {!data ? <ContinueLoading/> : feature ? <><div className={featureLayout}><div className="flex items-start gap-5 @min-[30rem]/feature:contents"><Cover media={feature.media} large /><div className="min-w-0 flex-1"><h3 className="line-clamp-2 text-2xl font-semibold leading-tight" title={displayTitle(feature.media.title)}>{displayTitle(feature.media.title)}</h3><p className="mt-3 truncate text-gray-300">{feature.status === "rewatching" ? "Пересмотр · " : ""}Серия {feature.ep}{feature.position > 0 ? ` · ${position(feature.position)}` : ""}{feature.media.episodes ? ` из ${feature.media.episodes}` : ""}</p><p className="mt-2 line-clamp-2 text-sm text-gray-400 @min-[30rem]/feature:line-clamp-1">{feature.available ? (feature.position ? "Продолжите с сохранённого места." : "Следующая непросмотренная серия.") : feature.releaseAt ? `Выход ${date(feature.releaseAt)}` : "Ждём подтверждения выхода следующей серии."}</p><div className="mt-6 hidden flex-wrap gap-3 @min-[30rem]/feature:flex"><ContinueLink devices={data.devices} item={feature} /><Link href={`/anime/${feature.media.id}`} className={quiet}>О тайтле</Link></div></div></div><div className="flex flex-wrap gap-2 @min-[30rem]/feature:hidden"><ContinueLink devices={data.devices} item={feature}/><Link href={`/anime/${feature.media.id}`} className={quiet}>О тайтле</Link></div></div>
          {data.continuing.length>1 && <div className="mt-4 divide-y divide-gray-800">{data.continuing.slice(1,3).map(item=><div key={item.media.id} className="flex items-center gap-4 py-3"><Cover media={item.media}/><div className="min-w-0 flex-1"><Link href={`/anime/${item.media.id}`} className="line-clamp-2 font-medium hover:text-accent-300">{displayTitle(item.media.title)}</Link><p className="mt-1 text-sm text-gray-400">Серия {item.ep}{!item.available ? " · ожидается" : ""}</p></div><ContinueLink devices={data.devices} item={item} compact/></div>)}</div>}</>
        : <div className={`${continueCard} flex flex-col justify-center bg-gray-800/50 p-6`}><p className="text-lg">Здесь появится ваш текущий просмотр</p><p className="mt-2 max-w-xl text-sm text-gray-400">Начните смотреть тайтл — следующий раз можно будет продолжить прямо отсюда.</p><Link href="/lists" className={`${quiet} mt-5 self-start`}>Выбрать из моих списков</Link></div>}
      </section>
      <section className="@container/feature" aria-labelledby="session-heading" aria-busy={q.isPending || undefined}><div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><h2 id="session-heading" className="text-xl font-semibold">{next?.status === "live" ? "Сейчас в комнате" : "Ближайший сеанс"}</h2><Link href="/groups" className="py-2 text-sm text-accent-300 hover:underline">Все комнаты</Link></div>
        {!data ? <SessionLoading/> : next ? <div className={`${sessionCard} bg-gray-800/50`}><div className={sessionHeader}><div><p className="flex items-center gap-2 text-accent-300"><CalendarDaysIcon className="h-5 w-5"/>{next.status === "live" ? "Просмотр идёт" : date(next.startsAt)}</p><h3 className="mt-2 line-clamp-2 text-xl font-semibold" title={next.groupName}>{next.groupName}</h3></div><Link className={next.status === "live" ? primary : quiet} href={`/groups/${next.groupId}`}>{next.status === "live" ? "Присоединиться" : "Открыть сеанс"}<ArrowRightIcon className="h-4 w-4"/></Link></div>
          <div className="mt-5 space-y-4">{next.titles.map((block,i)=><div key={`${block.anilistId}-${i}`} className="flex items-center gap-4"><Cover media={block.media}/><div className="min-w-0 flex-1"><Link href={`/anime/${block.anilistId}`} className="line-clamp-2 font-medium hover:text-accent-300" title={block.media ? displayTitle(block.media.title) : undefined}>{block.media ? displayTitle(block.media.title) : `Тайтл ${block.anilistId}`}</Link><p className="mt-1 text-xs text-gray-400 @min-[30rem]/feature:text-sm">Серии {episodeLabel(block.episodes)}{timeline[i] ? ` · ≈ ${clock(timeline[i].start)}–${clock(timeline[i].end)}` : ""}{i<next.titles.length-1 && block.breakMinutes>0 ? ` · перерыв ${block.breakMinutes} мин` : ""}</p></div></div>)}</div>
          {next.attendees.length>0 && <div className="mt-5 flex items-center gap-3"><RoomMemberStack members={next.attendees} label="Подтвердили участие" limit={5} /><span className="text-sm text-gray-400">Подтвердили участие</span></div>}
        </div> : <div className="flex min-h-62 flex-col justify-center border-t border-gray-800 py-5 @min-[30rem]/feature:min-h-50"><p className="text-gray-300">Ближайших встреч пока нет</p><p className="mt-2 text-sm text-gray-400">Выберите комнату, чтобы спланировать просмотр с друзьями.</p></div>}
      </section>
      </div>
      <section aria-labelledby="downloads-heading" aria-busy={q.isPending || undefined}><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 id="downloads-heading" className="text-xl font-semibold">Устройства и загрузки</h2><Link href="/downloads" className="py-2 text-sm text-accent-300 hover:underline">Все загрузки</Link></div>
        {!data ? <HomeDownloadsLoading/> : data.devices.length ? <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,28rem),1fr))] gap-x-8 gap-y-6">{data.devices.map(device=>{const deviceHref=`/downloads?device=${encodeURIComponent(device.id)}`;return <div key={device.id} className="min-w-0 border-t border-gray-800 pt-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex min-w-0 max-w-full items-center gap-2 font-medium"><ComputerDesktopIcon className="h-5 w-5 shrink-0 text-gray-400"/><span className="truncate" title={device.label}>{device.label}</span></h3><span className="text-sm text-gray-400">{device.online ? "В сети" : "Не в сети"}</span></div>
          {!device.online && device.updatedAt && <p className="mt-2 text-xs text-gray-400">Последнее обновление: {date(device.updatedAt)}</p>}
          {device.queued>0 && <p className="mt-3 text-sm text-accent-300">В очереди действий: {device.queued}{!device.online ? " · ждут подключения приложения" : ""}</p>}
          {!device.jobCount && !device.queued && <p className="mt-3 text-sm text-gray-400">Нет активных загрузок</p>}
          {device.jobs.map(job=><Link key={job.id} href={deviceHref} className="mt-4 block rounded-lg p-2 -mx-2 hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300"><div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate" title={job.titleName}>{job.titleName}</span><span className="shrink-0 text-gray-400">{states[job.state] ?? job.state}</span></div><div role="progressbar" aria-label={`${job.titleName}: загрузка и подготовка`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(job.downloaded*80+job.prepared*20)} className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-gray-800"><div className="w-4/5"><div className="h-full bg-accent-400" style={{width:`${job.downloaded*100}%`}}/></div><div className="w-1/5"><div className="h-full bg-emerald-400" style={{width:`${job.prepared*100}%`}}/></div></div></Link>)}
          {device.jobCount>device.jobs.length && <Link className="mt-3 inline-block py-2 text-sm text-accent-300" href={deviceHref}>Ещё {device.jobCount-device.jobs.length} загрузок</Link>}
        </div>})}</div> : <div className="border-t border-gray-800 py-5"><p className="text-gray-300">Домашний компьютер ещё не подключён</p><p className="mt-2 text-sm text-gray-400">Привяжите desktop-приложение к аккаунту, чтобы отправлять загрузки из браузера.</p><Link href="/settings#devices" className={`${quiet} mt-4`}>Подключить устройство</Link></div>}
      </section>
    </>}
  </div>;
}
function ContinueLink({item,devices,compact=false}:{item:Home["continuing"][number];devices:Home["devices"];compact?:boolean}) {
  const selected=useDeviceSelection()?.selected;
  const device=devices.some(d=>d.id===selected?.id)?selected?.id:null;
  return item.available ? <Link href={`/anime/${item.media.id}/watch/${item.ep}${device ? `?device=${encodeURIComponent(device)}` : ""}`} className={compact ? quiet : primary}><PlayIcon className="h-4 w-4"/>{compact ? "Смотреть" : "Продолжить"}</Link> : <Link href={`/anime/${item.media.id}`} className={quiet}>Ожидается</Link>;
}

