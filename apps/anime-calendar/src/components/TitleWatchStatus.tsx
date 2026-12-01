"use client";
import Link from "next/link";
import { PlayIcon } from "@heroicons/react/24/outline";
import { titleWatchTarget } from "@/lib/title-watch";
import { STATUS_LABELS, label } from "@/lib/labels";
import type { AnimeDetails } from "@/lib/types";

export function TitleWatchStatus({ media, watched, now }: { media: AnimeDetails; watched: number; now: number }) {
  const { complete, target } = titleWatchTarget(media, watched, Math.floor(now / 1000));
  const available = target !== null;
  return <div className="space-y-2">
    {available ? <Link href={`/anime/${media.id}/watch/${target}`} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-500 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-300"><PlayIcon className="h-4 w-4" />{complete ? "Пересмотреть" : "Смотреть"}</Link>
      : <button disabled className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gray-800 px-4 py-2 text-sm text-gray-400"><PlayIcon className="h-4 w-4" />Смотреть</button>}

  </div>;
}

export function TitleWatchHint({ media, watched, now }: { media: AnimeDetails; watched: number; now: number }) {
  const { complete, target } = titleWatchTarget(media, watched, Math.floor(now / 1000));
  const available = target !== null;
  return <p className="text-xs text-gray-400">{watched > 0 ? complete ? "Начать с 1 серии" : available ? `Продолжить с ${target} серии` : "Вы посмотрели все вышедшие серии · Ждём продолжения" : available ? "Начать с 1 серии" : "Просмотр станет доступен после выхода"}</p>;
}

export function TitleReleaseStatus({ media, watched, now }: { media: AnimeDetails; watched: number; now: number }) {
  const { aired } = titleWatchTarget(media, watched, Math.floor(now / 1000));
  return <div className="mb-5 rounded-xl bg-gray-800/60 px-4 py-3">
    <p className="font-medium text-gray-100">{label(STATUS_LABELS, media.status)}{aired !== null && media.status !== "NOT_YET_RELEASED" ? ` · ${aired}${media.episodes ? ` из ${media.episodes}` : ""} серий` : ""}</p>
    {aired === null && <p className="mt-1 text-sm text-gray-400">Количество вышедших серий уточняется</p>}
  </div>;
}
