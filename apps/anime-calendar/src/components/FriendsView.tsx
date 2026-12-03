"use client";
import { CheckIcon, EllipsisHorizontalIcon, UserPlusIcon, XMarkIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { api, useMe, usePeople, useSharedLists } from "@/lib/client";
import type { FriendState } from "@/lib/social-rules";
import type { Account } from "@/lib/accounts";
import { formatDateTime } from "@/lib/time";
import type { PeoplePage, Person } from "@/lib/types";
import { Avatar } from "./Avatar";
import { Badge, Button, EmptyState, ErrorBox, Modal, Skel } from "./ui";
import { useAlert, useConfirm } from "./Dialogs";
import { InvitePanel } from "./InvitePanel";
import { AccountFeedback, AccountRequests, useAccountManagement } from "./AccountsView";

type Action = "request" | "accept" | "decline" | "cancel" | "remove";

export function useFriendAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, action }: { userId: number; action: Action }) =>
      api<Person[]>("/api/friends", { method: "POST", json: { userId, action } }),
    onSuccess: (people, { userId }) => {
      qc.setQueryData(["people"], people);
      void qc.invalidateQueries({ queryKey: ["people-search"] });
      void qc.invalidateQueries({ queryKey: ["profile", userId] });
      void qc.invalidateQueries({ queryKey: ["user-list", userId] });
    },
  });
}

/** Кнопки дружбы по текущему состоянию. */
export function FriendButtons({ userId, state, name }: { userId: number; state: FriendState; name: string }) {
  const act = useFriendAction();
  const confirm = useConfirm();
  const alert = useAlert();
  const run = (action: Action) => act.mutate({ userId, action }, { onError: error => { void alert({ title: "Не удалось изменить дружбу", text: error.message }); } });
  const busy = act.isPending;
  if (state === "incoming") return (
    <div className="flex flex-wrap gap-2">
      <Button variant="primary" size="sm" disabled={busy} onClick={() => run("accept")}><CheckIcon className="h-4 w-4" />Принять</Button>
      <Button size="sm" disabled={busy} onClick={() => run("decline")}>Отклонить</Button>
    </div>
  );
  if (state === "outgoing") return (
    <Button size="sm" variant="ghost" disabled={busy} onClick={() => run("cancel")} title="Отменить заявку">
      Заявка отправлена <XMarkIcon className="h-4 w-4" />
    </Button>
  );
  if (state === "friends") return (
    <PersonActions name={name} busy={busy} actions={[{ label: "Удалить из друзей", danger: true, run: async () => {
      if (await confirm({ title: `Удалить ${name} из друзей?`, text: "Действуют настройки видимости ваших профилей.", confirm: "Удалить", danger: true })) run("remove");
    } }]} />
  );
  return <Button size="sm" disabled={busy} onClick={() => run("request")}><UserPlusIcon className="h-4 w-4" />Добавить в друзья</Button>;
}


const tabs = [
  ["friends", "Список друзей", "У вас пока нет друзей"],
  ["incoming", "Заявки в друзья", "Нет входящих заявок"],
  ["outgoing", "Отправленные запросы", "Нет отправленных запросов"],
  ["search", "Поиск пользователей", "Пользователи не найдены"],
  ["invites", "Приглашения", ""],
] as const;
type Tab = (typeof tabs)[number][0];
type MenuAction = { label: string; run: () => void; danger?: boolean };

function PersonActions({ name, actions, busy }: { name: string; actions: MenuAction[]; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  function close() { setOpen(false); trigger.current?.focus(); }
  if (!actions.length) return null;
  return <div ref={box} className="relative shrink-0" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!open) { setOpen(true); return; }
    const items = Array.from(box.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
      : (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }}>
    <button ref={trigger} type="button" disabled={busy} aria-label={`Действия: ${name}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(!open)} className="grid size-10 place-items-center rounded-lg text-gray-400 hover:bg-gray-700 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-40">
      <EllipsisHorizontalIcon className="size-5" />
    </button>
    {open && <div id={id} role="menu" aria-label={`Действия: ${name}`} className="absolute right-0 top-full z-30 mt-1 w-56 max-w-[calc(100vw-2rem)] rounded-xl bg-gray-800 p-1.5 shadow-xl ring-1 ring-gray-700">
      {actions.map(action => <button key={action.label} role="menuitem" type="button" onClick={() => { close(); action.run(); }}
        className={`min-h-9 w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-gray-700 focus-visible:bg-gray-700 focus-visible:outline-none ${action.danger ? "text-negative-300" : "text-gray-200"}`}>{action.label}</button>)}
    </div>}
  </div>;
}

function GroupInvite({ person, onClose }: { person: Person; onClose: () => void }) {
  const groupField = useId();
  const qc = useQueryClient();
  const { data: lists, isLoading, error: listsError } = useSharedLists();
  const [group, setGroup] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState(false);
  const groups = lists?.filter(list => (list.canInvite ?? list.role === "owner") && !list.members.some(member => member.id === person.id)) ?? [];
  const selected = groups.find(list => String(list.id) === group);
  const members = selected?.members.filter(member => member.status === "member") ?? [];
  const input = "min-h-10 w-full rounded-lg bg-gray-900 px-3 text-sm ring-1 ring-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300";
  return <Modal open onClose={() => { if (!busy) onClose(); }} title={`Пригласить ${person.name} в группу`}>
    {sent ? <div className="space-y-4"><p role="status" className="text-sm text-positive-300">Приглашение отправлено</p><Button onClick={onClose}>Готово</Button></div>
      : <form className="space-y-4" onSubmit={async event => {
        event.preventDefault();
        if (busy || !group || (group === "new" && !name.trim())) return;
        setBusy(true);
        setError(null);
        try {
          if (group === "new") await api("/api/shared-lists", { method: "POST", json: { name, invite: [person.id] } });
          else await api(`/api/shared-lists/${group}`, { method: "POST", json: { action: "invite", userId: person.id } });
          setSent(true);
          void qc.invalidateQueries({ queryKey: ["shared-lists"] });
        } catch (error) { setError(error); }
        finally { setBusy(false); }
      }}>
        <div className="space-y-2 text-sm">
          <label htmlFor={groupField}>Группа</label>
          <select id={groupField} className={input} value={group} onChange={event => setGroup(event.target.value)} disabled={busy}>
            <option value="" disabled hidden>{isLoading ? "Загружаем группы…" : "Выберите группу"}</option>
            <option value="new">Новая группа</option>
            {groups.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}
          </select>
        </div>
        {group === "new" && <label className="block space-y-2 text-sm"><span>Название группы</span>
          <input className={input} value={name} onChange={event => setName(event.target.value)} maxLength={80} required />
        </label>}
        {selected && <div className="flex items-center justify-between gap-3 rounded-lg bg-gray-900/70 p-3">
          <div className="min-w-0">
            <p className="truncate font-medium" title={selected.name}>{selected.name}</p>
            <p className="text-xs text-gray-400">Участников {members.length} · тайтлов {selected.counts.total}</p>
          </div>
          <div className="flex shrink-0 -space-x-2">
            {members.slice(0, 3).map(member => <Avatar key={member.id} user={member} className="size-8 text-xs ring-2 ring-gray-900" />)}
            {members.length > 3 && <span className="grid size-8 place-items-center rounded-full bg-gray-800 text-xs ring-2 ring-gray-900">+{members.length - 3}</span>}
          </div>
        </div>}
        {error || listsError ? <ErrorBox error={error || listsError} /> : null}
        <Button type="submit" variant="primary" disabled={busy || !group || (group === "new" && !name.trim())}>
          {group === "new" ? "Создать и пригласить" : "Пригласить"}
        </Button>
      </form>}
  </Modal>;
}

function AssignRole({ account, onClose, act }: { account: Account; onClose: () => void; act: (action: string) => void }) {
  const roleField = useId();
  const original = account.admin ? "admin" : account.moderator ? "moderator" : "friend";
  const [role, setRole] = useState(original);
  return <Modal open onClose={onClose} title={`Роль пользователя ${account.name}`}>
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); onClose(); act(role); }}>
      <div className="space-y-2 text-sm">
        <label htmlFor={roleField}>Роль</label>
        <select id={roleField} value={role} onChange={event => setRole(event.target.value)} className="min-h-10 w-full rounded-lg bg-gray-900 px-3 ring-1 ring-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300">
          <option value="friend">Участник</option>
          <option value="moderator">Модератор</option>
          <option value="admin">Администратор</option>
        </select>
      </div>
      <Button type="submit" variant="primary" disabled={role === original}>Сохранить</Button>
    </form>
  </Modal>;
}

function PersonRow({ person, account, self, management, showAttribution }: {
  person: Person; account?: Account; self: boolean; management: ReturnType<typeof useAccountManagement>; showAttribution: boolean;
}) {
  const { id, name, login, state, visible, role, taste } = person;
  const mutation = useFriendAction();
  const confirm = useConfirm();
  const alert = useAlert();
  const [invite, setInvite] = useState(false);
  const [assign, setAssign] = useState(false);
  const blocked = person.blocked || account?.blocked;
  const act = (action: Action) => mutation.mutate({ userId: id, action }, {
    onError: error => { void alert({ title: "Не удалось изменить дружбу", text: error.message }); },
  });
  const actions: MenuAction[] = [];
  if (!self && !blocked) {
    if (state === "none") actions.push({ label: "Добавить в друзья", run: () => act("request") });
    if (state === "friends") actions.push(
      { label: "Пригласить в группу", run: () => setInvite(true) },
      { label: "Удалить из друзей", danger: true, run: async () => {
        if (await confirm({ title: `Удалить ${name} из друзей?`, confirm: "Удалить", danger: true })) act("remove");
      } },
    );
    if (state === "incoming") actions.push({ label: "Отклонить заявку", run: () => act("decline") });
    if (state === "outgoing") actions.push({ label: "Отменить запрос", run: () => act("cancel") });
  }
  if (account) {
    const adminAction = (label: string, action: string, danger = false) => actions.push({ label, danger, run: () => void management.act(account, action) });
    if (!self && !account.blocked) actions.push({ label: "Назначить роль", run: () => setAssign(true) });
    if (!account.linked) adminAction(self ? "Настроить мой аккаунт" : "Создать ссылку настройки", "claim");
    if (account.linked && !account.blocked) {
      adminAction("Сбросить пароль", "reset");
      adminAction("Завершить входы", "revoke-sessions");
    }
    if (!self && account.linked) adminAction(account.blocked ? "Вернуть доступ" : "Заблокировать", account.blocked ? "unblock" : "block", !account.blocked);
  }
  const roleBadge = role ? <Badge>{role === "admin" ? "Администратор" : "Модератор"}</Badge> : null;
  const profileStatus = taste !== null ? `Совпадение вкусов · ${taste}%` : visible ? "Профиль открыт" : "Профиль скрыт";
  return <li className="rounded-xl bg-gray-800/55 px-3 py-2.5 ring-1 ring-gray-700">
    <div className="flex items-center gap-2 sm:gap-3">
    <div className="group relative flex min-w-0 flex-1 items-center gap-3">
      {visible ? <Link href={`/users/${id}`} aria-label={`Открыть профиль ${name}`} className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-accent-300">
        <Avatar user={person} className="size-9 text-sm" /><span className="min-w-0"><span className="block truncate font-medium">{name}</span>{login && <span className="block truncate text-xs text-gray-400" title={`@${login}`}>@{login}</span>}</span>
      </Link> : <div tabIndex={0} className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-accent-300">
        <Avatar user={person} className="size-9 text-sm" /><span className="min-w-0"><span className="block truncate font-medium">{name}</span>{login && <span className="block truncate text-xs text-gray-400" title={`@${login}`}>@{login}</span>}</span>
      </div>}
      <div className="pointer-events-none absolute left-0 top-full z-20 hidden w-64 max-w-[calc(100vw-2rem)] translate-y-2 space-y-3 rounded-xl bg-gray-800 p-3 shadow-xl ring-1 ring-gray-700 motion-safe:transition-opacity group-focus-within:block [@media(hover:hover)]:group-hover:block" aria-hidden="true">
        <div className="flex items-center gap-3"><Avatar user={person} className="size-10 text-base" /><p className="min-w-0 break-words font-medium">{name}</p></div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300">{roleBadge}<span>{profileStatus}</span></div>
      </div>
    </div>
    <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-2">
      {roleBadge}
      {blocked && <Badge tone="negative">Заблокирован</Badge>}
      {state === "incoming" && !blocked && <Button size="sm" disabled={mutation.isPending} onClick={() => act("accept")}>Принять</Button>}
      <PersonActions name={name} actions={actions} busy={mutation.isPending || management.busy === id} />
    </div>
    </div>
    {showAttribution && account && ((account.invitedBy || account.invitedAt) || account.approvedAt) && <div className="mt-1 break-words pl-12 text-xs text-gray-400">
      {(account.invitedBy || account.invitedAt) && <p>Пригласил {account.invitedBy?.name || "удалённый аккаунт"}{account.invitedAt ? ` · ${formatDateTime(account.invitedAt)}` : ""}</p>}
      {account.approvedAt && <p>Доступ одобрил {account.approvedBy?.name || "удалённый аккаунт"} · {formatDateTime(account.approvedAt)}</p>}
    </div>}
    {invite && <GroupInvite person={person} onClose={() => setInvite(false)} />}
    {assign && account && <AssignRole account={account} onClose={() => setAssign(false)} act={action => void management.act(account, action)} />}
  </li>;
}

export function FriendsView({ initialTab }: { initialTab?: string }) {
  const [tab, setTab] = useState<Tab>(tabs.find(([id]) => id === initialTab)?.[0] ?? "friends");
  const [searches, setSearches] = useState<Partial<Record<Tab, string>>>({});
  const [page, setPage] = useState(1);
  const query = searches[tab] ?? "";
  const search = query.trim().toLocaleLowerCase();
  const [directorySearch, setDirectorySearch] = useState("");
  useEffect(() => {
    if (tab !== "search") return;
    const timer = window.setTimeout(() => setDirectorySearch(search), 200);
    return () => window.clearTimeout(timer);
  }, [tab, search]);
  const { data, isLoading, error } = usePeople(tab !== "search" && tab !== "invites");
  const directory = useQuery({
    queryKey: ["people-search", directorySearch, page],
    queryFn: () => api<PeoplePage>(`/api/friends?page=${page}&q=${encodeURIComponent(directorySearch)}`),
    enabled: tab === "search", placeholderData: keepPreviousData,
  });
  const { data: me } = useMe();
  const management = useAccountManagement();
  const admin = me?.isAdmin === true;
  const accounts = admin ? management.data?.accounts : undefined;
  const accountById = new Map(accounts?.map(account => [account.id, account]));
  const shown = tab === "search" ? directory.data?.people ?? [] : (data ?? []).filter(person => person.state === tab
    && [person.name, person.login ? `@${person.login}` : ""].some(value => value.toLocaleLowerCase().includes(search)));
  const busySearch = tab === "search" && (directory.isFetching || search !== directorySearch);
  const loadError = (tab === "search" ? directory.error : error) || (admin ? management.error : null);
  if (tab === "friends") shown.sort((a, b) => (b.taste ?? -1) - (a.taste ?? -1));

  return <div className="mx-auto w-full max-w-5xl space-y-5">
    <h1 className="text-2xl font-bold sm:text-3xl">Друзья</h1>
    <nav aria-label="Разделы пользователей" className="flex flex-wrap gap-1 border-b border-gray-800 pb-2">
      {tabs.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
        className={`rounded-lg px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent-300 ${tab === id ? "bg-accent-500/15 text-accent-200" : "text-gray-400 hover:bg-gray-800 hover:text-gray-100"}`}>{label}</button>)}
    </nav>
    <label className="flex min-h-10 items-center gap-2 rounded-lg bg-gray-800/60 px-3 ring-1 ring-gray-700 focus-within:ring-2 focus-within:ring-accent-300">
      <MagnifyingGlassIcon className="size-4 shrink-0 text-gray-400" />
      <input type="search" aria-label={tab === "invites" ? "Поиск приглашений" : "Поиск пользователей"} placeholder={tab === "invites" ? "Найти приглашение" : "Имя или @логин"}
        value={query} onChange={event => { setSearches({ ...searches, [tab]: event.target.value }); if (tab === "search") setPage(1); }} className="w-full min-w-0 bg-transparent py-2 text-sm outline-none" />
    </label>
    {admin && <AccountFeedback failure={management.failure} link={management.link} />}
    {tab === "invites" ? <InvitePanel search={search} /> : <>
      {tab === "search" && admin && <AccountRequests data={management.data} busy={management.busy} decide={management.decide} search={search} />}
      {loadError ? <ErrorBox error={loadError} /> : null}
      {(tab === "search" ? directory.isLoading : isLoading) ? <Skel className="h-20" /> : shown.length ? (
        <ul aria-busy={busySearch} className="space-y-2">
          {shown.map(person => <PersonRow key={person.id} person={person} account={accountById.get(person.id)}
            self={person.id === me?.id} management={management} showAttribution={tab === "search"} />)}
        </ul>
      ) : <EmptyState title={search ? "Пользователи не найдены" : (tabs.find(([id]) => id === tab)?.[2] ?? "")} />}
      {tab === "search" && directory.data && directory.data.pages > 1 && <nav aria-label="Страницы поиска" className="flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" disabled={busySearch || directory.data.page === 1} onClick={() => setPage(directory.data!.page - 1)}>Назад</Button>
        <span className="text-sm tabular-nums text-gray-400" aria-live="polite">{directory.data.page} из {directory.data.pages}</span>
        <Button size="sm" disabled={busySearch || directory.data.page === directory.data.pages} onClick={() => setPage(directory.data!.page + 1)}>Дальше</Button>
      </nav>}
    </>}
  </div>;
}
