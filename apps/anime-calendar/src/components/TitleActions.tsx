"use client";
import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { AnimeDetails } from "@/lib/types";
import { displayTitle } from "@/lib/schedule";
import { DesktopDownloadLink } from "./DesktopDownloads";
import { EpisodeAlerts } from "./EpisodeAlerts";
import { ListControl } from "./ListControl";
import { RequestButton } from "./RequestButton";
import { TogetherBar } from "./TogetherBar";
import { TitleWatchHint, TitleWatchStatus } from "./TitleWatchStatus";
import { VoicesButton } from "./VoicesButton";
import { modalsOpen } from "./ui";

function TitleMoreMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = (restore = false) => { setOpen(false); if (restore) trigger.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return <div ref={box} className="relative" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
  }} onKeyDown={e => {
    // Dialogs rendered in portals retain React ancestry, but own their keyboard controls.
    if (!box.current?.contains(e.target as Node) || modalsOpen()) return;
    if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    if (!open) { setOpen(true); return; }
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    items[e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  }}>
    <button ref={trigger} type="button" aria-label="Дополнительные действия" title="Дополнительные действия" aria-haspopup="menu" aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(!open)} className="grid h-11 w-11 place-items-center rounded-lg bg-gray-800 text-gray-300 transition-colors hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300">
      <EllipsisHorizontalIcon className="h-5 w-5" />
    </button>
    <div ref={menu} id={id} role="menu" aria-label="Дополнительные действия" hidden={!open}
      className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] space-y-0.5 rounded-xl bg-gray-800 p-1.5 shadow-xl shadow-black/30"
      onClick={e => { if (box.current?.contains(e.target as Node) && (e.target as Element).closest('[role="menuitem"]:not(:disabled)')) close(true); }}>
      {children}
    </div>
  </div>;
}

export function TitleActions({ media, watched, now, together, undo, openVoices }: {
  media: AnimeDetails; watched: number; now: number; together?: number; undo?: number; openVoices?: boolean;
}) {
  return <div className="space-y-2 pt-2">
    <div className="w-full max-w-80"><TitleWatchStatus media={media} watched={watched} now={now} /></div>
    <TogetherBar media={media} together={together} undo={undo} renderActions={social => (<>
      <div className="grid w-full max-w-80 grid-cols-[minmax(0,1fr)_2.75rem] gap-2" data-title-action-row>
        <ListControl media={media} titleLayout />
        <TitleMoreMenu>
          {social}
          <DesktopDownloadLink id={media.id} name={displayTitle(media.title)} menu />
          <RequestButton media={media} menu />
          <VoicesButton media={media} autoFetch initialOpen={openVoices} menu />
          <EpisodeAlerts id={media.id} airing={media.status === "RELEASING" || media.status === "NOT_YET_RELEASED"} menu />
        </TitleMoreMenu>
      </div>
      <TitleWatchHint media={media} watched={watched} now={now} />
    </>)} />
  </div>;
}
