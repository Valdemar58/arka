"use client";
import { RoomHosts, sessionHostStatus, useRoomHosts } from "./RoomHosts";
import { RoomSyncSettings } from "./RoomSyncSettings";
import { MeetingHistory, meetingOutcome } from "./MeetingHistory";
import { AdjustmentsHorizontalIcon, ArrowDownIcon, ArrowLeftIcon, ArrowUpIcon, CalendarDaysIcon, CheckIcon, ChartBarIcon, XMarkIcon, ChevronRightIcon, FolderPlusIcon } from "@heroicons/react/24/outline";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RoomEmptySession, RoomFooterLink, RoomSessionCard, SessionCarousel, roomHref, sessionBlocks } from "./RoomSessionCard";
import { PollArchive, RoomPoll } from "./RoomPoll";
import { api, groupPlanOptions, groupPlanPath, useMe } from "@/lib/client";
import { GROUP_CAPABILITIES, type GroupPermissions } from "@/lib/group-policy";
import { sessionEps, type GroupPlan as Plan, type GroupSession, type Rsvp } from "@/lib/groups";
import { displayTitle } from "@/lib/schedule";
import { formatAiring, relative } from "@/lib/time";
import type { MediaLite, SharedListDetail } from "@/lib/types";
import { SessionEditor } from "./SessionEditor";
import { episodeLabel, legacyBlocks, sessionTimeline } from "@/lib/session-plan";
import { RoomMemberStack } from "./RoomMemberStack";
import { PersonIdentity } from "./PersonPreview";
import { useConfirm } from "./Dialogs";
import { Img } from "./Img";
import { Badge, Button, cx, ErrorBox } from "./ui";
import { RoomPoster } from "./RoomPoster";
import { RoomTitlePicker } from "./RoomTitlePicker";
import { isRoomSection, RoomPlanLoading, roomSectionTitle } from "./RoomLoading";
import styles from "./RoomLayout.module.css";

// Группа просмотра (TASKS 9.4в) на странице общего списка: сеансы по расписанию («приду / не приду»), очередь с
// прогрессом и озвучкой группы, голосование, что смотреть, и кто управляет комнатой (пресет и пульт).

const RSVP: [Rsvp, string][] = [["yes", "Приду"], ["maybe", "Может быть"], ["no", "Не приду"]];
const field = "form-field h-9 px-2 text-sm";

const statusNames = { proposed:"Предложено", planned:"Запланировано", watching:"Смотрим", done:"Просмотрено", dropped:"Брошено" } as const;

export function GroupPlan({ list, children, legacy = false, settings, onAdd }: {
  list: SharedListDetail; children?: React.ReactNode; legacy?: boolean; settings?: React.ReactNode; onAdd?: () => void;
}) {
  const qc = useQueryClient(), router = useRouter(), params = useSearchParams();
  const { data: me } = useMe();
  const raw=params.get("view");
  const view=!legacy&&isRoomSection(raw)?raw:null;
  const archive = view === "votes" || view === "sessions";
  const overview = !legacy;
  const planOptions = groupPlanOptions(list.id, overview);
  const key = planOptions.queryKey;
  const endpoint = groupPlanPath(list.id, overview);
  const { data: plan, error } = useQuery({ ...planOptions, enabled: view !== "lists" && !archive, refetchInterval: 30_000 });
  const [err,setErr]=useState<unknown>(null);
  const [selectedId,setSelectedId]=useState<number|null>(null);
  const [addingToQueue,setAddingToQueue]=useState(false);
  const confirm=useConfirm();
  const selectedRoute=Number(params.get("session"))||null;
  const upcoming=(plan?.sessions??[]).filter(s=>s.status==="live"||s.status==="planned")
    .sort((a,b)=>Number(b.status==="live")-Number(a.status==="live")||a.startsAt-b.startsAt);
  const selected=upcoming.find(s=>s.id===selectedId)??upcoming[0];
  const routed=selectedRoute ? upcoming.find(s=>s.id===selectedRoute) : undefined;
  const hosts = useRoomHosts(list.id,view==="hosts"?routed:selected,view==="hosts"||legacy,!view||(view==="hosts"&&Boolean(routed)));
  const ready=view==="lists"||archive||Boolean(plan&&me);
  const returnPoint=useRef<{scroll:number;link:string}|null>(null);
  useEffect(()=>{
    const capture=(event:MouseEvent)=>{
      if(view||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const link=(event.target as Element).closest<HTMLAnchorElement>("[data-room-nav]");
      if(link)returnPoint.current={scroll:window.scrollY,link:link.getAttribute("href")??""};
    };
    document.addEventListener("click",capture);
    return ()=>document.removeEventListener("click",capture);
  },[view]);
  useEffect(()=>{
    if(!ready||(!view&&!returnPoint.current))return;
    const frame=requestAnimationFrame(()=>{
      if(view){window.scrollTo(0,0);document.getElementById("room-section-title")?.focus({preventScroll:true});}
      else if(returnPoint.current){
        const {scroll,link}=returnPoint.current;
        window.scrollTo(0,scroll);
        [...document.querySelectorAll<HTMLAnchorElement>("[data-room-nav]")].find(a=>a.getAttribute("href")===link)?.focus({preventScroll:true});
        returnPoint.current=null;
      }
    });
    return ()=>cancelAnimationFrame(frame);
  },[view,ready]);
  const act = async (body: Record<string, unknown>) => {
    setErr(null);
    try {
      const updated=await api<Plan>(endpoint, { method: "POST", json: body });
      qc.setQueryData(key,updated);
      void qc.invalidateQueries({ queryKey: ["group", list.id], predicate: query => query.queryKey[2] !== overview });
      void qc.invalidateQueries({ queryKey: ["shared-lists", "directory"] });
      await qc.invalidateQueries({ queryKey: ["shared-list", list.id] });
      if(body.action==="session-save"){
        const saved=body.sessionId??updated.sessions.filter(s=>s.startsAt===body.startsAt&&s.createdBy===me?.id).at(-1)?.id;
        if(typeof saved==="number")setSelectedId(saved);
      }
    } catch (e) {setErr(e);return false;}
    return true;
  };
  const roomBack = <nav aria-label="Навигация по комнате" className={styles.crumb}>
    <Link href={roomHref(list.id)} scroll={false} className={styles.back}><ArrowLeftIcon className="size-4"/>Назад в комнату</Link><span className="min-w-0 truncate" title={list.name}>{list.name}</span>
  </nav>;
  if(view==="lists"||archive)return <section className={styles.subpage}>
    {roomBack}
    <header className={styles.subpageHeader}><h1 tabIndex={-1} id="room-section-title" className="font-bold tracking-tight outline-none">{roomSectionTitle(view,false)}</h1></header>
    {view==="lists"?children:view==="sessions"?<MeetingHistory list={list}/>:<PollArchive list={list}/>}
  </section>;
  if (error) return <ErrorBox error={error}/>;
  if (!plan || !me) return <RoomPlanLoading view={view??undefined} roomName={list.name} editing={Boolean(selectedRoute)}/>;
  const media = new Map([...(plan.media ?? []), ...list.items.map(item => item.media)].map(title=>[title.id,title]));
  const titles=Object.fromEntries([...media].map(([id,title])=>[id,displayTitle(title.title)]));
  const pollList = plan.media ? { ...list, planMedia: plan.media } : list;
  const past=plan.sessions.filter(s=>!["live","planned"].includes(s.status)).sort((a,b)=>b.startsAt-a.startsAt);
  const latest = past[0];
  const back=()=>router.push(roomHref(list.id),{scroll:false});
  const owner=me.id===list.ownerId;
  const cancel=async (session:GroupSession)=>{
    if(await confirm({title:"Отменить сеанс?",text:"Участники получат уведомление.",confirm:"Отменить сеанс",danger:true})
      && await act({action:"session-cancel",sessionId:session.id})) back();
  };
  const errorBox=Boolean(err)&&<ErrorBox error={err}/>;
  const queueAdd=plan.capabilities.queue&&<button type="button" className={styles.iconAction} aria-label="В очередь" title="В очередь" onClick={()=>setAddingToQueue(true)}>
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" className="size-[17px]"><path d="M3 6h12M3 12h10M3 18h8m7-8v8m-4-4h8"/></svg>
  </button>;
  const queuePicker=addingToQueue&&plan.capabilities.queue&&<RoomTitlePicker title="Добавить в очередь" action="Добавить в очередь" excluded={new Set(plan.queue.map(item=>item.anilistId))} onClose={()=>setAddingToQueue(false)}
    submit={async ids=>{
      qc.setQueryData(key,await api<Plan>(endpoint,{method:"POST",json:{action:"queue-add-selected",options:ids}}));
      void qc.invalidateQueries({ queryKey: ["group", list.id, !overview] });
      await qc.invalidateQueries({queryKey:["shared-list",list.id]});
    }}/>;
  if(legacy)return <div className="space-y-4">{errorBox}
    <details className="rounded-xl bg-gray-800/40 p-4"><summary>Настройки комнаты</summary>{owner&&settings}<Control plan={plan} list={list} me={me.id} act={act}/><RoomSyncSettings policy={plan.syncPolicy} owner={owner} save={act}/></details>
    <div className="grid items-start gap-4 xl:grid-cols-2"><Sessions plan={plan} list={list} media={media} me={me.id} name={id=>list.members.find(m=>m.id===id)?.name??"?"} act={act}/><div><div className="mb-2 flex items-center justify-between"><h2 className={styles.sectionTitle}>Очередь</h2>{queueAdd}</div><Queue plan={plan} media={media} act={act}/>{queuePicker}</div><Poll plan={plan} list={list} media={media} me={me.id} name={id=>list.members.find(m=>m.id===id)?.name??"?"} act={act}/></div>
    {children}<RoomHosts query={hosts} blocks={selected?sessionBlocks(selected):[]} titles={titles} detail/><MeetingHistory plan={plan} list={list}/>
  </div>;
  if(view){
    const heading=roomSectionTitle(view,Boolean(selectedRoute));
    return <section className={styles.subpage}>
      {roomBack}
      <header className={styles.subpageHeader}>
        <h1 tabIndex={-1} id="room-section-title" className="font-bold tracking-tight outline-none">{heading}</h1>
        {view==="queue"&&queueAdd}
        {view==="session"&&routed?.status==="planned"&&plan.canPlan&&<Button size="sm" variant="ghost" className="text-negative-200" onClick={()=>void cancel(routed)}>Отменить сеанс</Button>}
      </header>
      {errorBox}
      {view==="settings"&&(owner?<div className={styles.settingsGrid}>
        <nav className="text-sm text-gray-300">{[["general","Общие"],["members","Участники"],["rights","Права"],["sync","Синхронизация"]].map(([id,label])=><a key={id} href={`#room-${id}`} className="rounded-lg px-2 py-1.5 hover:bg-gray-800">{label}</a>)}</nav>
        <div className="min-w-0 space-y-4">{settings}<section id="room-rights" className="scroll-mt-20 rounded-xl bg-gray-800/45 p-4"><h3 className="mb-3 font-semibold">Права участников</h3><Control plan={plan} list={list} me={me.id} act={act}/></section><section id="room-sync" className="scroll-mt-20 rounded-xl bg-gray-800/45 p-4"><RoomSyncSettings policy={plan.syncPolicy} owner={owner} save={act}/></section></div>
      </div>:<p className="text-sm text-gray-400">Настройки комнаты доступны организатору.</p>)}
      {view==="queue"&&<><Queue plan={plan} media={media} act={act}/>{queuePicker}</>}
      {view==="session"&&(plan.canPlan&&(!selectedRoute||routed?.status==="planned")?<SessionEditor key={routed?.id??"new"} plan={plan} list={list} session={routed} act={act} onDone={back}/>:<p className="text-sm text-gray-400">Этот сеанс недоступен для редактирования.</p>)}
      {view==="hosts"&&(routed?<div className="space-y-3"><RoomSessionCard compact session={routed} list={list} media={media} me={me.id} canPlan={plan.canPlan} act={act} upcoming={upcoming[0]?.id===routed.id}/>
        <RoomHosts query={hosts} blocks={sessionBlocks(routed)} titles={titles} media={media} detail/></div>:<p className="text-sm text-gray-400">Этот сеанс уже недоступен. Выберите другой сеанс в комнате.</p>)}
    </section>;
  }
  return <div className="min-w-0 space-y-5">{errorBox}
    {selected ? <SessionCarousel list={list} sessions={upcoming} index={upcoming.indexOf(selected)} canPlan={plan.canPlan} select={index=>setSelectedId(upcoming[index].id)}>
      <RoomSessionCard key={selected.id} session={selected} list={list} media={media} me={me.id} canPlan={plan.canPlan} act={act} hosts={sessionHostStatus(hosts.data??[],sessionBlocks(selected))} upcoming={upcoming[0]?.id===selected.id}/>
    </SessionCarousel> : <RoomEmptySession roomId={list.id} canPlan={plan.canPlan} queued={plan.queue.length}/>}
    <div className={styles.columns}>
      <div className={styles.column}>
        <section><div className="mb-2 flex min-h-9 items-center justify-between gap-2"><h2 className={styles.sectionTitle}>План комнаты</h2>{queueAdd}</div><h3 className="mb-1 text-[13px] font-semibold">Очередь</h3>
          <Queue plan={plan} media={media} act={act} preview/><RoomFooterLink href={roomHref(list.id,"queue")}>Вся очередь</RoomFooterLink>{queuePicker}
        </section>
        <section className={cx(styles.ruled, "space-y-3")}>
          <div className="flex items-center justify-between gap-2"><h2 className={styles.sectionTitle}>Списки комнаты</h2>{onAdd&&<Button size="sm" variant="ghost" title="Добавить тайтлы" aria-label="Добавить тайтлы" onClick={onAdd}><FolderPlusIcon className="size-4"/></Button>}</div>
          <div className={cx(styles.listPreviews, "grid gap-3 pt-1.5")}>
          {Object.entries(statusNames).map(([state,label])=>{
            const items=list.items.filter(i=>i.state===state);
            const count = list.itemCounts?.[state as keyof typeof statusNames] ?? items.length;
            return items.length>0&&<div key={state} className={styles.listPreview}>
              <h3 className="pt-1.5 text-xs font-semibold text-gray-400">{label}</h3>
              <ul className="min-w-0 space-y-1">{items.slice(0,2).map((i,n)=><li className="flex min-h-[30px] min-w-0 items-center gap-1.5" key={i.media.id}>
                <RoomPoster media={i.media} className="h-7 w-5 text-[9px]"/><Link className="min-w-0 flex-1 truncate text-sm font-semibold hover:text-accent-200" href={`/anime/${i.media.id}`} title={displayTitle(i.media.title)}>{displayTitle(i.media.title)}</Link>
                {state==="proposed"&&plan.capabilities.queue&&<Button variant="ghost" size="sm" aria-label={`Принять в планы · ${displayTitle(i.media.title)}`} onClick={()=>void act({action:"title-accept",anilistId:i.media.id})}><CheckIcon className="size-4"/></Button>}
                {n===1&&count>2&&<Link data-room-nav scroll={false} href={roomHref(list.id,"lists",undefined,state)} className="shrink-0 text-xs text-accent-200 hover:underline">Ещё {count-2}</Link>}
              </li>)}</ul>
            </div>;
          })}
          </div>
          <RoomFooterLink href={roomHref(list.id,"lists")}>Все списки</RoomFooterLink>
        </section>
        <section className={styles.ruled}><h2 className={cx(styles.sectionTitle, "mb-3")}>Последний сеанс</h2>
          {latest ? <div className="flex min-w-0 flex-wrap items-center gap-2 py-2 text-sm">
            <RoomPoster media={media.get(latest.anilistId)} className="h-11 w-8"/>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{titles[latest.anilistId]??`Тайтл #${latest.anilistId}`}{latest.result?.results[0]?.episodes.length?` · серии ${episodeLabel(latest.result.results[0].episodes)}`:""}</p>
              <p className="text-xs text-gray-400"><time dateTime={new Date(latest.startsAt*1000).toISOString()}>{new Date(latest.startsAt*1000).toLocaleDateString("ru-RU")}</time> · {meetingOutcome[latest.status]}</p>
            </div>
            <RoomMemberStack members={list.members.filter(m=>latest.result?.attendees.includes(m.id))} label="Участники последнего сеанса" compact limit={3}/>
            <Link data-room-nav scroll={false} href={roomHref(list.id,"sessions")} aria-label="Подробности последнего сеанса" title="Подробности последнего сеанса" className="grid size-8 shrink-0 place-items-center rounded text-gray-300 hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300"><ChevronRightIcon className="size-4"/></Link>
          </div>:<p className="text-sm text-gray-400">Завершённых сеансов пока нет.</p>}
          <RoomFooterLink href={roomHref(list.id,"sessions")}>Вся история</RoomFooterLink>
        </section>
      </div>
      <div className={styles.column}><RoomPoll plan={plan} list={pollList} me={me.id} act={act}/>
        <section className={cx(styles.ruled, "space-y-2")}><h2 className={styles.sectionTitle}>Хосты</h2><RoomHosts query={hosts} blocks={selected?sessionBlocks(selected):[]} titles={titles} media={media}/>
          {selected&&<RoomFooterLink href={roomHref(list.id,"hosts",selected.id)}>Все хосты</RoomFooterLink>}
        </section>
      </div>
    </div>
  </div>;
}

type Act = (body: Record<string, unknown>) => Promise<boolean>;

function Card({ icon, title, children, aside }: { icon: React.ReactNode; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl bg-gray-800/40 p-4 ring-1 ring-gray-700">
      <h3 className="flex items-center gap-2 text-sm font-semibold">{icon}{title}<span className="ml-auto text-xs font-normal text-gray-500">{aside}</span></h3>
      {children}
    </section>
  );
}

function Cover({ m, className }: { m: MediaLite | undefined; className?: string }) {
  return (
    <span className={cx("relative block shrink-0 overflow-hidden rounded", className)} style={{ backgroundColor: m?.coverImage.color ?? undefined }}>
      {m?.coverImage.large && <Img src={m.coverImage.large} size="thumb" className="absolute inset-0 h-full w-full object-cover" />}
    </span>
  );
}

// ---------------------------------------------------------------- сеансы

function Sessions({ plan, list, media, me, name, act }: { plan: Plan; list: SharedListDetail; media: Map<number, MediaLite>; me: number; name: (id: number) => string; act: Act }) {
  const confirm = useConfirm();
  const [form, setForm] = useState<GroupSession | "new" | null>(null);
  const upcoming = plan.sessions.filter((s) => s.status === "planned" || s.status === "live").sort((a, b) => Number(b.status === "live") - Number(a.status === "live") || a.startsAt - b.startsAt);
  return (
    <Card icon={<CalendarDaysIcon className="h-4 w-4 text-gray-400" />} title="Ближайший сеанс"
      aside={plan.canPlan && !form && <button onClick={() => setForm("new")} className="text-accent-300 hover:text-accent-200">Назначить</button>}>
      {form && <SessionEditor key={form === "new" ? "new" : form.id} session={form === "new" ? undefined : form} plan={plan} list={list} onDone={() => setForm(null)} act={act} />}
      {upcoming.length ? (
        <ul className="space-y-2">
          {upcoming.map((s, index) => (
            <SessionRow compact={index > 0} key={s.id} s={s} m={media.get(s.anilistId)} me={me} name={name} members={list.members.filter((x) => x.status === "member")}
              media={media} onEdit={() => setForm(s)} canCancel={s.status === "planned" && plan.canPlan}
              onRsvp={(answer) => act({ action: "rsvp", sessionId: s.id, answer })}
              onCancel={async () => { if (await confirm({ title: "Отменить сеанс?", text: "Участники получат уведомление.", confirm: "Отменить сеанс", danger: true })) void act({ action: "session-cancel", sessionId: s.id }); }} />
          ))}
        </ul>
      ) : !form && <p className="text-sm text-gray-500">Сеансов не назначено. В назначенное время комната откроется сама, за час до начала серии начнут готовиться.</p>}

    </Card>
  );
}

function SessionRow({ s, m, me, name, members, canCancel, onRsvp, onCancel, onEdit, media, compact = false }: {
  compact?: boolean; onEdit: () => void; media: Map<number, MediaLite>;
  s: GroupSession; m: MediaLite | undefined; me: number; name: (id: number) => string; members: SharedListDetail["members"];
  canCancel: boolean; onRsvp: (a: Rsvp) => void; onCancel: () => void;
}) {
  const blocks = s.plan?.blocks ?? legacyBlocks(s);
  const timeline = sessionTimeline(blocks, s.startsAt, s.plan?.skipCredits ?? false);
  const time = (t: number) => new Intl.DateTimeFormat("ru-RU", { timeZone: s.plan?.timeZone ?? undefined, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(t * 1000);
  const when = formatAiring(s.startsAt);
  const mine = s.rsvp.find((r) => r.userId === me)?.answer;
  const silent = members.filter((u) => !s.rsvp.some((r) => r.userId === u.id));
  return (
    <li className={cx("flex gap-4 rounded-xl bg-gray-900/40", compact ? "p-3" : "flex-wrap p-4 sm:flex-nowrap sm:p-6")}>
      <div className={cx("flex shrink-0 items-start -space-x-8", compact ? "" : "pr-2")} aria-label="Тайтлы сеанса">{blocks.slice(0, 3).map((b, i) => <div key={b.anilistId} style={{ zIndex: 3 - i }} className="ring-2 ring-gray-900"><Cover m={media.get(b.anilistId)} className={compact ? "h-20 w-14" : "h-32 w-22 sm:h-40 sm:w-28"} /></div>)}</div>
      <div className="min-w-0 basis-full space-y-1.5 sm:flex-1 sm:basis-0">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className={cx("font-semibold leading-snug", compact ? "text-sm" : "text-xl")}>{blocks.length > 1 ? `Вечер из ${blocks.length} тайтлов` : m ? displayTitle(m.title) : "?"}</p>
            <p className="text-xs text-gray-400">{when.weekday}, {when.date}, {when.time} {when.tz} · {relative(s.startsAt)}</p>
          </div>
          {s.status === "live" && s.roomId
            ? <Link href={`/anime/${s.anilistId}/watch/${s.ep}?room=${s.roomId}`}><Badge tone="positive">Присоединиться к просмотру</Badge></Link>
            : canCancel && <button onClick={onCancel} title="Отменить сеанс" className="rounded p-0.5 text-gray-500 hover:bg-gray-700 hover:text-white"><XMarkIcon className="h-4 w-4" /></button>}
        </div>
        <ol className="space-y-2 py-3">{blocks.map((b, i) => <li key={b.anilistId} className="text-sm"><p>{media.get(b.anilistId) ? displayTitle(media.get(b.anilistId)!.title) : `#${b.anilistId}`} · серии {episodeLabel(b.episodes)}</p><p className="text-xs tabular-nums text-gray-400">{time(timeline[i].start)} — {time(timeline[i].end)}{i < blocks.length - 1 && b.breakMinutes > 0 ? ` · перерыв ${b.breakMinutes} мин` : ""}</p></li>)}</ol>
        <p className="text-xs text-gray-400">Окончание ≈ {time(timeline.at(-1)!.end)} · {s.plan?.timeZone ?? when.tz}{s.plan?.skipCredits ? " · без OP/ED (оценка)" : ""}</p>
        {canCancel && <Button size="sm" variant="ghost" onClick={onEdit}>Редактировать сеанс</Button>}
        <RoomMemberStack members={members.filter(u => s.rsvp.some(r => r.userId === u.id && r.answer === "yes"))} label="Планируют прийти" />
        {s.status === "planned" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {RSVP.map(([a, label]) => {
              const who = s.rsvp.filter((r) => r.answer === a);
              return (
                <button key={a} onClick={() => onRsvp(a)} title={who.map((r) => name(r.userId)).join(", ") || undefined}
                  className={cx("rounded-full px-2.5 py-0.5 text-xs ring-1", mine === a
                    ? a === "yes" ? "tone-positive soft" : a === "no" ? "tone-negative soft" : "tone-warning soft"
                    : "text-gray-300 ring-gray-600 hover:bg-gray-700")}>
                  {label}{who.length ? ` · ${who.length}` : ""}
                </button>
              );
            })}
            {silent.length > 0 && <span className="text-xs text-gray-400">Без ответа: {silent.length}</span>}
          </div>
        )}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- очередь

function Queue({ plan, media, act, preview = false }: { plan: Plan; media: Map<number, MediaLite>; act: Act; preview?: boolean }) {
  return (
    <><section aria-label="Очередь" className={cx("min-w-0",!preview&&styles.pagePanel)}>
      {plan.queue.length ? (
        <ol className="divide-y divide-gray-700/80">
          {(preview ? plan.queue.slice(0,3) : plan.queue).map((q, k) => {
            const m = media.get(q.anilistId);
            const total = m?.episodes ?? null;
            const title = m ? displayTitle(m.title) : `Тайтл #${q.anilistId}`;
            return (
              <li key={q.anilistId} className="flex items-center gap-2.5 py-2">
                <RoomPoster media={m} className="h-11 w-8" />
                <div className="min-w-0 flex-1">
                  <Link href={`/anime/${q.anilistId}`} className="block truncate text-sm font-semibold hover:text-accent-200" title={title}>{title}</Link>
                  <p className="mt-1 text-xs text-gray-400">{k+1} в очереди · {q.progress ? `Просмотрено ${q.progress}${total ? ` из ${total}` : " серий"}` : "Группа ещё не начала"}</p>
                </div>
                <div className="flex shrink-0 gap-0.5">
                  {plan.capabilities.reorder&&<><IconBtn label="Выше" disabled={k === 0} onClick={() => act({ action: "queue-move", anilistId: q.anilistId, dir: -1 })}><ArrowUpIcon className="size-3.5" /></IconBtn>
                    <IconBtn label="Ниже" disabled={k === plan.queue.length - 1} onClick={() => act({ action: "queue-move", anilistId: q.anilistId, dir: 1 })}><ArrowDownIcon className="size-3.5" /></IconBtn></>}
                  {plan.capabilities.queue&&<IconBtn label="Убрать из очереди" onClick={() => act({ action: "queue-remove", anilistId: q.anilistId })}><XMarkIcon className="size-3.5" /></IconBtn>}
                </div>
              </li>
            );
          })}
        </ol>
      ) : <p className="text-sm text-gray-500">Очередь пуста: добавьте тайтл или запустите голосование.</p>}
    </section>
    {!preview&&plan.queue.length>0&&(plan.capabilities.queue||plan.queue.some(item=>item.voice))&&<details className="mt-4 text-sm text-gray-300">
      <summary className="w-fit cursor-pointer rounded px-2 py-1.5 hover:text-white">Озвучка группы</summary>
      <div className={cx(styles.pagePanel,"mt-2 grid gap-2")}>{plan.queue.map(item=>{
        const title=media.get(item.anilistId)?.title;
        return <label className="grid min-w-0 items-center gap-1 sm:grid-cols-2 sm:gap-3" key={item.anilistId}>
          <span className="truncate" title={title?displayTitle(title):undefined}>{title?displayTitle(title):`Тайтл #${item.anilistId}`}</span>
          <VoiceField disabled={!plan.capabilities.queue} value={item.voice} onSave={voice=>act({action:"voice",anilistId:item.anilistId,voice})}/>
        </label>;
      })}</div>
    </details>}</>
  );
}

/** Озвучка группы для тайтла: студия (её звук готовится к сеансу); пусто — у каждого своя. */
function VoiceField({ value, onSave, disabled }: { disabled?: boolean; value: string | null; onSave: (v: string | null) => void }) {
  const [v, setV] = useState(value ?? "");
  return (
    <input disabled={disabled} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if ((v.trim() || null) !== value) onSave(v.trim() || null); }}
      placeholder="озвучка: у каждого своя" title="Озвучка группы: её звук готовится к сеансу вместе с серией"
      className="form-field min-h-[34px] min-w-0 flex-1 px-2 text-xs" />
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled} title={label} aria-label={label}
      className="grid size-7 place-items-center rounded text-gray-400 hover:bg-gray-700 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-300 disabled:pointer-events-none disabled:opacity-30">{children}</button>
  );
}

// ---------------------------------------------------------------- голосование

function Poll({ plan, list, media, me, name, act }: { plan: Plan; list: SharedListDetail; media: Map<number, MediaLite>; me: number; name: (id: number) => string; act: Act }) {
  const p = plan.poll;
  const open = p && !p.closedAt;
  const [creating, setCreating] = useState(false);
  const candidates = list.items.filter((i) => i.state === "proposed" || i.state === "planned");
  const [pick, setPick] = useState<Set<number>>(() => new Set(candidates.map((i) => i.media.id)));
  const [hours, setHours] = useState(24);
  const max = p ? Math.max(1, ...p.options.map((o) => o.votes.length)) : 1;
  return (
    <Card icon={<ChartBarIcon className="h-4 w-4 text-gray-400" />} title="Что смотрим дальше"
      aside={open ? `ещё ${relative(p.closesAt).replace(/^через /, "")}` : plan.canPoll && !creating && <button onClick={() => setCreating(true)} className="text-accent-300 hover:text-accent-200">Голосование</button>}>
      {p && (
        <ul className="space-y-1.5">
          {p.options.map((o) => {
            const m = media.get(o.anilistId);
            const mine = o.votes.includes(me);
            const won = p.winner === o.anilistId;
            return (
              <li key={o.anilistId} className="flex items-center gap-2">
                <button disabled={!open || !plan.capabilities.vote} onClick={() => act({ action: "vote", pollId: p.id, anilistId: o.anilistId })}
                  className={cx("relative flex min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-lg px-2 py-1.5 text-left text-sm ring-1",
                    won ? "tone-positive soft" : mine ? "ring-accent-500/60" : "ring-gray-700", open && "hover:bg-gray-700/40")}>
                  <span className="absolute inset-y-0 left-0 bg-accent-500/15" style={{ width: `${(o.votes.length / max) * 100}%` }} />
                  <span className={cx("relative grid h-4 w-4 shrink-0 place-items-center rounded ring-1", mine ? "bg-accent-500 ring-accent-500" : "ring-gray-500")}>
                    {mine && <CheckIcon className="h-3 w-3 text-white" />}
                  </span>
                  <span className="relative min-w-0 flex-1 truncate">{m ? displayTitle(m.title) : "?"}</span>
                </button>
                <RoomMemberStack members={list.members.filter(member => o.votes.includes(member.id))} label="Проголосовали" limit={3} compact />
              </li>
            );
          })}
        </ul>
      )}
      {p && !open && <p className="text-xs text-gray-500">{p.winner ? "Победитель — в очереди." : "Никто не проголосовал."}</p>}
      {open && plan.canPoll && (
        <Button size="sm" variant="ghost" onClick={() => act({ action: "poll-close", pollId: p.id })}>Подвести итог сейчас</Button>
      )}
      {!p && !creating && <p className="text-sm text-gray-500">Голосования нет. Голосовать можно за несколько тайтлов; победитель встаёт в очередь.</p>}
      {creating && (
        <div className="space-y-2 rounded-lg bg-gray-900/40 p-3">
          {candidates.length < 2 ? <p className="text-sm text-gray-500">Нужно хотя бы два тайтла «в планах».</p> : (
            <div className="max-h-48 space-y-0.5 overflow-y-auto">
              {candidates.map((i) => (
                <label key={i.media.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-gray-700/40">
                  <input type="checkbox" className="accent-accent-500" checked={pick.has(i.media.id)}
                    onChange={() => setPick((s) => { const n = new Set(s); if (n.has(i.media.id)) n.delete(i.media.id); else n.add(i.media.id); return n; })} />
                  <span className="truncate">{displayTitle(i.media.title)}</span>
                </label>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={field}>
              {[[1, "1 час"], [3, "3 часа"], [24, "сутки"], [72, "3 дня"]].map(([h, l]) => <option key={h} value={h}>{l}</option>)}
            </select>
            <Button size="sm" variant="primary" disabled={pick.size < 2} onClick={async () => { if (await act({ action: "poll-create", options: [...pick], hours })) setCreating(false); }}>Запустить</Button>
            <Button size="sm" variant="ghost" onClick={() => setCreating(false)}>Отмена</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- управление

const PERMISSION_LABELS: Record<keyof GroupPermissions, string> = {
  suggest: "Предлагать аниме", queue: "Добавлять и убирать из очереди", reorder: "Менять порядок",
  vote: "Голосовать", schedule: "Назначать и отменять сеансы", play: "Управлять воспроизведением",
  host: "Предоставлять свои файлы", invite: "Приглашать участников",
};
function Control({ plan, list, me, act }: { plan: Plan; list: SharedListDetail; me: number; act: Act }) {
  const [draft, setDraft] = useState<GroupPermissions | null>(null);
  const [saving, setSaving] = useState(false);
  const owner = list.ownerId === me;
  return <div className="space-y-4">
    {plan.legacyPermissions && <p className="text-sm text-gray-400">Сейчас действуют прежние права комнаты. Сохраните настройки, чтобы перейти к отдельным разрешениям.</p>}
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-x-8 gap-y-3">
      {GROUP_CAPABILITIES.map(key => <label key={key} className="flex items-center justify-between gap-3 text-sm">
        <span>{PERMISSION_LABELS[key]}{key === "host" && <span className="block text-xs text-gray-400">Раздача только с разрешения владельца устройства</span>}</span>
        <select aria-label={PERMISSION_LABELS[key]} className={field} disabled={!owner || saving} value={(draft ?? plan.permissions)[key]} onChange={e => setDraft({ ...(draft ?? plan.permissions), [key]: e.target.value as "all" | "owner" })}>
          <option value="all">Все участники</option><option value="owner">Организатор</option>
        </select>
      </label>)}
    </div>
    {plan.legacyPermissions && owner && <details><summary className="cursor-pointer text-sm text-gray-400">Прежний пресет и персональные пульты</summary>
      <div className="mt-3 space-y-2"><div className="flex gap-2">{(["equal", "host"] as const).map(preset => <Button key={preset} size="sm" disabled={plan.preset === preset} onClick={() => act({ action: "preset", preset })}>{preset === "equal" ? "Все управляют" : "Организатор"}</Button>)}</div>
      {plan.preset === "host" && list.members.filter(m => m.status === "member" && m.id !== list.ownerId).map(m => <div key={m.id} className="flex items-center gap-2"><PersonIdentity user={m} className="flex-1" /><Button size="sm" onClick={() => act({ action: "grant", userId: m.id, control: !plan.control.includes(m.id) })}>{plan.control.includes(m.id) ? "Забрать пульт" : "Дать пульт"}</Button></div>)}</div>
    </details>}
    <p className="text-xs text-gray-400">Создание и завершение голосований, изменение прав — у организатора. Разрешение хостинга не включает раздачу чужих файлов.</p>
    {owner && <Button size="sm" disabled={saving} onClick={async () => { setSaving(true); try { if (await act({ action: "permissions", permissions: draft ?? plan.permissions })) setDraft(null); } finally { setSaving(false); } }}>{saving ? "Сохраняем…" : "Сохранить права"}</Button>}
  </div>;
}

function History({ plan, list, media }: { plan: Plan; list: SharedListDetail; media: Map<number, MediaLite> }) {
  const past = plan.sessions.filter(s => s.status === "done" || s.status === "cancelled").reverse();
  return <section className="space-y-3 border-t border-gray-700 pt-6">
    <h3 className="text-lg font-semibold">История сеансов</h3>
    {past.length ? <ul className="grid gap-3 md:grid-cols-2">{past.map(s => {
      const m = media.get(s.anilistId); const when = formatAiring(s.startsAt);
      return <li key={s.id} className="flex gap-4 rounded-xl bg-gray-800/40 p-4">
        <Cover m={m} className="h-24 w-16" />
        <div className="min-w-0 space-y-2"><p className="text-xs text-gray-400">{when.date} · {when.time} {when.tz}</p>
          <Link className="block font-medium hover:text-accent-300" href={`/anime/${s.anilistId}`}>{m ? displayTitle(m.title) : `Тайтл #${s.anilistId}`}</Link>
          <div className="space-y-1 text-sm text-gray-400">{(s.plan?.blocks ?? legacyBlocks(s)).map(b => <p key={b.anilistId}>{media.get(b.anilistId) ? displayTitle(media.get(b.anilistId)!.title) : `#${b.anilistId}`} · серии {episodeLabel(b.episodes)}</p>)}<p>{s.status === "cancelled" ? "Отменён" : "Завершён"}</p></div>
          <RoomMemberStack members={list.members.filter(u => s.rsvp.some(r => r.userId === u.id && r.answer === "yes"))} label="Подтвердили участие (RSVP)" />
        </div>
      </li>;
    })}</ul> : <p className="text-sm text-gray-400">Здесь появятся прошедшие сеансы комнаты.</p>}
  </section>;
}
