"use client";
import { Cog6ToothIcon, PlayIcon, PlusIcon, TrashIcon, UserPlusIcon, UsersIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, usePeople, useSharedList, useTogether } from "@/lib/client";
import { LIST_LABELS } from "@/lib/labels";
import { displayTitle } from "@/lib/schedule";
import { ago } from "@/lib/time";
import type { ListPage, MediaLite, SharedItem, SharedListDetail } from "@/lib/types";
import { useListScroll, useListSearch } from "@/lib/useListPaging";
import { UserAvatar, PersonIdentity } from "./PersonPreview";
import { useHoverCard } from "./HoverCard";
import { Img } from "./Img";
import { useConfirm } from "./Dialogs";
import { GroupPlan } from "./GroupPlan";
import { isRoomSection, roomFrame, RoomListLoading, RoomPageLoading } from "./RoomLoading";
import { AvatarImageEditor } from "./AvatarEditor";
import { roomHref } from "./RoomSessionCard";
import { RoomMemberStack } from "./RoomMemberStack";
import { GroupsTitle } from "./SharedListsView";
import { Button, EmptyState, ErrorBox, Modal, cx } from "./ui";
import { WatchTogetherDialog } from "./WatchTogetherDialog";
import styles from "./RoomLayout.module.css";
import { RoomTitlePicker } from "./RoomTitlePicker";

// Группа (общий список): участники, план группы (сеансы, очередь, голосование, пульт — GroupPlan), тайтлы с живыми
// статусами каждого, «Посмотрели вместе», добавление поиском.

const TABS = [["proposed", "Предложено"], ["watching", "Смотрим"], ["planned", "Запланировано"], ["done", "Просмотрено"], ["dropped", "Брошено"]] as const;
type Tab = (typeof TABS)[number][0];

function RestoreRoomList({scope,pages,hasMore,busy,load}: {scope:string;pages:number;hasMore:boolean;busy:boolean;load:()=>void}) {
  useListScroll(scope,pages,hasMore,busy,load);
  return null;
}

function memberText(s: SharedItem["members"][number], total: number | null) {
  if (s.hidden) return "скрыто";
  if (!s.status) return "—";
  if (s.status === "completed") return "досмотрел";
  if (s.episodes > 0) return `${s.episodes}${total ? `/${total}` : ""}`;
  return LIST_LABELS[s.status].toLowerCase();
}

function ItemRow({ item, list, onTogether, onRemove, onState }: { item: SharedItem; list: SharedListDetail; onTogether: () => void; onRemove: () => void; onState: (action:string) => void }) {
  const m = item.media;
  const hover = useHoverCard(m);
  const name = (id: number | null) => list.members.find((x) => x.id === id)?.name;
  return (
    <li className="flex gap-3 rounded-xl bg-gray-800/50 p-3 ring-1 ring-gray-700">
      <Link {...hover} data-list-title href={`/anime/${m.id}`} className="relative aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-lg sm:w-20" style={{ backgroundColor: m.coverImage.color ?? undefined }}>
        {m.coverImage.large && <Img src={m.coverImage.large} size="thumb" className="absolute inset-0 h-full w-full object-cover" />}
      </Link>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-start gap-2">
          <Link data-list-title href={`/anime/${m.id}`} className="min-w-0 flex-1 font-semibold leading-snug hover:text-indigo-300">{displayTitle(m.title)}</Link>
          <button disabled={!list.capabilities?.queue} onClick={onRemove} aria-label="Убрать из списка" title="Убрать из списка" className="rounded p-1 text-gray-500 hover:bg-gray-700 hover:text-gray-200 disabled:hidden"><TrashIcon className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {item.members.map((s) => {
            const who = list.members.find((x) => x.id === s.userId);
            if (!who) return null;
            return (
              <span key={s.userId} title={s.updatedAt ? `${who.name}: ${ago(s.updatedAt)}` : who.name}
                className={cx("inline-flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-xs ring-1",
                  s.status === "completed" ? "bg-green-500/10 text-green-200 ring-green-500/30"
                    : s.status && !s.hidden ? "bg-indigo-500/10 text-indigo-200 ring-indigo-500/30" : "bg-gray-800 text-gray-400 ring-gray-700")}>
                <UserAvatar user={who} className="h-5 w-5 text-[10px]" />
                {memberText(s, m.episodes)}
              </span>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {item.state !== "proposed" && item.state !== "done" && (
            <Button size="sm" className="max-w-full max-sm:h-auto max-sm:min-h-7 max-sm:py-1" onClick={onTogether}>
              <UsersIcon className="h-4 w-4 shrink-0" />
              <span className="whitespace-normal">Личные отметки с друзьями</span>
            </Button>
          )}
          {list.capabilities?.queue&&<Button size="sm" variant="ghost" onClick={()=>onState(item.state==="proposed"?"title-accept":item.state==="dropped"?"title-restore":"title-drop")}>{item.state==="proposed"?"Принять в планы":item.state==="dropped"?"Вернуть в планы":"Брошено"}</Button>}
          <span className="text-xs text-gray-500">добавил{name(item.addedBy) ? ` ${name(item.addedBy)}` : "и"} {ago(item.addedAt)}</span>
        </div>
      </div>
    </li>
  );
}

/** Окно «Посмотрели вместе» для тайтла из списка (состояние подгружается при открытии). */
function TogetherFor({ media, onClose }: { media: MediaLite; onClose: () => void }) {
  const { data } = useTogether(media.id);
  if (!data) return null;
  return <WatchTogetherDialog media={media} state={data} open onClose={onClose} />;
}

export function SharedListView({ id }: { id: number }) {
  const { params, search, query, change } = useListSearch();
  const legacy=process.env.NEXT_PUBLIC_GROUP_PLANNING_UI==="0";
  const view = params.get("view");
  const paged = view === "lists" && !legacy;
  const header = !legacy && (paged || view === "votes" || view === "sessions" || view === "hosts" || view === "settings");
  const { data: list, isLoading, error } = useSharedList(id, header ? "header" : !legacy && !isRoomSection(view) ? "summary" : false);
  const { data: people } = usePeople();
  const qc = useQueryClient();
  const router = useRouter();
  const confirm = useConfirm();
  const [together, setTogether] = useState<MediaLite | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const [invite, setInvite] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [adding,setAdding]=useState(false);
  const requested=params.get("tab");
  const tab=TABS.some(([t])=>t===requested)?requested as Tab:"all";
  const page = useInfiniteQuery({
    queryKey: ["shared-list", id, "items", tab, query],
    queryFn: ({ pageParam, signal }) => api<ListPage<SharedItem>>(
      `/api/shared-lists/${id}?${new URLSearchParams({scope:"items",tab,q:query,offset:String(pageParam)})}`, {signal},
    ),
    enabled: paged && Boolean(list && list.role !== "invited"),
    initialPageParam: 0, getNextPageParam: last=>last.next??undefined, staleTime:15_000,
  });
  const ids = useQuery({
    queryKey: ["shared-list", id, "ids"], queryFn: () => api<number[]>(`/api/shared-lists/${id}?scope=ids`),
    enabled: adding && Boolean(list && list.role !== "invited"), staleTime:15_000,
  });

  if (isLoading) return <RoomPageLoading view={params.get("view")} editing={!!Number(params.get("session"))}/>;
  if (error || !list) return <ErrorBox error={error} />;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["shared-list", id] });
    void qc.invalidateQueries({ queryKey: ["shared-lists"] });
    void qc.invalidateQueries({ queryKey: ["group", id] });
  };
  const action = async (body: { action: string; userId?: number }) => {
    setErr(null);
    try { await api(`/api/shared-lists/${id}`, { method: "POST", json: body }); } catch (e) { setErr(e); return; }
    if (body.action === "leave" || body.action === "decline") { refresh(); router.push("/groups"); return; }
    refresh();
  };
  const owner = list.role === "owner";
  const friendsOut = (people ?? []).filter((p) => p.state === "friends" && !list.members.some((m) => m.id === p.id));
  const onlySection=isRoomSection(params.get("view"))&&!legacy&&list.role!=="invited";
  const items = paged ? [...new Map(page.data?.pages.flatMap(part=>part.items.map(item=>[item.media.id,item] as const))).values()]
    : list.items.filter(i=>(tab==="all"||i.state===tab)&&displayTitle(i.media.title).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const icon="grid size-9 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-300";
  const avatar=list.avatarRevision?<img src={`/api/shared-lists/${id}/avatar?v=${list.avatarRevision}`} alt="" className="size-full rounded-xl object-cover"/>:<span className="grid size-full place-items-center rounded-xl bg-accent-500/15 text-accent-200"><span className="grid size-[18px] place-items-center rounded-[3px] border border-current"><PlayIcon className="size-3"/></span></span>;
  const editableAvatar=<span className="block size-[52px] shrink-0"><AvatarImageEditor endpoint={`/api/shared-lists/${id}/avatar`} image={avatar} canRemove={Boolean(list.avatarRevision)} square onChanged={refresh}/></span>;
  const inviteButton=<button type="button" className={icon} title="Пригласить" aria-label="Пригласить" onClick={()=>setInvite(true)}><UserPlusIcon className="size-4"/></button>;
  const leave=<Button size="sm" variant="ghost" onClick={async()=>{if(await confirm({title:`Покинуть «${list.name}»?`,text:"Для возвращения потребуется приглашение.",confirm:"Покинуть",danger:true}))await action({action:"leave"});}}>Покинуть</Button>;
  const details=<>
    <section id="room-general" className="scroll-mt-20 space-y-3 rounded-xl bg-gray-800/45 p-4">
      <h3 className="font-semibold">Общие</h3>
      <form className="flex flex-wrap items-end gap-2" onSubmit={async e=>{
        e.preventDefault();try{await api(`/api/shared-lists/${id}`,{method:"PATCH",json:{name:rename??list.name}});setRename(null);refresh();}catch(e){setErr(e);}
      }}><label className="min-w-0 flex-1 text-sm">Название комнаты<input value={rename??list.name} onChange={e=>setRename(e.target.value)} className="form-field mt-1 block h-9 w-full px-2" required maxLength={100}/></label>
        <Button type="submit" variant="ghost" size="sm">Сохранить</Button></form>
      <div className="flex items-center gap-3 text-sm">{editableAvatar}Аватар комнаты</div>
      <Button size="sm" variant="ghost" className="text-negative-200" onClick={async()=>{
        if(!(await confirm({title:`Удалить комнату «${list.name}»?`,text:"Личные списки участников сохранятся.",confirm:"Удалить комнату",danger:true})))return;
        try{await api(`/api/shared-lists/${id}`,{method:"DELETE"});void qc.invalidateQueries({queryKey:["shared-lists"]});router.push("/groups");}catch(e){setErr(e);}
      }}>Удалить комнату</Button>
    </section>
    <section id="room-members" className="scroll-mt-20 rounded-xl bg-gray-800/45 p-4">
      <div className="flex items-center justify-between"><h3 className="font-semibold">Участники</h3>{inviteButton}</div>
      <ul className="divide-y divide-gray-700">{list.members.map(m=><li className="flex items-center gap-2 py-2" key={m.id}>
        <PersonIdentity user={m} link className="mr-auto min-w-0"/>
        {m.id===list.ownerId?<span className="text-xs text-gray-400">Организатор</span>:<>
          {m.status==="invited"&&<span className="text-xs text-gray-400">Приглашён</span>}
          <button type="button" className={icon} title="Убрать из комнаты" aria-label={`Убрать ${m.name}`} onClick={async()=>{
            if(await confirm({title:`Убрать ${m.name} из комнаты?`,confirm:"Убрать",danger:true}))await action({action:"remove",userId:m.id});
          }}><XMarkIcon className="size-4"/></button>
        </>}
      </li>)}</ul>
    </section>
  </>;
  const listSection=<section className="min-w-0 space-y-4">
    {paged && <RestoreRoomList scope={`room:${id}:${tab}:${query}`} pages={search.trim()===query ? page.data?.pages.length??0 : 0}
      hasMore={Boolean(page.hasNextPage&&!page.isFetchNextPageError)} busy={page.isFetching} load={()=>{void page.fetchNextPage();}}/>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label="Статус списков" className="flex flex-wrap gap-1">
        {([["all","Все"],...TABS]).map(([value,label])=><Button variant={tab===value?"primary":"ghost"} size="sm" key={value} aria-pressed={tab===value} onClick={()=>change({tab:value==="all"?null:value})}>{label}</Button>)}
      </div>
      {list.capabilities?.suggest&&<button type="button" className={icon} aria-label="Добавить тайтлы" title="Добавить тайтлы" onClick={()=>setAdding(true)}><PlusIcon className="size-4"/></button>}
    </div>
    <input type="search" maxLength={120} value={search} onChange={e=>change({q:e.target.value})} aria-label="Найти тайтл" placeholder="Найти тайтл" className="form-field h-9 w-full max-w-sm px-2 text-sm"/>
    {paged && page.isPending ? <RoomListLoading/> : paged && page.error && !items.length ? <div className="space-y-2"><ErrorBox error={page.error}/><Button size="sm" onClick={()=>void page.refetch()}>Повторить</Button></div>
    : items.length>0?<ul className={styles.listGrid}>{items.map(i=><ItemRow key={i.media.id} item={i} list={list} onTogether={()=>setTogether(i.media)}
      onState={async intent=>{try{await api(`/api/shared-lists/${id}/group`,{method:"POST",json:{action:intent,anilistId:i.media.id}});refresh();}catch(e){setErr(e);}}}
      onRemove={async()=>{try{await api(`/api/shared-lists/${id}/items?anilistId=${i.media.id}`,{method:"DELETE"});refresh();}catch(e){setErr(e);}}}/>)}</ul>:<EmptyState title={search.trim()?"Ничего не найдено":"В этом списке пока нет тайтлов"}/>}
    {paged && page.hasNextPage && <div className="space-y-2 text-center">
      {page.isFetchNextPageError && <ErrorBox error={page.error}/>}
      <Button size="sm" disabled={page.isFetchingNextPage} onClick={()=>void page.fetchNextPage()}>
        {page.isFetchingNextPage ? "Загрузка…" : page.isFetchNextPageError ? "Повторить" : "Показать ещё"}
      </Button>
    </div>}
  </section>;
  const members=list.members.filter(m=>m.status==="member");
  return <div className={roomFrame(onlySection ? view : null)}>
    {!onlySection&&<>{(legacy||list.role==="invited")&&<GroupsTitle back/>}<header className="flex flex-wrap items-center gap-3">
      {owner?editableAvatar:list.role==="member"&&<span className="block size-[52px] shrink-0">{avatar}</span>}
      <div className="min-w-0 flex-1"><h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">{list.name}</h1><div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-300"><RoomMemberStack members={members} label="Участники комнаты" limit={3}/><span>{members.length} {({one:"участник",few:"участника"} as Record<string,string>)[new Intl.PluralRules("ru").select(members.length)]??"участников"}</span></div></div>
      <div className="flex items-center gap-1">{list.capabilities?.invite&&inviteButton}{owner&&!legacy&&<Link data-room-nav scroll={false} href={roomHref(id,"settings")} title="Настройки" aria-label="Настройки" className={icon}><Cog6ToothIcon className="size-4"/></Link>}{list.role==="member"&&leave}</div>
    </header></>}
    {Boolean(err)&&<ErrorBox error={err}/>}
    {list.role==="invited"?<div className="flex flex-wrap items-center gap-2 rounded-xl bg-gray-800/60 p-4">
      <span>Вас пригласили в эту комнату.</span><Button variant="primary" size="sm" onClick={()=>void action({action:"accept"})}>Присоединиться</Button><Button size="sm" onClick={()=>void action({action:"decline"})}>Отклонить</Button>
    </div>:<GroupPlan list={list} legacy={legacy} settings={details} onAdd={list.capabilities?.suggest?()=>setAdding(true):undefined}>{listSection}</GroupPlan>}
    <Modal open={invite} onClose={()=>setInvite(false)} title="Пригласить в комнату">
      {!friendsOut.length&&<p className="text-sm text-gray-400">Все доступные друзья уже в комнате или приглашены.</p>}
      <ul className="divide-y divide-gray-700">{friendsOut.map(f=><li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1.5" key={f.id}>
        <PersonIdentity user={f} link/><button type="button" className={icon} title="Пригласить" aria-label={`Пригласить ${f.name}`} onClick={()=>void action({action:"invite",userId:f.id})}><UserPlusIcon className="size-4"/></button>
      </li>)}</ul>
    </Modal>
    {adding&&(ids.data
      ? <RoomTitlePicker title="Добавить тайтлы" action="Предложить комнате" excluded={new Set(ids.data)} onClose={()=>setAdding(false)} submit={async ids=>{try {for(const anilistId of ids) await api(`/api/shared-lists/${id}/items`,{method:"POST",json:{anilistId}});} finally {refresh();}}}/>
      : <Modal open onClose={()=>setAdding(false)} title="Добавить тайтлы">{ids.error
        ? <Button size="sm" onClick={()=>void ids.refetch()}>Повторить</Button>
        : <p role="status" className="text-sm text-gray-400">Загружаем тайтлы комнаты…</p>}</Modal>)}
    {together&&<TogetherFor media={together} onClose={()=>{setTogether(null);refresh();}}/>}
  </div>;
}
