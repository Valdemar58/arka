"use client";
import { CheckIcon, ChevronDownIcon, MinusIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useList, useListMutation } from "@/lib/client";
import { episodeProgress } from "@/lib/entry-rules";
import { LIST_LABELS } from "@/lib/labels";
import { LIST_STATUSES, type ListEntry, type ListEntryWithMedia, type ListStatus, type MediaLite } from "@/lib/types";
import { CONTROL_BASE, CONTROL_NEUTRAL, CONTROL_SIZES, cx } from "./ui";

export const STATUS_COLORS: Record<ListStatus | "waiting", string> = {
  watching: "bg-green-600 border-green-500",
  planned: "bg-indigo-600 border-indigo-500",
  waiting: "bg-purple-600 border-purple-500",
  completed: "bg-sky-600 border-sky-500",
  on_hold: "bg-yellow-600 border-yellow-500",
  dropped: "bg-red-700 border-red-600",
  rewatching: "bg-teal-600 border-teal-500",
};

/** Кнопка статуса: нейтральная с оттенком цвета статуса (в одной системе с остальными кнопками). */
const STATUS_TINT: Record<ListStatus | "waiting", string> = {
  watching: "bg-green-500/15 ring-green-500/50 text-green-100 hover:bg-green-500/25",
  planned: "bg-indigo-500/15 ring-indigo-500/50 text-indigo-100 hover:bg-indigo-500/25",
  waiting: "bg-purple-500/15 ring-purple-500/50 text-purple-100 hover:bg-purple-500/25",
  completed: "bg-sky-500/15 ring-sky-500/50 text-sky-100 hover:bg-sky-500/25",
  on_hold: "bg-yellow-500/15 ring-yellow-500/50 text-yellow-100 hover:bg-yellow-500/25",
  dropped: "bg-red-500/15 ring-red-500/50 text-red-100 hover:bg-red-500/25",
  rewatching: "bg-teal-500/15 ring-teal-500/50 text-teal-100 hover:bg-teal-500/25",
};

export const entryKey = (e: Pick<ListEntry, "status" | "waiting">) => (e.waiting ? "waiting" : e.status);

type Option = { key: ListStatus | "waiting"; patch: { status: ListStatus; waiting: boolean } };
const OPTIONS: Option[] = [
  { key: "watching", patch: { status: "watching", waiting: false } },
  { key: "planned", patch: { status: "planned", waiting: false } },
  { key: "waiting", patch: { status: "planned", waiting: true } },
  ...LIST_STATUSES.filter((s) => !["watching", "planned"].includes(s)).map(
    (s): Option => ({ key: s, patch: { status: s, waiting: false } })),
];

export function ListControl({ media, compact, titleLayout = false, currentEntry, onChanged }: {
  media: MediaLite; compact?: boolean; titleLayout?: boolean; currentEntry?: ListEntry | null; onChanged?: (entry: ListEntryWithMedia) => void;
}) {
  const { byId } = useList(currentEntry === undefined);
  const { upsert, remove } = useListMutation();
  const entry = currentEntry === undefined ? byId.get(media.id) : currentEntry;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = menu.current;
    const button = trigger.current;
    if (!open || !panel || !button) return;
    const align = () => {
      // On phones .mobile-popover already positions the panel in the viewport.
      if (getComputedStyle(panel).position === "fixed") {
        panel.style.removeProperty("left");
        return;
      }
      const available = document.documentElement.clientWidth - button.getBoundingClientRect().left - 16;
      panel.style.left = `${Math.min(0, available - panel.offsetWidth)}px`;
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(document.querySelector("main") ?? document.body);
    window.addEventListener("resize", align);
    return () => { observer.disconnect(); window.removeEventListener("resize", align); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const current = entry ? entryKey(entry) : null;
  // Статус по отметке серии (Смотрю / Пересматриваю / Просмотрено) решает сервер — lib/entry-rules.ts
  const update = (patch: import("@/lib/client").EntryPatch) => upsert.mutate({ media, patch }, {
    onSuccess: result => { if (result.entry) onChanged?.(result.entry); },
  });
  const setEpisodes = (n: number) => update({ episodes: n });
  const { fresh, remaining } = entry ? episodeProgress(entry, media) : { fresh: 0, remaining: 0 };

  const progressControls = (entry && ["watching", "rewatching", "on_hold"].includes(entry.status) && (
        <div className="flex max-w-full flex-wrap items-center gap-1.5">
        <div className={cx(CONTROL_BASE, CONTROL_SIZES[compact ? "sm" : "md"], "max-w-full gap-0 overflow-hidden bg-gray-800/80 px-0 text-gray-100 ring-gray-600")}>
          <button className="flex h-full items-center px-2 text-gray-400 hover:bg-gray-700 hover:text-white disabled:opacity-40" disabled={entry.episodes <= 0}
            onClick={() => setEpisodes(entry.episodes - 1)} aria-label="Минус серия">
            <MinusIcon className="h-4 w-4" />
          </button>
          <span className={cx("whitespace-nowrap text-center tabular-nums", compact ? "min-w-10" : "min-w-14")} title="Просмотрено серий">
            {entry.episodes}/{media.episodes ?? "?"}
          </span>
          <button className="flex h-full items-center px-2 text-gray-400 hover:bg-gray-700 hover:text-white disabled:opacity-40"
            disabled={Boolean(media.episodes && entry.episodes >= media.episodes)}
            onClick={() => setEpisodes(entry.episodes + 1)} aria-label="Плюс серия">
            <PlusIcon className="h-4 w-4" />
          </button>
        </div>
          {fresh > 0 ? (
            <span className="mr-1.5 whitespace-nowrap rounded-md bg-indigo-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-200"
              title={`Вышло ${fresh} с вашей последней отметки (всего не просмотрено: ${remaining})`}>
              +{fresh}{compact ? "" : " новых"}
            </span>
          ) : remaining > 0 && (
            <span className="mr-2 whitespace-nowrap text-[11px] text-gray-400" title="Вышедших, но ещё не просмотренных">
              {compact ? `−${remaining}` : `осталось ${remaining}`}
            </span>
          )}
        </div>
      ));

  return (
    <div className={titleLayout ? "min-w-0" : "flex flex-wrap items-center gap-2"}>
      <div ref={ref} className="relative max-w-full" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }} onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); trigger.current?.focus(); } }}>
        <button ref={trigger} aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          title={current ? LIST_LABELS[current] : undefined}
          className={cx(CONTROL_BASE, "max-w-full", titleLayout ? "h-11 w-full min-w-0 px-3 text-sm" : CONTROL_SIZES[compact ? "sm" : "md"], current ? STATUS_TINT[current] : CONTROL_NEUTRAL)}
        >
          {current ? <span className={cx("h-2 w-2 rounded-full border", STATUS_COLORS[current])} /> : <PlusIcon className="h-4 w-4" />}
          <span className="min-w-0 truncate">{current ? LIST_LABELS[current] : "В список"}</span>
          <ChevronDownIcon className="h-4 w-4 opacity-70" />
        </button>
        {open && (
          <div ref={menu} role="dialog" aria-label="Личный список" className="mobile-popover absolute left-0 z-40 mt-1 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg bg-gray-800 py-1 shadow-xl ring-1 ring-gray-600">
            {OPTIONS.map((o) => (
              <button
                key={o.key}
                onClick={() => {
                  update(o.patch);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700"
              >
                <span className="flex items-center gap-2">
                  <span className={cx("h-2.5 w-2.5 rounded-full border", STATUS_COLORS[o.key])} />
                  {LIST_LABELS[o.key]}
                </span>
                {current === o.key && <CheckIcon className="h-4 w-4 text-indigo-400" />}
              </button>
            ))}
            {entry && (
              <button
                onClick={() => {
                  remove.mutate(media.id);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 border-t border-gray-700 px-3 py-2 text-left text-sm text-red-300 hover:bg-gray-700"
              >
                <TrashIcon className="h-4 w-4" /> Убрать из списков
              </button>
            )}
            {titleLayout && progressControls && <div className="border-t border-gray-700 p-3">{progressControls}</div>}
          </div>
        )}
      </div>

      {!titleLayout && progressControls}
    </div>
  );
}
