"use client";
import { useMemo, useRef, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, ClockIcon, LockClosedIcon, PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { GroupPlan, GroupSession } from "@/lib/groups";
import { episodeAvailability, episodeCount, legacyBlocks, localDateTime, localTimeCandidates, makeBlock, sessionTimeline, type SessionBlock } from "@/lib/session-plan";
import { displayTitle } from "@/lib/schedule";
import type { SharedListDetail } from "@/lib/types";
import { Button, cx } from "./ui";
import { RoomPoster } from "./RoomPoster";
import styles from "./RoomLayout.module.css";
import { RoomDateFields, localDateInput, splitLocalDate } from "./RoomDateFields";

const field = "form-field h-[34px] min-w-0 px-2 text-sm";
const EPISODES_PER_PAGE = 48;
const TITLES_PER_PAGE = 40;
const pluralEpisodes = new Intl.PluralRules("ru");
export function SessionEditor({ plan, list, session, onDone, act }: { plan: GroupPlan; list: SharedListDetail; session?: GroupSession; onDone: () => void; act: (body: Record<string, unknown>) => Promise<boolean> }) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [fields, setFields] = useState(() => {
    if (session) return splitLocalDate(localDateTime(session.startsAt, zone));
    const last = Math.max(0, ...plan.sessions.filter(item=>item.status==="planned"&&item.startsAt>Date.now()/1000).map(item=>item.startsAt));
    const next = new Date(last ? last*1000 : Date.now());
    next.setDate(next.getDate() + (last ? 7 : 1));
    return splitLocalDate(localDateTime(next.getTime()/1000, zone));
  });
  const at = localDateInput(fields.date, fields.time);
  const [fold, setFold] = useState<number | null>(null);
  const candidates = useMemo(() => localTimeCandidates(at, zone), [at, zone]);
  const startsAt = candidates.length === 1 ? candidates[0] : candidates.includes(fold ?? -1) ? fold! : candidates.includes(session?.startsAt ?? -1) ? session!.startsAt : NaN;
  const [blocks, setBlocks] = useState<SessionBlock[]>(() => session ? structuredClone(session.plan?.blocks ?? legacyBlocks(session)) : []);
  const [skip, setSkip] = useState(session?.plan?.skipCredits ?? false);
  const [showTitles, setShowTitles] = useState(!session);
  const showPicker = showTitles || blocks.length === 0;
  const anchors = useRef<Record<number, number>>({});
  const [search, setSearch] = useState("");
  const [titleLimit, setTitleLimit] = useState(TITLES_PER_PAGE);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [revision] = useState(session?.revision);
  const [page, setPage] = useState<Record<number, number>>({});
  const drag = useRef<{ id: number; anchor: number; selected: Set<number>; selecting: boolean; available: Set<number> } | null>(null);
  const mouseHandled = useRef(false);
  const media = useMemo(() => new Map(list.items.map(i => [i.media.id, i.media])), [list.items]);
  const watchedByTitle = useMemo(() => new Map(list.items.map(i=>[i.media.id,new Set(i.watchedEpisodes)])),[list.items]);
  const title = (id: number) => media.has(id) ? displayTitle(media.get(id)!.title) : `Тайтл #${id}`;
  const timeline = sessionTimeline(blocks, startsAt, skip);
  const startDay = Number.isFinite(startsAt) ? localDateTime(startsAt,zone).slice(0,10) : "";
  const formatters = useMemo(() => ({
    time:new Intl.DateTimeFormat("ru-RU",{timeZone:zone,hour:"2-digit",minute:"2-digit"}),
    date:new Intl.DateTimeFormat("ru-RU",{timeZone:zone,day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}),
  }),[zone]);
  const fmt = (t: number) => {
    if (!Number.isFinite(t)) return "—";
    const sameDay=localDateTime(t,zone).slice(0,10)===startDay;
    return (sameDay?formatters.time:formatters.date).format(t*1000);
  };
  const patch = (id: number, fields: Partial<SessionBlock>) => setBlocks(bs => bs.map(b => b.anilistId === id ? { ...b, ...fields } : b));
  const invalid = blocks.some(b => !b.episodes.length || !media.has(b.anilistId) || b.episodes.some(ep => !episodeAvailability(media.get(b.anilistId)!, ep, startsAt).selectable) || !Number.isInteger(b.breakMinutes) || b.breakMinutes < 0 || b.breakMinutes > 240);
  const stale = session && plan.sessions.find(s => s.id === session.id)?.revision !== revision;
  const canSave = blocks.length > 0 && !invalid && Number.isFinite(startsAt) && startsAt > Date.now() / 1000 && !stale;
  const selectedTitles = new Set(blocks.map(block=>block.anilistId));
  const query = search.trim().toLocaleLowerCase();
  const options = showPicker ? list.items.filter(i => !selectedTitles.has(i.media.id) && (i.planningState !== "proposed" || plan.capabilities.queue) && title(i.media.id).toLocaleLowerCase().includes(query)) : [];
  const move = (i: number, delta: number) => setBlocks(bs => { const next = [...bs]; [next[i], next[i + delta]] = [next[i + delta], next[i]]; return next; });
  const range = (ep: number) => {
    const d = drag.current; if (!d) return;
    const next = new Set(d.selected);
    for (let n = Math.min(d.anchor, ep); n <= Math.max(d.anchor, ep); n++) if (d.available.has(n)) { if (d.selecting) next.add(n); else next.delete(n); }
    patch(d.id, { episodes: [...next].sort((a, b) => a - b) });
  };
  return <form aria-label={session ? "Редактирование сеанса" : "Новый сеанс"} onSubmit={async e => {
    e.preventDefault(); if (!canSave || saving) return; setSaving(true); setSaveFailed(false);
    try { if (await act({ action: "session-save", sessionId: session?.id, revision, startsAt, plan: { blocks, skipCredits: skip, timeZone: zone } })) onDone(); else setSaveFailed(true); }
    finally { setSaving(false); }
  }}>
    <fieldset disabled={saving} className="min-w-0 space-y-8">
    <div className={styles.editorGrid}>
      <section className={cx(styles.panel,"space-y-2 rounded-xl p-4")}>
        <RoomDateFields {...fields} zone={zone} title="Начало сеанса" onChange={(date,time)=>{setFields({date,time});setFold(null);}}/>
        {candidates.length === 0 && <p role="alert" className="text-sm text-warning-200">Проверьте дату и время начала.</p>}
        {candidates.length > 1 && <label className="grid gap-1 text-xs text-warning-200">Время повторяется при переводе часов<select className={field} value={Number.isFinite(startsAt) ? startsAt : ""} onChange={e => setFold(Number(e.target.value))}><option value="" disabled>Выберите первое или второе вхождение</option>{candidates.map((t, i) => <option key={t} value={t}>{i ? "Второе" : "Первое"} · {new Date(t * 1000).toISOString().slice(11, 16)} UTC</option>)}</select></label>}
        <label className="flex items-start gap-2 border-t border-gray-700 pt-2 text-sm"><input type="checkbox" className="mt-1 accent-accent-500" checked={skip} onChange={e => setSkip(e.target.checked)} /><span>Исключить опенинги и эндинги из расчёта</span></label>
      </section>
      <div className="min-w-0 space-y-3">
        <div className="flex min-h-[38px] flex-wrap items-center justify-between gap-2"><h3 className={styles.sectionTitle}>Порядок просмотра</h3><Button type="button" size="sm" variant="ghost" className="text-accent-200" aria-expanded={showPicker} aria-controls="session-title-options" disabled={!blocks.length} onClick={()=>setShowTitles(!showTitles)}>{showPicker?"Скрыть поиск":<><PlusIcon className="size-4"/>Добавить тайтл</>}</Button></div>
        {showPicker&&<div id="session-title-options" className={cx(styles.titleOptions,"min-w-0 rounded-[10px] px-3 py-2.5")}><input type="search" className={cx(field,"w-full")} aria-label="Поиск тайтла в комнате" placeholder="Поиск по названию" value={search} onChange={e=>{setSearch(e.target.value);setTitleLimit(TITLES_PER_PAGE);}}/>
          <ul className="max-h-[486px] divide-y divide-[#344058] overflow-y-auto">{options.slice(0,titleLimit).map(i=>{
            const name=displayTitle(i.media.title);
            return <li key={i.media.id} className="flex min-w-0 items-center gap-2.5 py-1.5">
              <RoomPoster media={i.media} className="h-[43px] w-[31px]"/><span className="min-w-0 flex-1 truncate text-sm font-semibold" title={name}>{name}</span>
              <button type="button" className={cx(styles.iconAction,"text-accent-200 disabled:opacity-40")} aria-label={`Добавить ${name}`} title={`Добавить ${name}`} disabled={saving||blocks.length>=50||!Number.isFinite(startsAt)} onClick={()=>setBlocks(bs=>[...bs,makeBlock(i.media,startsAt)])}><PlusIcon className="size-4"/></button>
            </li>;
          })}{options.length>titleLimit&&<li><Button type="button" size="sm" variant="ghost" className="w-full" onClick={()=>setTitleLimit(limit=>limit+TITLES_PER_PAGE)}>Показать ещё тайтлы</Button></li>}</ul>{!options.length&&<p className="pt-2 text-xs text-gray-400">Нет подходящих тайтлов.</p>}</div>}
        {blocks.map((b, i) => {
          const m = media.get(b.anilistId);
          const count = m ? episodeCount(m) : Math.max(...b.episodes, 0);
          const available = m ? Array.from({ length: count }, (_, k) => k + 1).filter(ep => episodeAvailability(m, ep, startsAt).selectable) : [];
          const currentPage = Math.min(page[b.anilistId] ?? 0, Math.max(0, Math.ceil(count / EPISODES_PER_PAGE) - 1));
          const firstEpisode=currentPage*EPISODES_PER_PAGE+1;
          const eps = Array.from({ length: Math.min(EPISODES_PER_PAGE, count - firstEpisode + 1) }, (_, k) => firstEpisode + k);
          const watched = watchedByTitle.get(b.anilistId);
          const selectedEpisodes = new Set(b.episodes);
          const availableEpisodes = new Set(available);
          const episodeWord=pluralEpisodes.select(b.episodes.length);
          const duration=(timeline[i].end-timeline[i].start)/60;
          return <div key={b.anilistId} className="min-w-0 space-y-2"><section className={cx(styles.panel,"min-w-0 rounded-xl p-3 sm:p-4")} aria-label={title(b.anilistId)}>
            <div className="flex items-start gap-3">
              <RoomPoster media={m} className="h-10 w-7"/>
              <div className="min-w-0 flex-1"><h4 className="truncate text-[15px] font-semibold" title={title(b.anilistId)}>{title(b.anilistId)}</h4><p className="mt-0.5 text-xs text-gray-400">{b.episodes.length} {episodeWord==="one"?"серия":episodeWord==="few"?"серии":"серий"}{Number.isFinite(duration)?` · ${duration} мин`:""}</p></div>
              <div className="flex shrink-0 gap-0.5">
                <Button size="sm" variant="ghost" className="w-7 px-0" type="button" disabled={i === 0 || saving} aria-label={`Поднять ${title(b.anilistId)}`} onClick={() => move(i, -1)}><ArrowUpIcon className="size-3.5" /></Button>
                <Button size="sm" variant="ghost" className="w-7 px-0" type="button" disabled={i === blocks.length - 1 || saving} aria-label={`Опустить ${title(b.anilistId)}`} onClick={() => move(i, 1)}><ArrowDownIcon className="size-3.5" /></Button>
                <Button size="sm" variant="ghost" className="w-7 px-0" type="button" disabled={saving} aria-label={`Убрать ${title(b.anilistId)}`} onClick={() => setBlocks(bs => bs.filter(x => x.anilistId !== b.anilistId))}><XMarkIcon className="size-3.5" /></Button>
              </div>
            </div>
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-gray-300">Серии</p><div className="ml-auto flex flex-wrap gap-1"><Button type="button" size="sm" variant="ghost" onClick={() => patch(b.anilistId, { episodes: [] })}>Сбросить</Button><Button type="button" size="sm" variant="ghost" onClick={() => patch(b.anilistId, { episodes: available })}>Отметить все</Button></div></div>
              {count>EPISODES_PER_PAGE&&<div className="flex items-center justify-between gap-1 text-xs text-gray-400"><Button type="button" size="sm" disabled={!currentPage} onClick={()=>setPage(p=>({...p,[b.anilistId]:currentPage-1}))}>Назад</Button><span>{firstEpisode}–{eps.at(-1)} из {count}</span><Button type="button" size="sm" disabled={(currentPage+1)*EPISODES_PER_PAGE>=count} onClick={()=>setPage(p=>({...p,[b.anilistId]:currentPage+1}))}>Дальше</Button></div>}
              <div className="grid select-none grid-cols-[repeat(auto-fill,minmax(2.05rem,1fr))] gap-1" onPointerMove={e => {
                if (!drag.current || e.pointerType !== "mouse") return;
                const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-session-ep]");
                if (target && e.currentTarget.contains(target)) range(Number(target.dataset.sessionEp));
              }} onPointerUp={e => { drag.current = null; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }} onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}>
                {eps.map(ep => {
                  const availability = m ? episodeAvailability(m, ep, startsAt) : { selectable: false };
                  const selected = selectedEpisodes.has(ep);
                  const seen = watched?.has(ep);
                  return <button key={ep} type="button" data-session-ep={ep} disabled={!availability.selectable || saving} aria-pressed={selected}
                    aria-label={`Серия ${ep}${seen ? ", просмотрена группой" : ""}${availability.releaseAt ? ", выход " + fmt(availability.releaseAt) : !availability.selectable ? ", TBA" : ""}`}
                    title={availability.releaseAt ? `Выход: ${fmt(availability.releaseAt)}` : !availability.selectable ? "Дата выхода неизвестна" : seen ? "Просмотрена группой" : `Серия ${ep}`}
                    className={cx("flex min-h-[31px] flex-col items-center justify-center rounded-[5px] text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-300 motion-reduce:transition-none",!availability.selectable?"cursor-not-allowed bg-[#252d3b] text-gray-400":selected?"bg-[#665ace] text-white":seen?"bg-[#374254] text-gray-300":"bg-[#283950] text-gray-300 hover:bg-gray-700")}
                    onPointerDown={e => { mouseHandled.current = false; if (e.pointerType !== "mouse" || e.button !== 0) return; mouseHandled.current = true; drag.current = { id: b.anilistId, anchor: e.shiftKey ? anchors.current[b.anilistId] ?? ep : ep, selected: selectedEpisodes, selecting: !selected, available: availableEpisodes }; e.currentTarget.parentElement!.setPointerCapture(e.pointerId); range(ep); anchors.current[b.anilistId] = ep; }}
                    onClick={e => { if (e.detail > 0 && mouseHandled.current) { mouseHandled.current = false; return; } anchors.current[b.anilistId] = ep; patch(b.anilistId, { episodes: selected ? b.episodes.filter(n => n !== ep) : [...b.episodes, ep].sort((a, c) => a - c) }); }}>
                    <span>{ep}</span>{!availability.selectable && <span className="flex items-center gap-1 text-[10px]"><LockClosedIcon className="h-3 w-3" />{availability.releaseAt ? "Релиз" : "TBA"}</span>}
                  </button>;
                })}
              </div>
              {count === 0 && <p className="text-sm text-warning-200">Количество серий и даты пока неизвестны.</p>}
            </div>
            {b.episodes.some(ep => !availableEpisodes.has(ep)) && <p role="alert" className="mt-2 text-sm text-warning-200">Часть выбранных серий недоступна к началу сеанса. План не изменён автоматически.</p>}
          </section>
          {i<blocks.length-1&&<div className={cx("flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs",b.breakMinutes>0||Number.isNaN(b.breakMinutes)?"tone-warning soft":"text-gray-400")}>
            <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-accent-500" checked={b.breakMinutes>0||Number.isNaN(b.breakMinutes)} onChange={e=>patch(b.anilistId,{breakMinutes:e.target.checked?10:0})}/><ClockIcon className="size-4"/>Перерыв после тайтла</label>
            {(b.breakMinutes>0||Number.isNaN(b.breakMinutes))&&<label className="flex items-center gap-1.5"><input aria-label="Длительность перерыва" className={cx(field,"w-16 tabular-nums")} type="number" min={1} max={240} step={1} value={Number.isNaN(b.breakMinutes)?"":b.breakMinutes} onChange={e=>patch(b.anilistId,{breakMinutes:e.target.value===""?NaN:Number(e.target.value)})}/>мин</label>}
          </div>}
          </div>;
        })}
      </div>
      <aside className={cx(styles.panel,"min-w-0 space-y-2 rounded-xl p-4")}><h3 className={styles.sectionTitle}>Расписание</h3>
        {timeline.map((item,index)=><div className="border-b border-[#344058] pb-2 last:border-b-0 last:pb-0" key={blocks[index].anilistId}>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 text-[13px]"><time className="tabular-nums text-gray-300">{fmt(item.start)}</time><div className="min-w-0"><p className="truncate font-semibold" title={title(blocks[index].anilistId)}>{title(blocks[index].anilistId)}</p><p className="text-xs text-gray-400">До {fmt(item.end)}</p></div></div>
          {index<blocks.length-1&&blocks[index].breakMinutes>0&&<div className="mt-2 flex items-center gap-2.5 text-xs text-warning-200"><time className="tabular-nums">{fmt(item.end)}</time><ClockIcon className="size-4"/>Перерыв · {blocks[index].breakMinutes} мин</div>}
        </div>)}
        {!timeline.length&&<p className="text-[13px] text-gray-300">Расписание появится после выбора даты и тайтлов.</p>}
      </aside>
    </div>
    {stale && <p role="alert" className="text-sm text-warning-200">Сеанс изменён другим участником. Закройте редактор и откройте новую версию.</p>}
    {saveFailed && <p role="alert" className="text-sm text-negative-200">Не удалось сохранить. Причина показана над редактором; ваши изменения остались здесь.</p>}
    <div className={cx(styles.editorFooter,"flex flex-wrap items-center justify-end gap-2 rounded-[10px] px-3 py-2.5")}><span className="mr-auto text-xs text-gray-200" aria-live="polite">{timeline.length?<>Окончание около <strong>{fmt(timeline.at(-1)!.end)}</strong></>:"Выберите тайтлы и серии"}</span><Button type="button" variant="ghost" className="text-accent-200" disabled={saving} onClick={onDone}>Отмена</Button><Button type="submit" variant="primary" disabled={!canSave || saving}>{saving ? "Сохраняем…" : "Сохранить сеанс"}</Button></div>
    </fieldset>
  </form>;
}
