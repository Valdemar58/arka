"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import { api } from "@/lib/client";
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

export function PersonIdentity({ user, children, className, avatarClass, textClass, link, hoverOnly, onProfileClick }: Props & {
  avatarClass?: string; textClass?: string; link?: boolean; hoverOnly?: boolean; onProfileClick?: () => void;
}) {
  const { data: logins } = useQuery({
    queryKey: ["people-logins"],
    queryFn: () => api<Record<number, string>>("/api/friends?logins"),
    enabled: user.login === undefined,
    staleTime: 60_000,
  });
  const login = user.login ?? logins?.[user.id];
  const identity = <>
    <span className="block truncate text-sm font-medium">{children ?? user.name}</span>
    {login && <span className="block truncate text-xs leading-tight text-gray-400" title={`@${login}`}>@{login}</span>}
  </>;
  return <span className={cx("inline-flex min-w-0 max-w-full items-center gap-2.5", className)}>
    <UserAvatar user={user} hoverOnly={hoverOnly} className={avatarClass ?? "size-9 text-sm"} />
    {link ? <PersonProfileLink user={user} onClick={onProfileClick} aria-label={`Открыть профиль ${user.name}`} className={cx("min-w-0 rounded-sm hover:text-accent-200", textClass)}>{identity}</PersonProfileLink>
      : <PersonPreview user={user} hoverOnly className={cx("min-w-0", textClass)}>{identity}</PersonPreview>}
  </span>;
}
