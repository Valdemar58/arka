"use client";
import { ArrowRightIcon, CheckIcon, ChevronRightIcon, PlayIcon, PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, usePeople, useSharedLists } from "@/lib/client";
import { displayTitle } from "@/lib/schedule";
import { episodeLabel, sessionTimeline } from "@/lib/session-plan";
import type { GroupDirectory, GroupDirectorySession } from "@/lib/types";
import { RoomMemberStack } from "./RoomMemberStack";
import { PersonIdentity, PersonPreview } from "./PersonPreview";
import { Img } from "./Img";
import { SessionSlides, roomHref, sessionClock, sessionWhen } from "./RoomSessionCard";
import { Button, EmptyState, ErrorBox, Modal, Skel } from "./ui";
import styles from "./GroupDirectory.module.css";


/** Заголовок раздела «Группы»; на странице группы — ссылка ко всем группам. */
export function GroupsTitle({ back }: { back?: boolean }) {
  return (
    <h1 className="mb-5 text-2xl font-bold sm:text-3xl">
      {back ? <Link href="/groups" className="text-gray-500 hover:text-gray-300">Группы</Link> : "Группы"}
    </h1>
  );
}

/** Сколько приглашений в группы ждут ответа (значок у пункта меню). */
export function useGroupInvites() {
  const { data } = useSharedLists();
  return data?.filter((l) => l.role === "invited").length ?? 0;
}

export function CreateListModal({ open, onClose, withTitle }: { open: boolean; onClose: () => void; withTitle?: number }) {
  const { data: people } = usePeople();
  const friends = (people ?? []).filter((p) => p.state === "friends");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const router = useRouter();
  const qc = useQueryClient();
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: number }>("/api/shared-lists", { method: "POST", json: { name, invite: [...picked] } });
      if (withTitle) await api(`/api/shared-lists/${id}/items`, { method: "POST", json: { anilistId: withTitle } });
      void qc.invalidateQueries({ queryKey: ["shared-lists"] });
      router.push(roomHref(id));
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Создать группу">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void create(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Например: «Смотрим с Петей»"
          className="form-field h-10 w-full px-3 text-sm" />
        <div>
          <p className="mb-1.5 text-sm text-gray-400">Пригласить друзей</p>
          {friends.length ? (
            <ul className="space-y-1">
              {friends.map((f) => (
                <li key={f.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-700/40">
                    <input type="checkbox" checked={picked.has(f.id)} className="h-4 w-4 accent-indigo-500"
                      onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; })} />
                    <PersonIdentity user={f} hoverOnly />
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-gray-500">Друзей пока нет — <Link href="/friends" className="text-indigo-300 underline">добавьте</Link>, пригласить можно и позже.</p>}
        </div>
        {error != null && <ErrorBox error={error}/>}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>Создать</Button>
        </div>
      </form>
    </Modal>
  );
}

type DirectoryRoom = GroupDirectory["rooms"][number];
type DirectoryTitle = GroupDirectory["media"][number];

function GroupAvatar({ room, live = false }: { room: Pick<DirectoryRoom, "id" | "avatarRevision">; live?: boolean }) {
  return <span className="relative grid size-10 shrink-0 place-items-center rounded-xl bg-accent-500/15 text-accent-200">
    {room.avatarRevision
      ? <img src={`/api/shared-lists/${room.id}/avatar?v=${room.avatarRevision}`} alt="" className="size-full rounded-xl object-cover"/>
      : <PlayIcon aria-hidden className="size-[18px]"/>}
    {live && <span role="img" aria-label="Идёт сеанс" className="absolute right-0.5 bottom-0.5 size-2.5 rounded-full bg-positive-400 ring-2 ring-gray-900"/>}
  </span>;
}

function DirectoryPosters({ covers, compact = false }: { covers: { id: number; src: string | null; title?: string }[]; compact?: boolean }) {
  if (!covers.length) return null;
  const limit = compact ? 2 : 4;
  return <div className={compact ? styles.rowCovers : styles.posters} data-count={Math.min(covers.length, limit)} aria-hidden>
    {covers.slice(0, limit).map((cover, i) => <div key={cover.id} className={styles.poster} title={cover.title}>
      {cover.src
        ? <Img src={cover.src} size="thumb" lazy={compact} className="absolute inset-0 size-full object-cover"/>
        : <span className="grid size-full place-items-center text-xl font-semibold text-accent-200">{cover.title?.slice(0, 1)}</span>}
      {i === limit - 1 && covers.length > limit && <span className="absolute right-0.5 bottom-0.5 rounded bg-gray-950/85 px-1 text-[10px] text-white">+{covers.length - limit}</span>}
    </div>)}
  </div>;
}

function GroupSessionPreview({ room, session, media }: { room: DirectoryRoom; session: GroupDirectorySession; media: Map<number, DirectoryTitle> }) {
  const { blocks, skipCredits } = session.plan;
  const slots = sessionTimeline(blocks, session.startsAt, skipCredits);
  const end = slots.at(-1)?.end ?? session.startsAt;
  const titleIds = [...new Set(blocks.map(block => block.anilistId))];
  const covers = titleIds.map(id => {
    const item = media.get(id);
    return { id, title: item && displayTitle(item.title), src: item?.coverImage.large ?? null };
  });
  const featured = titleIds.reduce<DirectoryTitle | undefined>((best, id) => {
    const item = media.get(id);
    return item && (!best || (item.popularity ?? 0) > (best.popularity ?? 0)) ? item : best;
  }, undefined);
  const attendees = room.members.filter(member => session.attendeeIds.includes(member.id));
  const active = session.live && media.get(session.live.anilistId);
  const endSameDay = new Date(end * 1000).toDateString() === new Date(session.startsAt * 1000).toDateString();
  const elapsed = session.live ? `${Math.floor(session.live.elapsed / 60)}:${String(session.live.elapsed % 60).padStart(2, "0")}` : "";
  return <article className={styles.session}>
    {featured?.bannerImage && <div className={styles.banner} aria-hidden>
      <Img src={featured.bannerImage} size="full" upscale={false} lazy={false} className="absolute inset-0 size-full object-cover"/>
    </div>}
    <div className={styles.identity}>
      <GroupAvatar room={room} live={session.live !== null}/>
      <h3 title={room.name} className="line-clamp-2 min-w-0 text-lg leading-tight font-bold sm:text-xl">{room.name}</h3>
    </div>
    <div className={styles.program}>
      <p className="flex flex-wrap gap-x-2 gap-y-0.5 text-sm tabular-nums">
        <time dateTime={new Date(session.startsAt * 1000).toISOString()} className="font-semibold text-accent-200">{sessionWhen(session.startsAt)}</time>
        {slots.length > 0 && <span className="text-gray-300">· до <time dateTime={new Date(end * 1000).toISOString()}>
          {endSameDay ? sessionClock(end) : `${new Date(end * 1000).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}, ${sessionClock(end)}`}
        </time></span>}
      </p>
      {session.live
        ? <div className="mt-3 min-w-0">
          <strong className="line-clamp-2">{active ? displayTitle(active.title) : `Тайтл #${session.live.anilistId}`}</strong>
          <p className="mt-0.5 text-xs text-gray-300 tabular-nums">{session.live.onBreak ? "Перерыв" : `Серия ${session.live.episode} · ${elapsed}`}</p>
        </div>
        : <ol className={styles.agenda} data-single={blocks.length === 1 || undefined} aria-label="Программа сеанса">
          {blocks.slice(0, 2).map((block, i) => {
            const title = media.get(block.anilistId);
            const name = title ? displayTitle(title.title) : `Тайтл #${block.anilistId}`;
            const duration = Math.round((slots[i].end - slots[i].start) / 60);
            return <li key={block.anilistId}>
              {i === 1 && blocks[0].breakMinutes > 0 && <div className={styles.agendaRow}>
                <time dateTime={new Date(slots[0].end * 1000).toISOString()}>{sessionClock(slots[0].end)}</time>
                <span className="text-xs text-gray-300">Перерыв · {blocks[0].breakMinutes} мин</span>
              </div>}
              <div className={styles.agendaRow}>
                {blocks.length > 1 && <time dateTime={new Date(slots[i].start * 1000).toISOString()}>{sessionClock(slots[i].start)}</time>}
                <div className="min-w-0">
                  <strong className="line-clamp-2 leading-tight" title={name}>{name}</strong>
                  <p className="text-xs text-gray-300">{title?.format === "MOVIE" && block.episodes.length === 1 ? "Фильм" : `${block.episodes.length === 1 ? "Серия" : "Серии"} ${episodeLabel(block.episodes)}`} · {duration} мин</p>
                </div>
              </div>
            </li>;
          })}
          {blocks.length > 2 && <li className="text-xs text-gray-300">Ещё {blocks.length - 2} в программе</li>}
        </ol>}
    </div>
    <DirectoryPosters covers={covers}/>
    <div className={styles.actions}>
      <Link href={roomHref(room.id)} className="tone-accent soft inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent-300">
        Открыть комнату<ArrowRightIcon aria-hidden className="size-4"/>
      </Link>
      <RoomMemberStack members={attendees} label={session.live ? "Участники сеанса" : "Подтвердили участие"} limit={3} compact/>
    </div>
  </article>;
}

function DirectoryRow({ room, media }: { room: DirectoryRoom; media: Map<number, DirectoryTitle> }) {
  const sessionCovers = room.session?.plan.blocks.map(({ anilistId }) => ({
    id: anilistId, src: media.get(anilistId)?.coverImage.large ?? null,
  })).filter(cover => cover.src);
  const covers = sessionCovers?.length ? [...new Map(sessionCovers.map(c => [c.id, c])).values()]
    : room.covers.map((src, id) => ({ id, src }));
  return <li className={styles.room}>
    <Link href={roomHref(room.id)} aria-label={`Открыть комнату «${room.name}»`} title={room.name} className={styles.roomLink}/>
    <GroupAvatar room={room} live={Boolean(room.session?.live)}/>
    <div className="min-w-0">
      <p title={room.name} className="truncate text-sm font-semibold">{room.name}</p>
      {room.session && !room.session.live && <p className="truncate text-xs text-gray-300">{sessionWhen(room.session.startsAt)}</p>}
    </div>
    <div className={styles.members}><RoomMemberStack members={room.members} label={`Участники группы «${room.name}»`} limit={3} compact/></div>
    <DirectoryPosters covers={covers} compact/>
    <ChevronRightIcon aria-hidden className={styles.rowChevron}/>
  </li>;
}

function GroupInvitation({ invitation }: { invitation: GroupDirectory["invitations"][number] }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const respond = async (action: "accept" | "decline") => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/shared-lists/${invitation.id}`, { method: "POST", json: { action } });
      await qc.invalidateQueries({ queryKey: ["shared-lists"] });
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  };
  return <li className="rounded-xl border border-gray-700/70 bg-gray-800/50 px-2 py-2 sm:px-3">
    <div className="flex items-center gap-2 sm:gap-3">
      <GroupAvatar room={{ id: invitation.id, avatarRevision: null }}/>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold" title={invitation.name}>{invitation.name}</p>
        {invitation.inviter && <p className="text-xs text-gray-400">Приглашение от{" "}
          <PersonPreview user={invitation.inviter} className="max-w-full break-words text-accent-200"/>
        </p>}
      </div>
      <div className="flex shrink-0 items-center">
        <Button variant="ghost" className="min-h-11 w-10 !px-0 text-accent-200" aria-label="Принять приглашение" title="Принять приглашение" disabled={busy} onClick={() => void respond("accept")}><CheckIcon aria-hidden className="size-5"/></Button>
        <Button variant="ghost" className="min-h-11 w-10 !px-0" aria-label="Отклонить приглашение" title="Отклонить приглашение" disabled={busy} onClick={() => void respond("decline")}><XMarkIcon aria-hidden className="size-5"/></Button>
      </div>
    </div>
    {error != null && <ErrorBox error={error}/>}
  </li>;
}

function DirectorySkeleton() {
  return <div aria-busy className="space-y-5">
    <Skel className="h-5 w-36"/>
    <div className={styles.session}>
      <div className={styles.identity}><Skel className="size-10 rounded-xl"/><Skel className="h-5 w-36 max-w-full"/></div>
      <div className={styles.program}><Skel className="h-4 w-28"/><Skel className="mt-5 h-4 w-40 max-w-full"/><Skel className="mt-2 h-3 w-24"/></div>
      <div className={styles.posters} data-count="2"><Skel className={styles.poster}/><Skel className={styles.poster}/></div>
      <div className={styles.actions}><Skel className="h-10 w-36"/><Skel className="h-6 w-16 rounded-full"/></div>
    </div>
    <div>{[1, 2, 3].map(i => <div key={i} className={styles.room}><Skel className="size-10 rounded-xl"/><Skel className="h-4 w-32"/></div>)}</div>
  </div>;
}

export function SharedListsLoading() {
  return <div className={`page-standard ${styles.directory}`}><header className="mb-4 flex min-h-9 items-center justify-between gap-2 sm:mb-5">
    <h1 className="text-2xl font-bold sm:text-3xl">Группы</h1><Skel className="h-9 w-36"/>
  </header><DirectorySkeleton/></div>;
}

export function SharedListsView() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["shared-lists", "directory"],
    queryFn: ({ signal }) => api<GroupDirectory>("/api/shared-lists?view=directory", { signal }),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
  const params = useSearchParams();
  const withTitle = Number(params.get("create")) || undefined;
  const [create, setCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<number>();
  useEffect(() => { if (withTitle) setCreate(true); }, [withTitle]);
  const sessions = (data?.rooms ?? []).flatMap(room => room.session ? [{ room, session: room.session }] : [])
    .sort((a, b) => Number(Boolean(b.session.live)) - Number(Boolean(a.session.live)) || a.session.startsAt - b.session.startsAt || a.room.id - b.room.id);
  const index = Math.max(0, sessions.findIndex(({ room }) => room.id === selectedId));
  const selected = sessions[index];
  const rooms = data?.rooms.filter(room => room.id !== selected?.room.id) ?? [];
  const titles = new Map(data?.media.map(media => [media.id, media]));
  return <div className={`page-standard ${styles.directory}`}>
    <header className="mb-4 flex items-center justify-between gap-2 sm:mb-5">
      <h1 className="text-2xl font-bold sm:text-3xl">Группы</h1>
      <Button variant="primary" onClick={() => setCreate(true)}><PlusIcon className="size-4"/>Создать группу</Button>
    </header>
    {error && !data ? <ErrorBox error={error}/> : isLoading ? <DirectorySkeleton/> : <div className="space-y-5 sm:space-y-6">
      {selected && <SessionSlides title="Ближайшие сеансы" slides={sessions.map(({ room }) => ({
        id: room.id, label: `Сеанс группы «${room.name}»`,
      }))} index={index} select={next => setSelectedId(sessions[next].room.id)}>
        <GroupSessionPreview key={selected.room.id} {...selected} media={titles}/>
      </SessionSlides>}
      {rooms.length > 0 && <section aria-labelledby="directory-rooms">
        <h2 id="directory-rooms" className="mb-2 text-base font-semibold">{selected ? "Другие группы" : "Мои группы"}</h2>
        <ul className="border-b border-gray-700/70">{rooms.map(room => <DirectoryRow key={room.id} room={room} media={titles}/>)}</ul>
      </section>}
      {Boolean(data?.invitations.length) && <section aria-labelledby="directory-invitations">
        <h2 id="directory-invitations" className="mb-2 text-base font-semibold">Приглашения <span className="text-xs text-gray-400">{data!.invitations.length}</span></h2>
        <ul className="space-y-2">{data!.invitations.map(invitation => <GroupInvitation key={invitation.id} invitation={invitation}/>)}</ul>
      </section>}
      {!data?.rooms.length && !data?.invitations.length && <EmptyState title="У вас пока нет групп">Создайте группу и пригласите друзей.</EmptyState>}
    </div>}
    <CreateListModal open={create} onClose={() => setCreate(false)} withTitle={withTitle}/>
  </div>;
}
