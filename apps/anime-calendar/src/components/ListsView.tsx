"use client";
import Link from "next/link";
import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api, useList, useListMutation, useUserList } from "@/lib/client";
import { LIST_LABELS } from "@/lib/labels";
import { displayTitle } from "@/lib/schedule";
import { formatDate, relative } from "@/lib/time";
import type { ListEntryWithMedia, ListPage, ListStatus } from "@/lib/types";
import { useListScroll, useListSearch } from "@/lib/useListPaging";
import { entryKey, ListControl } from "./ListControl";
import { TitleCard } from "./TitleCard";
import { PersonPreview } from "./PersonPreview";
import { Button, cx, EmptyState, ErrorBox, Skel } from "./ui";

const TABS: (ListStatus | "waiting")[] = ["watching", "waiting", "planned", "completed", "on_hold", "dropped", "rewatching"];

/** Ближайшее событие тайтла: следующая серия или финал. */
const nextAt = (e: ListEntryWithMedia) => e.media?.nextAiringEpisode?.airingAt ?? Number.MAX_SAFE_INTEGER;

/** Мои списки или (owner) чужие — только чтение, со своим статусом рядом. */
export function ListsView({ owner }: { owner?: { id: number; name: string } } = {}) {
  const mine = useList(Boolean(owner));
  const theirs = useUserList(owner?.id ?? 0, Boolean(owner));
  const { params, search, query, change } = useListSearch();
  const requested = params.get("tab") as (typeof TABS)[number];
  const tab = TABS.includes(requested) ? requested : "watching";
  const pages = useInfiniteQuery({
    queryKey: ["list", "page", tab, query],
    queryFn: ({ pageParam, signal }) => api<ListPage<ListEntryWithMedia>>(
      `/api/list?${new URLSearchParams({ tab, q: query, offset: String(pageParam) })}`, { signal },
    ),
    enabled: !owner, initialPageParam: 0, getNextPageParam: last => last.next ?? undefined, staleTime: 60_000,
  });
  const totals = useQuery({ queryKey: ["list", "counts"], queryFn: () => api<Partial<Record<typeof tab, number>>>("/api/list?scope=counts"), enabled: !owner, staleTime: 60_000 });
  const { isLoading, error } = owner ? theirs : pages;
  const { upsert } = useListMutation();
  const scope = `personal:${tab}:${query}`;
  const [moved, setMoved] = useState<{ scope: string; rows: { entry: ListEntryWithMedia; index: number }[] }>({scope,rows:[]});
  const personal = [...new Map(pages.data?.pages.flatMap(page => page.items.map(entry => [entry.anilistId, entry] as const))).values()];
  useListScroll(scope, owner || query !== search.trim() ? 0 : pages.data?.pages.length ?? 0,
    Boolean(pages.hasNextPage && !pages.isFetchNextPageError), pages.isFetching, () => { void pages.fetchNextPage(); });
  const all = theirs.data ?? [];
  const counts = owner ? Object.fromEntries(TABS.map(t => [t, all.filter(e => entryKey(e) === t).length])) : totals.data;
  let items = owner ? all.filter(e => entryKey(e) === tab) : personal;
  function remember(entry: ListEntryWithMedia, index: number) {
    setMoved(previous => {
      const current = previous.scope === scope ? previous.rows : [];
      const rest = current.filter(row => row.entry.anilistId !== entry.anilistId);
      return { scope, rows: entryKey(entry) === tab ? rest : [...rest, { entry, index }] };
    });
  }
  if (!owner && moved.scope === scope && moved.rows.length) {
    const pinned = new Set(moved.rows.map(row => row.entry.anilistId));
    items = items.filter(e => !pinned.has(e.anilistId));
    for (const {entry,index} of [...moved.rows].sort((a,b)=>a.index-b.index)) items.splice(index,0,entry);
  }
  const back = (e: ListEntryWithMedia) => e.media && upsert.mutate({
    media: e.media, patch: tab === "waiting" ? { status: "planned", waiting: true } : { status: tab as ListStatus, waiting: false },
  }, {onSuccess: result => { if (result.entry) remember(result.entry,0); }});
  // Для онгоингов сначала то, что выходит раньше
  if (owner && (tab === "watching" || tab === "waiting")) items = [...items].sort((a, b) => nextAt(a) - nextAt(b));

  return (
    <div>
      {!owner && <h1 className="mb-5 text-2xl font-bold sm:text-3xl">Мои списки</h1>}
      <div aria-label="Статусы списка" className="mb-6 flex min-w-0 gap-1 overflow-x-auto overflow-y-hidden border-b border-gray-700">
        {TABS.map((t) => (
          <button key={t} onClick={() => { setMoved({scope,rows:[]}); change({ tab: t === "watching" ? null : t }); }}
            aria-pressed={tab === t}
            className={cx("shrink-0 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition",
              tab === t ? "border-indigo-500 text-white" : "border-transparent text-gray-400 hover:text-gray-200")}>
            {LIST_LABELS[t]}{" "}
            {!counts && !totals.isError
              ? <span className="inline-flex align-middle"><Skel className="ml-1 h-5 w-7 rounded-full" /></span>
              : counts && <span className="ml-1 rounded-full bg-gray-700 px-2 py-0.5 text-xs">{counts[t] ?? 0}</span>}
          </button>
        ))}
      </div>
      {!owner && <input type="search" maxLength={120} className="form-field mb-5 h-9 w-full max-w-sm px-2 text-sm" aria-label="Найти тайтл в списке"
        placeholder="Найти тайтл" value={search} onChange={event => { setMoved({scope,rows:[]}); change({q:event.target.value}); }}/>}

      {error && !items.length ? <div className="space-y-2"><ErrorBox error={error}/><Button size="sm" onClick={()=>void (owner?theirs.refetch():pages.refetch())}>Повторить</Button></div> : isLoading ? (
        // Постеры с местом под кнопку списка — сетка та же, что у настоящих карточек
        <div aria-busy className="poster-grid gap-y-6">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i}>
              <Skel className="aspect-2/3 w-full rounded-xl" />
              <Skel className="mt-2 h-7 w-28 rounded-lg" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        query && !owner ? <EmptyState title="Ничего не найдено"/> : owner ? <EmptyState title="Здесь пока пусто"><PersonPreview user={owner} /> ещё ничего сюда не добавил.</EmptyState> : <EmptyState title="Здесь пока пусто">
          Добавляй тайтлы из <Link href="/calendar" className="text-indigo-300 underline">календаря</Link> или{" "}
          <Link href="/browse" className="text-indigo-300 underline">каталога</Link>. Если привязан Shikimori, списки подтянутся оттуда.
        </EmptyState>
      ) : (
        <div className="poster-grid gap-y-6">
          {items.map((e,index) =>
            e.media ? (
              entryKey(e) === tab ? (
                <TitleCard key={e.anilistId} media={e.media} listLink={!owner}
                  footer={owner ? <TheirEntry e={e} mine={mine.byId.get(e.anilistId)} /> : <ListControl media={e.media} compact currentEntry={e} onChanged={entry=>remember(entry,index)} />} />
              ) : (
                <div key={e.anilistId} className="relative">
                  <div className="pointer-events-none opacity-35 grayscale"><TitleCard media={e.media} /></div>
                  <div className="absolute inset-x-2 top-1/3 flex flex-col items-center gap-2 rounded-lg bg-gray-900/90 p-3 text-center text-sm ring-1 ring-gray-600">
                    <span className="text-gray-300">Перемещено в «{LIST_LABELS[entryKey(e)]}»</span>
                    <button onClick={() => back(e)} className="rounded-md border border-gray-600 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700">
                      Вернуть
                    </button>
                  </div>
                </div>
              )
            ) : (
              <div key={e.anilistId} className="text-sm text-gray-400">#{e.anilistId} (загружается)</div>
            ))}
        </div>
      )}
      {!owner && pages.hasNextPage && <div className="mt-5 space-y-2 text-center">
        {pages.isFetchNextPageError && <ErrorBox error={pages.error}/>}
        <Button size="sm" disabled={pages.isFetchingNextPage} onClick={()=>void pages.fetchNextPage()}>
          {pages.isFetchingNextPage ? "Загрузка…" : pages.isFetchNextPageError ? "Повторить" : "Показать ещё"}
        </Button>
      </div>}

      {tab === "waiting" && items.some((e) => e.media?.nextAiringEpisode) && (
        <div className="mt-10 rounded-xl bg-gray-800/50 p-5 ring-1 ring-gray-700">
          <h2 className="mb-3 font-semibold">Ближайшие события</h2>
          <ul className="space-y-1.5 text-sm">
            {items.filter((e) => e.media?.nextAiringEpisode).map((e) => {
              const m = e.media!;
              const next = m.nextAiringEpisode!;
              return (
                <li key={e.anilistId} className="flex justify-between gap-4">
                  <Link href={`/anime/${m.id}`} className="truncate hover:text-indigo-300">{displayTitle(m.title)}</Link>
                  <span className="shrink-0 text-right text-gray-400">
                    эп. {next.episode}{m.episodes === next.episode ? " (финал)" : ""} {relative(next.airingAt)}
                    {m.finaleAt && m.episodes !== next.episode && (
                      <span className="block text-xs text-purple-300">финал: {formatDate(m.finaleAt, true)}, {relative(m.finaleAt)}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Подпись под карточкой в чужом списке: его оценка/серии/«советую» и мой статус. */
function TheirEntry({ e, mine }: { e: ListEntryWithMedia; mine?: ListEntryWithMedia }) {
  const total = e.media?.episodes;
  return (
    <div className="space-y-0.5 text-xs">
      <p className="flex flex-wrap gap-x-2 text-gray-300">
        {e.score > 0 && <span className="text-amber-300">★ {e.score}</span>}
        {e.status !== "completed" && e.episodes > 0 && <span>{e.episodes}{total ? `/${total}` : ""} эп.</span>}
        {e.recommend === true && <span className="text-green-300">советует</span>}
        {e.recommend === false && <span className="text-red-300">не советует</span>}
      </p>
      <p className={mine ? "text-indigo-300" : "text-gray-500"}>{mine ? `у вас: ${LIST_LABELS[entryKey(mine)].toLowerCase()}` : "нет у вас"}</p>
    </div>
  );
}
