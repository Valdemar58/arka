"use client";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { NOTICE_GROUPS } from "@/lib/notice-kinds";
import type { NoticeCounts } from "@/lib/types";
import { cx } from "./ui";

/** The same filter strip is used by the bell popover and the full history page. */
export function NoticeTabs({ value, onChange, unread, surface = "canvas" }: { value: string; onChange: (g: string) => void; unread?: NoticeCounts; surface?: "canvas" | "panel" }) {
  const viewport = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [edges, setEdges] = useState({ left: false, right: false }), [dragging, setDragging] = useState(false);
  const measure = useCallback(() => {
    const el = viewport.current; if (!el) return;
    const next = { left: el.scrollLeft > 1, right: el.scrollWidth - el.clientWidth - el.scrollLeft > 1 };
    setEdges(old => old.left === next.left && old.right === next.right ? old : next);
  }, []);
  const finish = useCallback(() => {
    if (drag.current?.moved) suppressClick.current = true;
    drag.current = null; setDragging(false);
  }, []);
  const reveal = useCallback((button: HTMLElement) => {
    const el = viewport.current; if (!el) return;
    const bounds = el.getBoundingClientRect(), item = button.getBoundingClientRect();
    if (item.left < bounds.left + 36) el.scrollBy({ left: item.left - bounds.left - 36, behavior: "instant" });
    else if (item.right > bounds.right - 36) el.scrollBy({ left: item.right - bounds.right + 36, behavior: "instant" });
  }, []);
  useEffect(() => {
    const el = viewport.current, content = track.current; if (!el || !content) return;
    const observer = new ResizeObserver(measure); observer.observe(el); observer.observe(content);
    el.addEventListener("scroll", measure, { passive: true }); window.addEventListener("blur", finish); measure();
    return () => { observer.disconnect(); el.removeEventListener("scroll", measure); window.removeEventListener("blur", finish); };
  }, [measure, finish]);
  useEffect(() => {
    const selected = track.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (selected) reveal(selected);
  }, [value, reveal]);
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    if (!(e.buttons & 1)) { finish(); return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
      d.moved = true; setDragging(true); e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (d.moved) { e.preventDefault(); e.currentTarget.scrollLeft = d.left - dx; }
  }
  function page(direction: number) {
    const el = viewport.current; if (!el) return;
    el.scrollBy({ left: direction * Math.max(120, el.clientWidth * .7), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  const background = surface === "panel" ? "var(--color-gray-800)" : "var(--color-gray-900)";
  return <div className="relative min-w-0 max-w-full" aria-label="Категории уведомлений">
    <div ref={viewport} className={cx("overflow-x-auto overflow-y-hidden overscroll-x-contain [&::-webkit-scrollbar]:hidden", dragging ? "cursor-grabbing select-none" : "cursor-grab")} style={{ scrollbarWidth: "none" }}
      onPointerDown={e => { if (e.pointerType === "mouse" && e.button === 0) { suppressClick.current = false; drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, moved: false }; } }}
      onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onPointerLeave={() => { if (!drag.current?.moved) finish(); }}
      onClickCapture={e => { if (suppressClick.current && e.detail > 0) { e.preventDefault(); e.stopPropagation(); } }}
      onFocusCapture={e => { if ((e.target as HTMLElement).dataset.noticeFilter) reveal(e.target as HTMLElement); }}>
      <div ref={track} className="flex w-max min-w-full items-center gap-1 px-1 py-0.5">
        {NOTICE_GROUPS.map(([g, label]) => {
          const n = unread?.[g] ?? 0;
          return <button key={g} type="button" data-notice-filter={g} aria-pressed={value === g} onClick={() => onChange(g)}
            className={cx("inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent-300 motion-reduce:transition-none pointer-coarse:min-h-11", value === g ? "bg-gray-100 text-gray-900" : "text-gray-300 hover:bg-gray-700")}>
            {label}{n > 0 && <span className="tone-accent solid rounded-full px-1.5 text-[11px] font-semibold tabular-nums">{n > 99 ? "99+" : n}</span>}
          </button>;
        })}
      </div>
    </div>
    {([{ show: edges.left, direction: -1, label: "Предыдущие категории", Icon: ChevronLeftIcon }, { show: edges.right, direction: 1, label: "Следующие категории", Icon: ChevronRightIcon }] as const).map(({ show, direction, label, Icon }) => show && <div key={direction} className={cx("pointer-events-none absolute inset-y-0 flex w-11 items-center", direction < 0 ? "left-0 justify-start" : "right-0 justify-end")} style={{ background: `linear-gradient(to ${direction < 0 ? "right" : "left"},${background} 65%,transparent)` }}>
      <button type="button" aria-label={label} onClick={() => page(direction)} className={cx("pointer-events-auto grid h-8 w-8 place-items-center rounded-full text-gray-200 shadow-sm ring-1 ring-gray-600 transition-colors hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300 motion-reduce:transition-none pointer-coarse:h-11 pointer-coarse:w-11", surface === "panel" ? "bg-gray-800" : "bg-gray-900")}><Icon className="h-4 w-4"/></button>
    </div>)}
  </div>;
}
