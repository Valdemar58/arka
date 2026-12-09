"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon, ClockIcon, PencilIcon, PlayIcon, PlusIcon } from "@heroicons/react/24/outline";
import type { GroupSession, Rsvp } from "@/lib/groups";
import type { MediaLite, SharedListDetail } from "@/lib/types";
import { displayTitle } from "@/lib/schedule";
import { episodeLabel, legacyBlocks, sessionTimeline } from "@/lib/session-plan";
import { RoomMemberStack } from "./RoomMemberStack";
import { RoomPoster } from "./RoomPoster";
import { Button, cx } from "./ui";
import styles from "./RoomLayout.module.css";

export type RoomAct = (body: Record<string, unknown>) => Promise<boolean>;
export const roomHref = (id: number, view?: string, session?: number, tab?: string) => {
  const params = new URLSearchParams();
  if (view) params.set("view", view);
  if (session !== undefined) params.set("session", String(session));
  if (tab) params.set("tab", tab);
  return `/groups/${id}${params.size ? "?" + params : ""}`;
};
export const sessionBlocks = (session: GroupSession) => session.plan?.blocks ?? legacyBlocks(session);
export const sessionClock = (at: number) => new Date(at * 1000).toLocaleTimeString("ru-RU", { hour:"2-digit", minute:"2-digit" });
const clock = sessionClock;
const fullDay = (at: number) => new Date(at * 1000).toLocaleDateString("ru-RU", { day:"numeric", month:"long" });
export function sessionWhen(at: number) {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate()+1);
  const date = new Date(at * 1000);
  return date.toDateString() === today.toDateString() ? `Сегодня в ${clock(at)}`
    : date.toDateString() === tomorrow.toDateString() ? `Завтра в ${clock(at)}` : `${fullDay(at)} · ${clock(at)}`;
}
const when = sessionWhen;
function timeRange(from: number, to: number) {
  const crossesMidnight = new Date(from * 1000).toDateString() !== new Date(to * 1000).toDateString();
  return {
    label: `${clock(from)}–${clock(to)}${crossesMidnight ? ` · ${fullDay(to)}` : ""}`,
    description: `${fullDay(from)}, ${clock(from)} — ${fullDay(to)}, ${clock(to)}`,
    crossesMidnight,
  };
}
export function RoomFooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} scroll={false} data-room-nav className="mt-2 flex min-h-10 w-full items-center gap-1.5 rounded px-0.5 text-xs font-medium text-accent-200 hover:text-accent-100 hover:underline focus-visible:outline-2 focus-visible:outline-accent-300">{children}<ChevronRightIcon className="size-3" /></Link>;
}
export function RoomEmptySession({ roomId, canPlan, queued }: { roomId: number; canPlan: boolean; queued: number }) {
  const word = new Intl.PluralRules("ru").select(queued);
  return <section className={styles.session} aria-label="Ближайший сеанс">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className={styles.sectionTitle}>Сеанс пока не назначен</h2>
        <p className="mt-1 text-sm text-gray-300">В очереди {queued} {word==="one"?"тайтл":word==="few"?"тайтла":"тайтлов"}</p>
      </div>
      <Link data-room-nav scroll={false} href={roomHref(roomId,canPlan?"session":"queue")} className="tone-accent solid inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold">
        {canPlan&&<PlusIcon className="size-4"/>}{canPlan?"Назначить сеанс":"Посмотреть очередь"}
      </Link>
    </div>
  </section>;
}
const iconLink = "grid size-9 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-300";
function Covers({ ids, media }: { ids:number[]; media:Map<number,MediaLite> }) {
  return <div className={styles.covers} data-count={Math.min(4, ids.length)} aria-hidden>
    {ids.slice(0,4).map((id,i)=>{
      return <div key={id} className={styles.cover}>
        <RoomPoster media={media.get(id)} className="size-full"/>
        {i===3&&ids.length>4&&<span className="absolute right-0.5 bottom-0.5 rounded bg-gray-950/85 px-1 text-[10px] text-white">+{ids.length-4}</span>}
      </div>;
    })}
  </div>;
}
export function RoomSessionCard({ session, list, media, me, canPlan, act, hosts, compact = false, upcoming = false }: {
  session: GroupSession; list: SharedListDetail; media: Map<number,MediaLite>; me: number; canPlan: boolean;
  act: RoomAct; hosts?: { ready: number; working: boolean }; compact?: boolean; upcoming?: boolean;
}) {
  const [expanded,setExpanded] = useState(false);
  const blocks=sessionBlocks(session), slots=sessionTimeline(blocks,session.startsAt,session.plan?.skipCredits ?? false);
  const end=slots.at(-1)?.end ?? session.startsAt;
  const live=session.status==="live";
  const summary = compact ? blocks.map(b => {
    const item = media.get(b.anilistId);
    return item ? displayTitle(item.title) : `Тайтл #${b.anilistId}`;
  }).join(" · ") : "";
  const attendeeIds = live ? session.liveAttendees ?? [] : session.rsvp.filter(r=>r.answer==="yes").map(r=>r.userId);
  const attendees=list.members.filter(m=>m.status==="member"&&attendeeIds.includes(m.id));
  const answer=session.rsvp.find(r=>r.userId===me)?.answer;
  const count=expanded ? blocks.length : Math.min(3,blocks.length);
  const answerLabels: Record<Rsvp,string>={yes:"Приду",maybe:"Возможно",no:"Не приду"};
  const ready = hosts?.ready ?? 0;
  const hostStatus = ready === 1 ? "1 хост готов" : ready > 1 ? `Готовых хостов · ${ready}` : hosts?.working ? "Подготовка у хостов" : "Ожидает подготовки";
  return <section className={styles.session} data-compact={compact || undefined} aria-label="Сеанс">
    <div className={styles.sessionTop}>
      <Covers ids={blocks.map(b=>b.anilistId)} media={media}/>
      <div className="min-w-0">
        <span className={cx("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs", live?"tone-positive soft":"tone-accent soft")}>{live&&<span aria-hidden className="size-1.5 rounded-full bg-current"/>}{live?"Идёт сейчас":upcoming?"Ближайший сеанс":"Запланирован"}</span>
        {live&&<p className="mt-1 text-lg font-semibold">Смотрим «{media.get(session.anilistId)?displayTitle(media.get(session.anilistId)!.title):`Тайтл #${session.anilistId}`}»</p>}
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1.5">
          {([["Начало",session.startsAt],["Окончание по плану",end]] as const).map(([label,at])=><div key={label}>
            <p className="text-xs text-gray-400">{label}</p>
            <time className={styles.sessionTime} dateTime={new Date(at*1000).toISOString()} title={`${fullDay(at)} · ${clock(at)}`}>{when(at)}</time>
          </div>)}
        </div>
        {compact&&<p title={summary} className="mt-2 line-clamp-2 break-words text-sm text-gray-300">{summary}</p>}
      </div>
      {!compact&&session.status==="planned"&&canPlan&&<Link data-room-nav scroll={false} href={roomHref(list.id,"session",session.id)} className={cx(iconLink, "self-start border border-white/15 bg-white/5")} title="Изменить сеанс" aria-label="Изменить сеанс"><PencilIcon className="size-4" /></Link>}
      {!compact&&live&&session.roomId&&<Link className={styles.join} href={`/anime/${session.anilistId}/watch/${session.ep}?room=${session.roomId}`}><PlayIcon className="size-4"/>Присоединиться</Link>}
    </div>
    {!compact&&<>
      <ol className="border-t border-white/15">
        {blocks.slice(0,count).map((block,i)=>{
          const item=media.get(block.anilistId), slot=slots[i];
          const hours=timeRange(slot.start,slot.end);
          const rest=timeRange(slot.end,slot.end+block.breakMinutes*60);
          return <li key={block.anilistId} className={cx(i>0&&!(blocks[i-1].breakMinutes>0)&&"border-t border-white/10")}>
            <div className={cx("grid min-w-0 items-center gap-x-3 gap-y-1 py-2.5",hours.crossesMidnight?"@min-[40rem]/room:grid-cols-[minmax(0,1fr)_auto]":"grid-cols-[minmax(0,1fr)_auto]")}>
              <div><p className="break-words text-sm font-semibold">{item?displayTitle(item.title):`Тайтл #${block.anilistId}`}</p><p className="mt-0.5 text-xs text-gray-300">Серии {episodeLabel(block.episodes)}</p></div>
              <p className={cx("text-xs tabular-nums text-gray-300",hours.crossesMidnight?"@min-[40rem]/room:text-right":"text-right")} title={hours.description}>{hours.label}</p>
            </div>
            {i<count-1&&block.breakMinutes>0&&<div className={cx(styles.intermission, "my-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs")}>
              <span className="inline-flex items-center gap-1.5 font-medium"><ClockIcon className="size-3.5"/>Перерыв · {block.breakMinutes} мин</span><span className="tabular-nums" title={rest.description}>{rest.label}</span>
            </div>}
          </li>;
        })}
      </ol>
      {blocks.length>3&&<Button size="sm" variant="ghost" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"Свернуть программу":`Показать всю программу · ещё ${blocks.length-3}`}</Button>}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2 text-xs text-gray-300">
          <RoomMemberStack members={attendees} label={live?"Участники сеанса":"Подтвердили участие"} limit={3} compact/>
          {live ? "Смотрят сейчас" : session.status==="planned"&&<details className="relative">
            <summary className="cursor-pointer list-none rounded px-1 py-1 hover:text-white" title={answer ? `Ваш ответ · ${answerLabels[answer]}` : "Ответить на приглашение"}>{attendees.length?"Подтвердили участие":"Ответить на приглашение"}</summary>
            <div className="absolute bottom-full left-0 z-10 mb-1 grid w-36 rounded-lg border border-gray-700 bg-gray-900 p-1 shadow-xl">
              {(Object.entries(answerLabels) as [Rsvp,string][]).map(([value,label])=><button key={value} type="button" className="rounded px-2 py-2 text-left hover:bg-gray-800 aria-pressed:text-accent-200" aria-pressed={answer===value} onClick={async event=>{const panel=event.currentTarget.closest("details");if(await act({action:"rsvp",sessionId:session.id,answer:value})&&panel)panel.open=false;}}>{label}</button>)}
            </div>
          </details>}
        </div>
        <Link data-room-nav scroll={false} href={roomHref(list.id,"hosts",session.id)} className={cx("ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs",ready?"tone-positive soft":hosts?.working?"tone-warning soft":"bg-gray-700/70 text-gray-300")}>
          <span className="size-1.5 rounded-full bg-current" aria-hidden />{hostStatus}<ChevronRightIcon className="size-3"/>
        </Link>
      </div>
    </>}
  </section>;
}
export function SessionCarousel({ list, sessions, index, select, canPlan, children }: { list:SharedListDetail; sessions:GroupSession[]; index:number; select:(index:number)=>void; canPlan:boolean; children:React.ReactNode }) {
  const action = canPlan && <Link data-room-nav scroll={false} href={roomHref(list.id,"session")} className="tone-accent solid inline-flex min-h-9 items-center gap-1.5 justify-self-end rounded-lg px-2.5 text-xs @min-[40rem]/slides:col-start-3 @min-[40rem]/slides:row-start-1"><PlusIcon className="size-4"/>Назначить сеанс</Link>;
  return <SessionSlides title="Сеансы комнаты" slides={sessions.map((item, i) => ({
    id: item.id, label: `Сеанс ${i+1} · ${when(item.startsAt)}`,
  }))} index={index} select={select} action={action}>{children}</SessionSlides>;
}

export function SessionSlides({ title, slides, index, select, action, children }: {
  title: string; slides: {id: number; label: string}[]; index: number; select: (index: number) => void;
  action?: React.ReactNode; children: React.ReactNode;
}) {
  const card=useRef<HTMLDivElement>(null), prior=useRef(index);
  const dots=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const dir=Math.sign(index-prior.current);
    prior.current=index;
    const active=dots.current?.querySelector<HTMLElement>('[aria-current="true"]');
    if(active && dots.current) dots.current.scrollLeft=active.offsetLeft-(dots.current.clientWidth-active.offsetWidth)/2;
    if(dir&&!matchMedia("(prefers-reduced-motion: reduce)").matches)card.current?.animate([{opacity:.5,transform:`translateX(${dir*18}px)`},{opacity:1,transform:"translateX(0)"}],{duration:260,easing:"cubic-bezier(.2,.8,.2,1)"});
  },[index]);
  const step = (direction: number) => {
    const next = index + direction;
    if (next >= 0 && next < slides.length) select(next);
  };
  return <section aria-label={title} className="@container/slides min-w-0 space-y-2">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @min-[40rem]/slides:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <h2 className="text-base font-semibold">{title}</h2>
      {action}
      {slides.length>1&&<div role="group" aria-label="Перелистывание сеансов"
        className="col-span-2 flex min-w-0 items-center justify-center gap-1 @min-[40rem]/slides:col-span-1 @min-[40rem]/slides:col-start-2 @min-[40rem]/slides:row-start-1"
        onKeyDown={event => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          step(event.key === "ArrowLeft" ? -1 : 1);
        }}>
        <button type="button" className={iconLink+" aria-disabled:opacity-30"} aria-label="Предыдущий сеанс" aria-disabled={index<=0} onClick={()=>step(-1)}><ChevronLeftIcon className="size-4"/></button>
        <div ref={dots} className="relative flex max-w-[min(55vw,11rem)] overflow-auto">
          {slides.map((item,i)=><button type="button" key={item.id} className="grid size-8 shrink-0 place-items-center rounded focus-visible:outline-2 focus-visible:outline-accent-300" aria-label={item.label} aria-current={i===index||undefined} onClick={()=>select(i)}><span className={cx("h-1.5 rounded-full motion-safe:transition-all",i===index?"w-4 bg-accent-300":"w-1.5 bg-gray-500")}/></button>)}
        </div>
        <button type="button" className={iconLink+" aria-disabled:opacity-30"} aria-label="Следующий сеанс" aria-disabled={index>=slides.length-1} onClick={()=>step(1)}><ChevronRightIcon className="size-4"/></button>
      </div>}
    </div>
    <div className="overflow-hidden rounded-2xl"><div ref={card}>{children}</div></div>
  </section>;
}
