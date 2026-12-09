"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "./Avatar";
import { PersonIdentity } from "./PersonPreview";
import type { PreviewUser } from "./PersonHoverCard";
import { cx } from "./ui";

type Member = PreviewUser & { unavailable?: boolean };

export function RoomMemberStack({ members, label, limit = 4, compact = false, showHeading = true }: {
  members: Member[]; label: string; limit?: number; compact?: boolean; showHeading?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const [position, setPosition] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return;
    const place = () => {
      if (!trigger.current || !panel.current) return;
      const rect = trigger.current.getBoundingClientRect();
      const width = panel.current.offsetWidth;
      const height = panel.current.offsetHeight;
      const left = Math.max(8, Math.min(rect.left, innerWidth - width - 8));
      const top = rect.bottom + height + 8 <= innerHeight - 8
        ? rect.bottom + 8 : Math.max(8, rect.top - height - 8);
      setPosition({ left, top });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(panel.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || trigger.current?.contains(target) || panel.current?.contains(target)
        || target.closest("[data-person-preview]")) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("[data-person-preview]")) return;
      event.stopImmediatePropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  if (!members.length) return null;
  const size = compact ? "size-6" : "size-8";
  return <>
    <button ref={trigger} type="button" aria-label={`${label} · ${members.length}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      className="inline-flex shrink-0 items-center -space-x-2 rounded-full align-middle focus-visible:outline-2 focus-visible:outline-accent-300"
      onClick={() => setOpen(!open)}
      onKeyDown={event => {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        if (!open) setOpen(true);
        requestAnimationFrame(() => panel.current?.querySelector("button")?.focus());
      }}>
      {members.slice(0, limit).map(member => member.unavailable
        ? <span key={member.id} className={cx("grid place-items-center rounded-full bg-gray-700 text-xs ring-2 ring-gray-900", size)}>?</span>
        : <Avatar key={member.id} user={member} className={cx("text-xs ring-2 ring-gray-900", size)} />)}
      {members.length > limit && <span className={cx("grid place-items-center rounded-full bg-gray-700 px-0.5 text-xs ring-2 ring-gray-900", size)}>+{members.length - limit}</span>}
    </button>
    {open && createPortal(<div ref={panel} id={id} role="dialog" aria-label={label} data-room-member-popup
      className="fixed z-[70] max-h-[min(22rem,calc(100dvh-1rem))] w-64 max-w-[calc(100vw-1rem)] overflow-auto overscroll-contain rounded-xl bg-gray-800 p-2 shadow-xl ring-1 ring-gray-700"
      style={position}>
      {showHeading&&<p className="px-2 pt-1.5 pb-2 text-xs font-medium text-gray-400">{label}</p>}
      <ul className="space-y-1">
        {members.map(member => <li key={member.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-gray-700/50">
          {member.unavailable ? <span className="text-sm text-gray-400">{member.name}</span> : <PersonIdentity user={member} link />}
        </li>)}
      </ul>
    </div>, document.fullscreenElement ?? document.body)}
  </>;
}
