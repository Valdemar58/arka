"use client";
import { useRef, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ChartBarIcon, EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import type { ArchivedPoll, GroupPlan, GroupPoll, RoomArchivePage } from "@/lib/groups";
import type { MediaLite, SharedListDetail } from "@/lib/types";
import { displayTitle } from "@/lib/schedule";
import { localDateTime, localTimeCandidates } from "@/lib/session-plan";
import { RoomFooterLink, roomHref, type RoomAct } from "./RoomSessionCard";
import { RoomDateFields, dateInputClass, localDateInput, splitLocalDate } from "./RoomDateFields";
import { RoomMemberStack } from "./RoomMemberStack";
import { RoomPoster } from "./RoomPoster";
import { Button, ErrorBox, Modal, Skel, cx } from "./ui";
import { api, useSharedList } from "@/lib/client";
import styles from "./RoomLayout.module.css";

const dateLabel = (t:number) => new Date(t*1000).toLocaleString("ru-RU",{day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"});
const title = (list:SharedListDetail,id:number) => {
  const media=list.items.find(i=>i.media.id===id)?.media ?? list.planMedia?.find(m=>m.id===id);
  return media ? displayTitle(media.title) : `Тайтл #${id}`;
};
const shortButton="grid size-9 place-items-center rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-300";
function BallotResults({ poll,list }: { poll:GroupPoll;list:SharedListDetail }) {
  const total=poll.options.reduce((sum,option)=>sum+option.votes.length,0);
  return <ul aria-label="Результаты голосования" className="space-y-1.5">{poll.options.map(option=>{
    const name=title(list,option.anilistId);
    const votes=option.votes.length;
    const share=total?100*votes/total:0;
    const won=poll.winner===option.anilistId;
    return <li key={option.anilistId} data-winner={won||undefined} className={cx(styles.ballotOption,"relative isolate grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 rounded-lg border p-2.5")}>
      <div role="progressbar" aria-label={won?`${name}, победивший вариант`:name} aria-valuenow={Math.round(share)} aria-valuetext={`Голосов: ${votes} из ${total}`}
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[7px]">
        <span className="block h-full bg-accent-400/20" style={{width:`${share}%`}}/>
      </div>
      <p className="line-clamp-2 min-w-0 break-words text-[13px] font-semibold" title={name}>{name}</p>
      <div className="flex items-center justify-end gap-2">
        <RoomMemberStack members={option.votes.map(id=>list.members.find(member=>member.id===id)??{id,name:`Участник #${id}`,unavailable:true})} label={`Голоса за «${name}»`} limit={3} compact showHeading={false}/>
        <span aria-hidden className="min-w-4 text-right text-xs text-gray-300 tabular-nums">{votes}</span>
      </div>
    </li>;
  })}</ul>;
}
function Ballot({ poll,list,act }: { poll:GroupPoll;list:SharedListDetail;act:RoomAct }) {
  const [selected,setSelected]=useState<number[]>([]);
  const [busy,setBusy]=useState(false);
  return <form className="space-y-3" onSubmit={async e=>{
    e.preventDefault(); if(!selected.length||busy)return;
    setBusy(true);try {await act({action:"poll-submit",pollId:poll.id,options:selected});}finally{setBusy(false);}
  }}>
    <fieldset className="min-w-0 space-y-1.5" disabled={busy}>
      <legend className={poll.singleChoice?"sr-only":"text-xs text-gray-400"}>{poll.singleChoice?"Варианты голосования":"Можно выбрать несколько вариантов"}</legend>
      {poll.options.map(o=><label key={o.anilistId} className={cx(styles.ballotOption,"flex cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 text-[13px] font-semibold has-checked:border-accent-400 has-checked:bg-accent-500/10")}>
        <input type={poll.singleChoice?"radio":"checkbox"} name="ballot" className="shrink-0 accent-accent-500" checked={selected.includes(o.anilistId)}
          onChange={e=>setSelected(poll.singleChoice?[o.anilistId]:e.target.checked?[...selected,o.anilistId]:selected.filter(id=>id!==o.anilistId))}/>
        <span className="line-clamp-2 min-w-0 break-words" title={title(list,o.anilistId)}>{title(list,o.anilistId)}</span>
      </label>)}
    </fieldset>
    <Button type="submit" variant="primary" disabled={!selected.length||busy}>Проголосовать</Button>
  </form>;
}
function PollEditor({ poll,list,onClose,act }: {poll?:GroupPoll;list:SharedListDetail;onClose:()=>void;act:RoomAct}) {
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [fields,setFields]=useState(()=>splitLocalDate(localDateTime(poll?.closesAt??Math.ceil((Date.now()/1000+86400)/60)*60,zone)));
  const [chosen,setChosen]=useState(()=>new Set(poll?.options.map(o=>o.anilistId)));
  const [single,setSingle]=useState(poll?.singleChoice??true);
  const [search,setSearch]=useState("");
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const candidates=localTimeCandidates(localDateInput(fields.date,fields.time),zone);
  const deadline=candidates.includes(poll?.closesAt??0)?poll!.closesAt:candidates[0];
  const matched=list.items.filter(i=>i.state!=="dropped"&&title(list,i.media.id).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  return <form className="space-y-4" onSubmit={async e=>{
    e.preventDefault();setBusy(true);setFailed(false);
    try {if(await act({action:poll?"poll-edit":"poll-create",pollId:poll?.id,closesAt:deadline,options:[...chosen],singleChoice:single}))onClose();else setFailed(true);}
    finally{setBusy(false);}
  }}>
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <section className="min-w-0 space-y-2"><h3 className="text-sm font-semibold">Варианты</h3>
        <input className={dateInputClass} type="search" aria-label="Поиск вариантов" placeholder="Найти тайтл" value={search} onChange={e=>setSearch(e.target.value)}/>
        <div className="max-h-64 space-y-1.5 overflow-y-auto">{matched.map(i=><label key={i.media.id} className={cx(styles.ballotOption,"grid cursor-pointer grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border p-2 text-sm font-medium has-checked:border-accent-400/55 has-checked:bg-accent-500/15")}>
          <RoomPoster media={i.media} className="h-8 w-6 text-[9px]"/>
          <span className="line-clamp-2 min-w-0 break-words" title={title(list,i.media.id)}>{title(list,i.media.id)}</span><input type="checkbox" className="accent-accent-500" disabled={busy||poll?.locked} checked={chosen.has(i.media.id)}
            onChange={e=>setChosen(prev=>{const next=new Set(prev);if(e.target.checked)next.add(i.media.id);else next.delete(i.media.id);return next;})}/>
        </label>)}{!matched.length&&<p className="text-sm text-gray-400">Тайтлы не найдены.</p>}</div>
      </section>
      <section className="min-w-0 space-y-3 border-t border-gray-700 pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
        <fieldset disabled={busy||poll?.locked}><legend className="mb-2 text-sm font-semibold">Тип выбора</legend><div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-900 p-1">
          {[true,false].map(flag=><label key={String(flag)} className="relative cursor-pointer"><input type="radio" name="poll-mode" checked={single===flag} onChange={()=>setSingle(flag)} className="peer sr-only"/>
            <span className="grid min-h-9 place-items-center rounded p-1.5 text-center text-xs peer-checked:bg-accent-500/25 peer-focus-visible:outline-2 peer-focus-visible:outline-accent-300">{flag?"Один вариант":"Несколько вариантов"}</span></label>)}
        </div></fieldset>
        <RoomDateFields {...fields} zone={zone} title="Завершение голосования" onChange={(date,time)=>setFields({date,time})}/>
        {poll?.locked&&<p className="text-xs text-gray-400">Голоса уже есть. Можно изменить срок завершения.</p>}
        {(!deadline||deadline<=Date.now()/1000)&&<p className="text-xs text-warning-200">Укажите будущие дату и время.</p>}
      </section>
    </div>
    {failed&&<p role="alert" className="text-sm text-negative-200">Не удалось сохранить голосование. Проверьте варианты и срок завершения.</p>}
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-700 pt-3">
      <span className="text-xs text-gray-400">{chosen.size<2?"Выберите не меньше двух тайтлов":`Выбрано ${chosen.size}`}</span>
      <Button type="submit" variant="primary" size="sm" disabled={busy||chosen.size<2||!deadline||deadline<=Date.now()/1000}>{poll?"Сохранить изменения":"Начать голосование"}</Button>
    </div>
  </form>;
}
export function PollArchive({list}:{list:SharedListDetail}) {
  const [picked,setPicked]=useState<number|null>(null);
  const resultPanel=useRef<HTMLElement>(null);
  const path=`/api/shared-lists/${list.id}/group`;
  const archive=useInfiniteQuery({
    queryKey:["group",list.id,"polls"],initialPageParam:0,
    queryFn:({pageParam,signal})=>api<RoomArchivePage<ArchivedPoll>>(`${path}?scope=polls&offset=${pageParam}`,{signal}),
    getNextPageParam:last=>last.next??undefined,staleTime:15_000,
  });
  const pages=archive.data?.pages??[];
  const items=[...new Map(pages.flatMap(page=>page.items.map(item=>[item.id,item] as const))).values()];
  const current=items.find(item=>item.id===picked)??items[0];
  const names=new Map(pages.flatMap(page=>page.media.map(media=>[media.id,displayTitle(media.title)] as const)));
  const result=useQuery({
    queryKey:["group",list.id,"poll-result",current?.id],enabled:Boolean(current&&!current.cancelled),
    queryFn:({signal})=>api<{poll:GroupPoll;media:MediaLite[]}>(`${path}?scope=poll-result&poll=${current!.id}`,{signal}),
    staleTime:15_000,
  });
  return <div className={styles.voteGrid}>
    <section className={cx(styles.panel,"space-y-2 rounded-xl p-4")}>
      <h2 className="font-semibold">Завершённые</h2>
      {archive.error&&<div className="space-y-2"><ErrorBox error={archive.error}/><Button size="sm" onClick={()=>void (archive.isFetchNextPageError?archive.fetchNextPage():archive.refetch())}>Повторить</Button></div>}
      {archive.isPending?<div aria-busy="true" className="space-y-2">{[0,1,2].map(key=><Skel className="h-14 w-full" key={key}/>)}</div>
        :!archive.error&&!items.length&&<p className="text-sm text-gray-400">Завершённых голосований пока нет.</p>}
      {items.map(p=><button type="button" key={p.id} aria-current={p.id===current?.id||undefined} onClick={e=>{
        setPicked(p.id);
        const panel = resultPanel.current;
        if (panel && panel.getBoundingClientRect().top >= e.currentTarget.getBoundingClientRect().bottom) panel.scrollIntoView({block:"start"});
      }} className="block w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-gray-700/70 aria-current:bg-gray-700/70">
        <span className="line-clamp-2 break-words" title={p.winner?names.get(p.winner):undefined}>{p.cancelled?"Голосование отменено":p.winner?names.get(p.winner)??`Тайтл #${p.winner}`:"Без победителя"}</span><small className="text-gray-400">{dateLabel(p.closedAt)}</small>
      </button>)}
      {archive.hasNextPage&&!archive.isFetchNextPageError&&<Button size="sm" className="w-full" disabled={archive.isFetchingNextPage} onClick={()=>void archive.fetchNextPage()}>{archive.isFetchingNextPage?"Загрузка…":"Показать ещё голосования"}</Button>}
    </section>
    {current&&<section ref={resultPanel} className={cx(styles.panel,"scroll-mt-32 space-y-3 rounded-xl p-4")}>
      <h2 className="font-semibold">Итоги голосования</h2>
      {current.cancelled?<p className="text-sm text-gray-400">Отменено. Победителя нет.</p>
        :result.error?<div className="space-y-2"><ErrorBox error={result.error}/><Button size="sm" onClick={()=>void result.refetch()}>Повторить</Button></div>
          :result.data?<BallotResults poll={result.data.poll} list={{...list,planMedia:result.data.media}}/>
            :<div className="space-y-2" aria-busy="true"><Skel className="h-10 w-full"/><Skel className="h-10 w-full"/></div>}
    </section>}
  </div>;
}

export function RoomPoll({ plan,list,me,act }: {plan:GroupPlan;list:SharedListDetail;me:number;act:RoomAct}) {
  const [mode,setMode]=useState<"create"|"edit"|"close"|"cancel"|null>(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const archive=plan.pollHistory??[];
  const full = useSharedList(list.id, false, mode === "create" || mode === "edit");
  const poll=plan.poll?.closedAt===null?plan.poll:null;
  const voted=poll?.options.some(o=>o.votes.includes(me));
  const previous=archive[0]??(plan.poll?.closedAt ? plan.poll : undefined);
  const modalTitle=mode==="edit"?"Редактирование голосования":mode==="close"?"Подвести итог":mode==="cancel"?"Отменить голосование?":"Новое голосование";
  return <section className={cx(styles.panel,"min-w-0 space-y-3 rounded-xl p-4")}>
    <div className="flex items-center justify-between gap-2"><h2 className={styles.sectionTitle}>Голосование</h2>
      {plan.canPoll&&(poll?<details className="relative">
        <summary aria-label="Действия голосования" title="Действия голосования" className={shortButton+" cursor-pointer list-none"}><EllipsisHorizontalIcon className="size-5"/></summary>
        <div className="absolute right-0 z-10 mt-1 grid w-48 rounded-lg bg-gray-800 p-1 shadow-xl ring-1 ring-gray-700">
          {([["edit","Редактирование"],["close","Подвести итог сейчас"],["cancel","Отмена"]] as const).map(([key,label])=><button type="button" key={key} className={cx("rounded px-2 py-2 text-left text-sm hover:bg-gray-700",key==="cancel"&&"text-negative-200")} onClick={e=>{e.currentTarget.closest("details")!.open=false;setFailed(false);setMode(key);}}>{label}</button>)}
        </div>
      </details>:<button type="button" title="Новое голосование" aria-label="Новое голосование" className={shortButton} onClick={()=>setMode("create")}><ChartBarIcon className="size-5"/></button>)}
    </div>
    {poll?<><p className="text-xs text-gray-400">До {dateLabel(poll.closesAt)}</p>{voted?<BallotResults poll={poll} list={list}/>:plan.capabilities.vote?<Ballot key={poll.id} poll={poll} list={list} act={act}/>:<p className="text-sm text-gray-400">Голосование доступно организатору.</p>}</>
      :previous&&!previous.cancelled?<><p className="text-xs text-gray-400">Завершено {dateLabel(previous.closedAt??previous.closesAt)}</p><BallotResults poll={previous} list={list}/>{!previous.winner&&<p className="text-xs text-gray-400">Без победителя</p>}</>
      :<p className="text-sm text-gray-300">{previous?.cancelled?"Голосование отменено":"Активного голосования нет."}</p>}
    <RoomFooterLink href={roomHref(list.id,"votes")}>Все голосования</RoomFooterLink>
    <Modal open={mode!==null} onClose={()=>{if(!busy)setMode(null);}} title={modalTitle} wide={mode==="create"||mode==="edit"}>
      {(mode==="create"||mode==="edit")&&(full.data
        ? <PollEditor list={full.data} act={act} poll={mode==="edit"?poll??undefined:undefined} onClose={()=>setMode(null)}/>
        : full.error ? <Button onClick={()=>void full.refetch()}>Повторить загрузку тайтлов</Button>
          : <p role="status" className="text-sm text-gray-400">Загружаем тайтлы…</p>)}
      {(mode==="cancel"||mode==="close")&&poll&&<div className="space-y-3">
        <p className="text-sm text-gray-300">{mode==="cancel"?"Голосование закроется без победителя. Очередь останется прежней.":"Победивший тайтл добавится в очередь."}</p>
        {failed&&<p role="alert" className="text-sm text-negative-200">Не удалось завершить действие.</p>}
        <Button size="sm" disabled={busy} variant={mode==="cancel"?"danger":"primary"} onClick={async()=>{setBusy(true);try {if(await act({action:mode==="cancel"?"poll-cancel":"poll-close",pollId:poll.id}))setMode(null);else setFailed(true);}finally{setBusy(false);}}}>{mode==="cancel"?"Отменить голосование":"Завершить голосование"}</Button>
      </div>}
    </Modal>
  </section>;
}
