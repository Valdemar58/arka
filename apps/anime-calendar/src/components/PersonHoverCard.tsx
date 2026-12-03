"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { ProfilePreviewResponse } from "@/app/api/users/[id]/stats/route";
import { achievementDef, GROUP_SHAPE, progressToNext } from "@/lib/achievements";
import { api } from "@/lib/client";
import { GENRE_LABELS } from "@/lib/labels";
import type { Person } from "@/lib/types";
import { AchievementBadge } from "./AchievementBadge";
import { Avatar } from "./Avatar";
import { Badge } from "./ui";

export type PreviewUser = Pick<Person, "id" | "name"> & Partial<Pick<Person, "login" | "role" | "visible" | "taste">>;

export function PersonHoverCard({ person, onClose }: { person: PreviewUser; onClose: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const { data, isFetching, isError } = useQuery({
    queryKey: ["person-preview", person.id],
    queryFn: ({ signal }) => api<ProfilePreviewResponse>(`/api/users/${person.id}/stats?preview=1`, { signal }),
    enabled: person.visible !== false,
    refetchOnMount: "always",
    retry: false,
  });
  const details = person.visible !== false && !isFetching && !isError ? data : undefined;
  const profile = details?.profile;
  const login = details?.login ?? person.login;
  const role = details?.role ?? person.role;
  const level = profile?.level;
  const genres = profile?.genres ?? [];
  const medals = profile?.medals.flatMap(medal => {
    const definition = achievementDef(medal.id);
    return definition ? [{ medal, definition }] : [];
  }) ?? [];
  const active = medals.find(({ medal }) => medal.id === picked);
  const progress = level ? Math.round(Math.max(0, Math.min(1, level.progress)) * 100) : 0;

  return <section aria-label={`Мини-профиль ${person.name}`} className="overflow-hidden rounded-2xl bg-gray-800">
    <header className="flex items-center gap-3 bg-[radial-gradient(ellipse_at_top_right,var(--color-accent-900),transparent_72%)] px-4 py-4">
      <Avatar user={person} className="size-13 text-xl" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-lg font-semibold leading-tight sm:text-xl" title={person.name}>{person.name}</h2>
          {role && <Badge tone="accent" className="shrink-0 whitespace-nowrap">{role === "admin" ? "Администратор" : "Модератор"}</Badge>}
        </div>
        {login && <p className="mt-1 truncate text-sm text-gray-400" title={`@${login}`}>@{login}</p>}
      </div>
    </header>
    <div className="space-y-4 px-4 pb-4">
      {(person.visible === false || details?.profile === null) && <p className="text-sm text-gray-400">Профиль закрыт</p>}
      {person.visible !== false && isFetching && <p role="status" className="text-sm text-gray-400">Загружаем профиль…</p>}
      {person.visible !== false && isError && <p role="status" className="text-sm text-gray-400">Данные профиля недоступны</p>}
      {level && <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
          <p className="font-semibold text-warning-200">Уровень {level.level} · {level.rank}</p>
          <span className="tabular-nums text-gray-400">{level.inLevel} / {level.levelSize} опыта</span>
        </div>
        <div role="progressbar" aria-label="Опыт до следующего уровня" aria-valuenow={progress}
          className="mt-1.5 h-1 overflow-hidden rounded-full bg-gray-700">
          <div className="h-full rounded-full bg-warning-300" style={{ width: `${progress}%` }} />
        </div>
      </div>}
      {genres.length > 0 && <div>
        <p className="mb-1.5 text-xs text-gray-400">Любимые жанры</p>
        <ul className="flex flex-wrap gap-1.5">
          {genres.map(({ genre }) => <li key={genre}><Badge tone="accent">{GENRE_LABELS[genre] ?? genre}</Badge></li>)}
        </ul>
      </div>}
      {medals.length > 0 && <div>
        <p className="mb-1.5 text-xs text-gray-400">Медали из профиля</p>
        <div className="flex flex-wrap gap-1.5">
          {medals.map(({ medal, definition }) => <button key={medal.id} type="button" aria-label={definition.name}
            aria-pressed={picked === medal.id} title={definition.name} onClick={() => setPicked(picked === medal.id ? null : medal.id)}
            className="grid size-10 place-items-center rounded-lg bg-gray-700/50 hover:bg-gray-600/70 focus-visible:outline-2 focus-visible:outline-accent-300 aria-pressed:bg-accent-500/25">
            <AchievementBadge icon={definition.icon} tier={medal.tier} shape={GROUP_SHAPE[definition.group]} size={29}
              progress={progressToNext(medal.value, definition.thresholds).ratio} />
          </button>)}
        </div>
        <p aria-live="polite" className="mt-1 min-h-4 text-xs text-warning-200">{active?.definition.name}</p>
      </div>}
    </div>
    <footer className="flex items-center justify-between gap-2 border-t border-gray-700 px-4 py-2 text-xs">
      <span className="text-gray-400">{profile && person.taste != null && `Совпадение вкусов ${person.taste}%`}</span>
      <button type="button" onClick={onClose} className="ml-auto rounded-md px-2 py-1.5 text-accent-200 hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300">Закрыть</button>
    </footer>
  </section>;
}
