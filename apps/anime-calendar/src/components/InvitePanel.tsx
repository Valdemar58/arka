"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LinkIcon, PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { INVITE_STATE_LABEL, type InviteView } from "@/lib/accounts";
import { api, useSharedLists } from "@/lib/client";
import { formatDateTime } from "@/lib/time";
import { Badge, Button, ErrorBox, Skel } from "./ui";
import { SectionLoadError } from "./SectionLoadError";
import { PrivateLink } from "./PrivateLink";
import { PersonPreview } from "./PersonPreview";
import { RoomInvitePreview } from "./RoomInvitePreview";

const STATE_TONE = { active: "accent", pending: "warning", used: "positive", expired: "neutral", revoked: "neutral" } as const;

export function InviteRow({ inv, onRevoke, from, busy = false }: { inv: InviteView; onRevoke?: () => void; from?: boolean; busy?: boolean }) {
  const active = inv.state === "active";
  return <li className="space-y-3 rounded-xl bg-gray-800/50 p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1.5"><div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={STATE_TONE[inv.state]}>{INVITE_STATE_LABEL[inv.state]}</Badge>
        {inv.note && <span className="break-words font-medium">{inv.note}</span>}
        {inv.group && <span className="break-words text-gray-400">в группу «{inv.group}»</span>}
      </div><p className="text-xs leading-relaxed text-gray-400">
        {from && <span>Создал <PersonPreview user={inv.inviter} /> · </span>}
        {inv.state === "used" ? `Использовано${inv.usedAt ? ` · ${formatDateTime(inv.usedAt)}` : ""}` : inv.state === "expired" ? `Срок истёк ${formatDateTime(inv.expiresAt)}` : active ? `Действует до ${formatDateTime(inv.expiresAt)}` : `Создано ${formatDateTime(inv.createdAt)}`}
      </p>
      {inv.state === "used" && <p className="text-sm text-gray-300">
        Зарегистрировался: <span className="font-medium break-words text-gray-100">{inv.usedBy ? <PersonPreview user={inv.usedBy} /> : "Аккаунт недоступен"}</span>
      </p>}</div>
      {onRevoke && active && <button type="button" disabled={busy} onClick={onRevoke} aria-label={`Отозвать приглашение${inv.note ? `: ${inv.note}` : ""}`} title="Отозвать приглашение" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-gray-700 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-40"><XMarkIcon className="h-4 w-4"/></button>}
    </div>
    {active && (inv.canCopy || inv.link) && <PrivateLink url={inv.link} load={inv.canCopy ? async () => (await api<{link:string}>(`/api/invites/${inv.id}/copy`, {method:"POST"})).link : undefined}/>}
    {active && !inv.canCopy && !inv.link && <p className="text-xs text-gray-400">Старая ссылка хранится только как хеш. Для повторного копирования создайте новое приглашение.</p>}
  </li>;
}

export function InvitePanel({ search = "" }: { search?: string }) {
  const qc = useQueryClient();
  const { data, error, refetch, isFetching } = useQuery({ queryKey: ["invites"], queryFn: () => api<{enabled:boolean;invites:InviteView[]}>("/api/invites"), refetchInterval: 5000 });
  const { data: groups } = useSharedLists();
  const [note, setNote] = useState(""), [created, setCreated] = useState<InviteView|null>(null), [hours, setHours] = useState(168), [groupId, setGroupId] = useState<number|"">("");
  const [composer, setComposer] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState<unknown>(null);
  if (!data) return <section className="space-y-4" aria-label="Приглашения">
    <h2 className="text-lg font-semibold">Приглашения</h2>
    {error ? <SectionLoadError title="Не удалось загрузить приглашения" error={error} retry={() => void refetch()} busy={isFetching} /> : (
      <ul aria-busy="true" aria-label="Загружаем приглашения" className="space-y-3">
        {[0, 1, 2].map((i) => <li key={i} className="space-y-3 rounded-xl bg-gray-800/50 p-4">
          <div className="flex gap-2"><Skel className="h-5 w-20 rounded-full" /><Skel className="h-5 w-32" /></div>
          <Skel className="h-3 w-40" />
        </li>)}
      </ul>
    )}
  </section>;
  if (!data.enabled) return <p className="text-sm text-gray-400">Ссылки на регистрацию создаёт администратор сервера.</p>;
  const mine = (groups ?? []).filter(g => g.role !== "invited");
  const selectedRoom = mine.find(room => room.id === groupId);
  const invites = data.invites.map(inv => inv.id === created?.id && inv.state === "active" ? {...inv, link:created.link} : inv);
  if (created && !invites.some(inv => inv.id === created.id)) invites.unshift(created);
  const visible = invites.filter(inv => inv.id === created?.id || [inv.note, inv.group, inv.inviter.name, inv.usedBy?.name, INVITE_STATE_LABEL[inv.state]]
    .some(value => value?.toLocaleLowerCase().includes(search)));
  const input = "form-field h-10 w-full min-w-0 px-3 text-sm text-gray-100";
  const revoke = async (id:string) => {
    setBusy(true); setErr(null);
    try { await api(`/api/invites/${id}`, {method:"DELETE"}); await qc.invalidateQueries({queryKey:["invites"]}); if (created?.id === id) setCreated(null); }
    catch(e) {setErr(e);} finally {setBusy(false);}
  };
  return <section className="space-y-4" aria-label="Приглашения">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Приглашения</h2>
      {!composer && <Button variant="primary" onClick={() => { setErr(null); setComposer(true); }}><PlusIcon className="size-4" />Новое приглашение</Button>}
    </div>
    {composer && <form className="space-y-4 rounded-xl bg-gray-800/65 p-4 sm:p-5" onSubmit={async e => {
      e.preventDefault(); if(busy) return; setBusy(true); setErr(null);
      try {
        setCreated(await api<InviteView>("/api/invites", {method:"POST",json:{note,hours,groupId:groupId||undefined}}));
        setNote(""); setComposer(false); await qc.invalidateQueries({queryKey:["invites"]});
      }
      catch(e) {setErr(e);} finally {setBusy(false);}
    }}>
      <div>
        <h3 className="font-semibold">Одноразовая ссылка</h3>
        <p className="mt-1 text-sm text-gray-400">Открывает доступ при регистрации. Ссылку можно копировать, пока она действует.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1.5 text-sm text-gray-300"><span>Заметка</span><input className={input} placeholder="Например, для друга" value={note} onChange={e=>setNote(e.target.value)} maxLength={60}/></label>
        <label className="grid min-w-0 gap-1.5 text-sm text-gray-300"><span>Срок действия</span><select className={input} value={hours} onChange={e=>setHours(Number(e.target.value))}><option value={1}>1 час</option><option value={24}>24 часа</option><option value={168}>7 дней</option></select></label>
        {mine.length > 0 && <label className="grid min-w-0 gap-1.5 text-sm text-gray-300 sm:col-span-2"><span>Комната</span><select className={input} value={groupId} onChange={e=>setGroupId(e.target.value?Number(e.target.value):"")}><option value="">Без комнаты</option>{mine.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
      </div>
      {selectedRoom && <RoomInvitePreview room={selectedRoom} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" disabled={busy} onClick={() => { setErr(null); setComposer(false); }}>Отмена</Button>
        <Button type="submit" variant="primary" disabled={busy}><LinkIcon className="size-4"/>{busy?"Создаём…":"Создать ссылку"}</Button>
      </div>
    </form>}
    {err ? <ErrorBox error={err}/> : null}
    {visible.length > 0 && <ul className="space-y-3">{visible.map(inv=><InviteRow key={inv.id} inv={inv} busy={busy} onRevoke={()=>void revoke(inv.id)}/>)}</ul>}
    {search && !visible.length && <p className="text-sm text-gray-400">Приглашения не найдены</p>}
    {!search && !visible.length && !composer && <p className="border-t border-gray-800 py-4 text-sm text-gray-400">Созданные ссылки появятся здесь.</p>}
  </section>;
}
