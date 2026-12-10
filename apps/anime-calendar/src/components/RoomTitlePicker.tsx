"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { LIST_LABELS } from "@/lib/labels";
import { displayTitle } from "@/lib/schedule";
import type { ListEntryWithMedia, ListStatus, MediaLite } from "@/lib/types";
import { RoomPoster } from "./RoomPoster";
import { Button, cx, ErrorBox, Modal } from "./ui";

export function RoomTitlePicker({ title, action, excluded, submit, onClose }: {
  title: string;
  action: string;
  excluded: ReadonlySet<number>;
  submit: (ids: number[]) => Promise<void>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"local" | "search">("local");
  const [status, setStatus] = useState<ListStatus | "all">("planned");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [checked, setChecked] = useState(new Set<number>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const local = useQuery({ queryKey: ["list"], queryFn: () => api<ListEntryWithMedia[]>("/api/list"), enabled: mode === "local" });
  const catalog = useQuery({ queryKey: ["search", debounced], queryFn: () => api<{ media: MediaLite[] }>(`/api/search?q=${encodeURIComponent(debounced)}`), enabled: mode === "search" && debounced.length >= 2 });
  const source = mode === "local" ? local : catalog;
  const available = mode === "local"
    ? (local.data ?? []).flatMap(entry => entry.media && (status === "all" || entry.status === status) ? [entry.media] : [])
    : query.trim() === debounced && debounced.length >= 2 ? catalog.data?.media ?? [] : [];
  const candidates = available.filter(media => !excluded.has(media.id));
  const selection = [...checked].filter(id => !excluded.has(id));
  const failure = error ?? source.error;

  return <Modal open onClose={() => { if (!busy) onClose(); }} title={title} presentation="compact">
    <form className="space-y-2.5" onSubmit={async event => {
      event.preventDefault();
      if (busy || !selection.length) return;
      setBusy(true);
      setError(null);
      try { await submit(selection); onClose(); }
      catch (reason) { setError(reason); }
      finally { setBusy(false); }
    }}>
      <div role="group" aria-label="Где найти тайтл" className="flex items-center gap-1 border-b border-[#344058] pb-1.5">
        {([["local", "Из моих списков"], ["search", "Поиск"]] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={mode === key} disabled={busy}
          className={cx("min-h-8 rounded-lg px-2.5 text-xs font-medium hover:bg-gray-700/40",mode === key ? "bg-[#33305b] text-accent-200" : "text-gray-300")}
          onClick={() => setMode(key)}>{label}</button>)}
      </div>
      {mode === "local" ? <label className="grid gap-1 text-[13px]">
        Мой список
        <select className="form-field h-[34px] w-full px-2 text-[13px]" value={status} disabled={busy} onChange={event => setStatus(event.target.value as ListStatus | "all")}>
          <option value="planned">Запланировано</option>
          <option value="all">Все тайтлы</option>
          {Object.entries(LIST_LABELS).filter(([key]) => key !== "planned" && key !== "waiting").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label> : <input type="search" aria-label="Поиск по каталогу" placeholder="Найти тайтл" className="form-field h-[34px] w-full px-2 text-sm" disabled={busy} value={query} onChange={event => setQuery(event.target.value)}/>}
      {!!failure && <ErrorBox error={failure}/>}
      {source.isFetching && <p role="status" className="text-xs text-gray-400">Загружаем тайтлы…</p>}
      {candidates.length > 0 && <ul className="max-h-[45dvh] divide-y divide-[#344058] overflow-y-auto">{candidates.map(media => {
        const name = displayTitle(media.title);
        return <li key={media.id}><label className="grid cursor-pointer grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-2.5 py-2.5 first:pt-1">
          <RoomPoster media={media} className="h-[76px] w-[52px]"/>
          <span className="truncate text-sm font-semibold" title={name}>{name}</span>
          <input type="checkbox" className="accent-accent-400" checked={checked.has(media.id)} disabled={busy}
            onChange={event => setChecked(previous => {
              const next = new Set(previous);
              if (event.target.checked) next.add(media.id); else next.delete(media.id);
              return next;
            })}/>
        </label></li>;
      })}</ul>}
      {!candidates.length && !source.isFetching && !failure && <p className="py-2 text-sm text-gray-400">
        {mode === "local" ? "В этом личном списке нет тайтлов, которые можно добавить." : query.trim().length < 2 ? "Введите название тайтла." : "Нет тайтлов, которые можно добавить по этому запросу."}
      </p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#344058] pt-2.5">
        <span className="text-xs text-gray-400" aria-live="polite">Выбрано {selection.length}</span>
        <Button type="submit" variant="primary" disabled={!selection.length || busy}>{busy ? "Добавляем…" : action}</Button>
      </div>
    </form>
  </Modal>;
}
