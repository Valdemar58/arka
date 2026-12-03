"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Avatar } from "./Avatar";
import { usePersonHover } from "./HoverCard";
import type { PreviewUser } from "./PersonHoverCard";
import { cx } from "./ui";

type Props = { user: PreviewUser; children?: ReactNode; className?: string };

export function PersonPreview({ user, children, className, hoverOnly }: Props & { hoverOnly?: boolean }) {
  const { anchor, open } = usePersonHover(user);
  if (hoverOnly) return <span {...anchor} data-person-anchor className={className}>{children ?? user.name}</span>;
  return <button type="button" {...anchor} data-person-anchor aria-label={`Мини-профиль ${user.name}`}
    className={cx("rounded-sm text-left focus-visible:outline-2 focus-visible:outline-accent-300", className)}
    onClick={event => {
      event.stopPropagation();
      anchor.onClick?.(event);
      open(event.currentTarget);
    }}>{children ?? user.name}</button>;
}

export function UserAvatar({ user, className, hoverOnly }: Pick<Props, "user" | "className"> & { hoverOnly?: boolean }) {
  return <PersonPreview user={user} hoverOnly={hoverOnly} className="inline-flex shrink-0 rounded-full align-middle">
    <Avatar user={user} className={className} />
  </PersonPreview>;
}

export function PersonProfileLink({ user, children, onClick, ...props }: Props & Omit<ComponentProps<typeof Link>, "href" | "children">) {
  const { anchor, open } = usePersonHover(user);
  return <Link {...props} {...anchor} aria-keyshortcuts="ArrowDown" data-person-anchor href={`/users/${user.id}`} onClick={event => {
    anchor.onClick?.(event);
    onClick?.(event);
  }} onKeyDown={event => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    open(event.currentTarget);
  }}>{children ?? user.name}</Link>;
}
