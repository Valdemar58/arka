"use client";

import { useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { PersonProfileLink, UserAvatar } from "./PersonPreview";
import type { PreviewUser } from "./PersonHoverCard";
import { cx, Modal } from "./ui";

type Member = PreviewUser & { unavailable?: boolean };

export function RoomMemberStack({ members, label, limit = 4, compact = false }: {
  members: Member[]; label: string; limit?: number; compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!members.length) return null;
  const size = compact ? "size-6" : "size-8";
  return <>
    <button ref={trigger} type="button" aria-label={`${label} · ${members.length}`} aria-haspopup="dialog" aria-expanded={open}
      className="inline-flex shrink-0 items-center -space-x-2 rounded-full align-middle focus-visible:outline-2 focus-visible:outline-accent-300"
      onClick={() => setOpen(true)}>
      {members.slice(0, limit).map(member => member.unavailable
        ? <span key={member.id} className={cx("grid place-items-center rounded-full bg-gray-700 text-xs ring-2 ring-gray-900", size)}>?</span>
        : <Avatar key={member.id} user={member} className={cx("text-xs ring-2 ring-gray-900", size)} />)}
      {members.length > limit && <span className={cx("grid place-items-center rounded-full bg-gray-700 px-0.5 text-xs ring-2 ring-gray-900", size)}>+{members.length - limit}</span>}
    </button>
    <Modal open={open} title={label} onClose={() => {
      setOpen(false);
      trigger.current?.focus();
    }}>
      <ul className="space-y-1">
        {members.map(member => <li key={member.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-gray-700/50">
          {member.unavailable ? <span className="text-sm text-gray-400">{member.name}</span> : <>
            <UserAvatar user={member} className="size-8 text-xs" />
            <PersonProfileLink user={member} className="min-w-0 truncate text-sm hover:text-accent-200" />
          </>}
        </li>)}
      </ul>
    </Modal>
  </>;
}
