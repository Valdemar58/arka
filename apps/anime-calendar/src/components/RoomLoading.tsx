import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { Skel } from "./ui";
import styles from "./RoomLayout.module.css";

const sectionTitles = {
  settings: "Настройки комнаты",
  votes: "Прошлые голосования",
  lists: "Списки комнаты",
  queue: "Очередь комнаты",
  sessions: "История сеансов",
  hosts: "Готовность хостов",
  session: "Назначить сеанс",
};

export function isRoomSection(value: string | null): value is keyof typeof sectionTitles {
  return value !== null && Object.hasOwn(sectionTitles, value);
}

export function roomFrame(view: string | null | undefined) {
  const width = view === "hosts" || view === "session" ? "page-wide" : "page-standard";
  return `${styles.room} ${width} space-y-5`;
}

export function roomSectionTitle(view: keyof typeof sectionTitles, editing: boolean) {
  return view === "session" && editing ? "Редактировать сеанс" : sectionTitles[view];
}

function Rows({ count = 3 }: { count?: number }) {
  return <div className="divide-y divide-gray-700/80">
    {Array.from({ length: count }, (_, index) => <div key={index} className="flex items-center gap-2.5 py-2">
      <Skel className="h-11 w-8 shrink-0 rounded-md"/>
      <div className="min-w-0 flex-1 space-y-2"><Skel className="h-3.5 w-[min(75%,16rem)]"/><Skel className="h-2.5 w-[min(50%,10rem)]"/></div>
      <Skel className="h-4 w-16 shrink-0"/>
    </div>)}
  </div>;
}

function SessionCard({ compact = false }: { compact?: boolean }) {
  return <div className={styles.session} data-compact={compact || undefined}>
    <div className={styles.sessionTop}>
      <div className={styles.covers} data-count={2}><Skel className={styles.cover}/><Skel className={styles.cover}/></div>
      <div className="min-w-0 space-y-2">
        <Skel className="h-5 w-28 max-w-full"/>
        <div className="flex flex-wrap gap-x-6 gap-y-2">{[0, 1].map(index=><div key={index} className="space-y-1">
          <Skel className="h-2.5 w-16"/><Skel className="h-5 w-28 max-w-full"/>
        </div>)}</div>
      </div>
      {!compact&&<Skel className="size-9 self-start rounded-lg"/>}
    </div>
    {!compact&&<>
      <div className="border-t border-white/15">
        {[0, 1].map(index=><div key={index}>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0 flex-1 space-y-2"><Skel className="h-3.5 w-3/4 max-w-64"/><Skel className="h-2.5 w-20"/></div>
            <Skel className="h-3 w-20 shrink-0"/>
          </div>
          {index===0&&<Skel className="my-1.5 h-8 w-full rounded-md"/>}
        </div>)}
      </div>
      <div className="flex items-center justify-between gap-3 pt-1"><Skel className="h-6 w-24 rounded-full"/><Skel className="h-7 w-32 rounded-full"/></div>
    </>}
  </div>;
}

export function RoomListLoading() {
  return <div aria-busy="true" className={styles.listGrid}>
    {Array.from({length:6},(_,i)=><div key={i} className="flex items-start gap-3 rounded-xl bg-gray-800/50 p-3 ring-1 ring-gray-700">
      <Skel className="aspect-[2/3] w-16 shrink-0 rounded-lg sm:w-20"/>
      <div className="min-w-0 flex-1 space-y-3"><Skel className="h-5 w-3/4"/><Skel className="h-6 w-24 max-w-full"/></div>
    </div>)}
  </div>;
}

function SectionBody({ view }: { view: keyof typeof sectionTitles }) {
  switch (view) {
    case "queue": return <div className={styles.pagePanel}><Rows/></div>;
    case "lists": return <div className="space-y-4">
      <div className="flex flex-wrap gap-2">{[0,1,2,3,4,5].map(index=><Skel key={index} className="h-7 w-20 rounded-lg"/>)}</div>
      <Skel className="h-9 w-full max-w-sm rounded-lg"/><RoomListLoading/>
    </div>;
    case "hosts": return <div className="space-y-3"><SessionCard compact/><Skel className="h-3 w-52 max-w-full"/>
      <div className={styles.hostGrid}>{[0,1].map(index=><div key={index} className={styles.pagePanel}><Rows count={2}/></div>)}</div>
    </div>;
    case "session": return <div className="space-y-8">
      <div className={styles.editorGrid}>
        <section><Skel className="h-40 w-full rounded-xl"/></section>
        <div className="space-y-3"><Skel className="h-8 w-40"/><div className={styles.pagePanel}><Skel className="h-[34px] w-full"/><Rows/></div></div>
        <aside><Skel className="h-24 w-full rounded-xl"/></aside>
      </div><Skel className="h-14 w-full rounded-xl"/>
    </div>;
    case "settings": return <div className={styles.settingsGrid}>
      <nav>{[0,1,2,3].map(index=><Skel key={index} className="h-8 w-24"/>)}</nav>
      <div className="space-y-4"><Skel className="h-40 w-full rounded-xl"/><Skel className="h-44 w-full rounded-xl"/></div>
    </div>;
    case "votes": return <div className={styles.voteGrid}>
      <div className={styles.pagePanel}><Rows count={2}/></div><div className={styles.pagePanel}><PollRows/></div>
    </div>;
    case "sessions": return <div className={styles.pagePanel}><Rows/></div>;
  }
}

function PollRows() {
  return <div className="grid gap-1.5"><Skel className="mb-1.5 h-3 w-32"/><Skel className="h-12 w-full rounded-lg"/><Skel className="h-12 w-full rounded-lg"/></div>;
}

export function RoomPlanLoading({ view, roomName, editing = false }: { view?: keyof typeof sectionTitles; roomName?: string; editing?: boolean }) {
  return <div role="status" className="motion-reduce:[&_.animate-pulse]:animate-none">
    <span className="sr-only">Загружаем комнату…</span>
    {view ? <section className={styles.subpage} aria-hidden="true">
      <div className={styles.crumb}><span className={styles.back}><ArrowLeftIcon className="size-4"/>Назад в комнату</span>{roomName ? <span className="min-w-0 truncate" title={roomName}>{roomName}</span> : <Skel className="h-3 w-24"/>}</div>
      <header className={styles.subpageHeader}><h1 className="font-bold tracking-tight">{roomSectionTitle(view, editing)}</h1></header>
      <SectionBody view={view}/>
    </section> : <div className="min-w-0 space-y-5" aria-hidden="true">
      <section className="min-w-0 space-y-2">
        <div className="flex min-h-9 items-center justify-between gap-2"><h2 className="text-base font-semibold">Сеансы комнаты</h2><Skel className="h-9 w-36 rounded-lg"/></div>
        <SessionCard/>
      </section>
      <div className={styles.columns}>
        <div className={styles.column}>
          <section><h2 className={`${styles.sectionTitle} mb-2 flex min-h-9 items-center`}>План комнаты</h2><h3 className="mb-1 text-[13px] font-semibold">Очередь</h3><Rows/><Skel className="mt-4 h-3 w-24"/></section>
          <section className={styles.ruled}><h2 className={styles.sectionTitle}>Списки комнаты</h2><Rows count={2}/></section>
          <section className={styles.ruled}><h2 className={styles.sectionTitle}>Последний сеанс</h2><Rows count={1}/></section>
        </div>
        <div className={styles.column}>
          <section className={`${styles.panel} space-y-3 rounded-xl p-4`}><h2 className={`${styles.sectionTitle} flex min-h-9 items-center`}>Голосование</h2><PollRows/><Skel className="mt-2 h-3 w-28"/></section>
          <section className={`${styles.ruled} space-y-2`}><h2 className={styles.sectionTitle}>Хосты</h2>
            <div className="flex items-center gap-2"><Skel className="h-[26px] w-[18px] shrink-0"/><Skel className="h-3.5 w-48"/></div>
            {[0,1].map(index=><div key={index} className="flex min-h-6 items-center gap-2 pl-[26px]">
              <Skel className="size-5 shrink-0 rounded-full"/><Skel className="h-3 w-24"/><Skel className="ml-auto h-1 w-16 shrink-0 rounded-full"/>
            </div>)}
          </section>
        </div>
      </div>
    </div>}
  </div>;
}

export function RoomPageLoading({ view = null, editing = false }: { view?: string | null; editing?: boolean }) {
  const section = process.env.NEXT_PUBLIC_GROUP_PLANNING_UI !== "0" && isRoomSection(view) ? view : undefined;
  return <div className={roomFrame(section)}>
    {!section&&<div aria-hidden="true" className="flex items-center gap-3">
      <Skel className="size-[52px] shrink-0 rounded-xl"/>
      <div className="min-w-0 flex-1 space-y-2"><Skel className="h-7 w-56"/><Skel className="h-6 w-24 rounded-full"/></div>
      <Skel className="h-8 w-16 shrink-0 rounded-lg"/>
    </div>}
    <RoomPlanLoading view={section} editing={editing}/>
  </div>;
}
