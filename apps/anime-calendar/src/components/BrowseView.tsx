"use client";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/24/outline";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, useList } from "@/lib/client";
import { activeFilterCount, filtersToParams, matchesMedia, type Filters } from "@/lib/filters";
import { SEASON_LABELS } from "@/lib/labels";
import type { CatalogPage } from "@/server/search";
import { useInView } from "@/lib/useInView";
import { useUrlState } from "@/lib/useUrlState";
import { FilterPanel } from "./FilterPanel";
import { FilterPresets } from "./FilterPresets";
import { TitleCard } from "./TitleCard";
import { Button, EmptyState, ErrorBox, Modal, SkelPosters } from "./ui";

const SORTS: [string, string][] = [
  ["POPULARITY_DESC", "Популярные"],
  ["SCORE_DESC", "По оценке AniList"],
  ["TRENDING_DESC", "В тренде"],
  ["START_DATE_DESC", "Новые"],
];

/** «Каталог», «Осень 2026», «2010–2015», «Зима, Весна · с 2020». */
function periodTitle(f: Filters): string {
  const years = f.yearFrom && f.yearFrom === f.yearTo ? String(f.yearFrom)
    : f.yearFrom && f.yearTo ? `${f.yearFrom}–${f.yearTo}`
    : f.yearFrom ? `с ${f.yearFrom}` : f.yearTo ? `по ${f.yearTo}` : "";
  const seasons = f.seasons.map((s) => SEASON_LABELS[s]).join(", ");
  if (!years && !seasons) return "Каталог";
  return f.seasons.length === 1 && years && !years.includes(" ") ? `${seasons} ${years}` : [seasons, years].filter(Boolean).join(" · ");
}

// Keep the first full row in view as the sidebar animates or filters move
// into the rail. Appending another page must not change the scroll position.
function useCatalogPosition(hasPosters: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grid = ref.current;
    if (!grid || !hasPosters) return;
    let anchor: { card: Element; top: number; scrollY: number } | undefined;
    let previous: { width: number; top: number; columns: number; step: number } | undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width } = entry.contentRect;
      if (!grid.firstElementChild || !width || width === previous?.width) return;
      const style = getComputedStyle(grid);
      const columns = style.gridTemplateColumns.split(" ").length;
      const step = grid.firstElementChild.getBoundingClientRect().height + parseFloat(style.rowGap);
      const top = grid.getBoundingClientRect().top + window.scrollY;
      if (previous && window.scrollY > previous.top) {
        if (!anchor || Math.abs(anchor.scrollY - window.scrollY) > 1 || !grid.contains(anchor.card)) {
          const row = Math.ceil((window.scrollY - previous.top) / previous.step);
          const card = grid.children[row * previous.columns];
          anchor = card && { card, top: previous.top + row * previous.step - window.scrollY, scrollY: window.scrollY };
        }
        if (anchor) {
          window.scrollBy({ top: anchor.card.getBoundingClientRect().top - anchor.top, behavior: "instant" });
          anchor.scrollY = window.scrollY;
        }
      }
      previous = { width, top, columns, step };
    });
    observer.observe(grid);
    return () => observer.disconnect();
  }, [hasPosters]);
  return ref;
}

export function BrowseView() {
  const { params, filters, setFilters, setParams } = useUrlState();
  const { byId } = useList();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const rail = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!filtersOpen || !rail.current) return;
    // Let the container query be the only source of the breakpoint.
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setFiltersOpen(false);
    });
    observer.observe(rail.current);
    return () => observer.disconnect();
  }, [filtersOpen]);
  const searching = Boolean(filters.q.trim());
  const sort = params.get("sort") ?? "";
  const searchParams = filtersToParams({ ...filters, list: "any" });
  if (sort) searchParams.set("sort", sort);
  const searchKey = searchParams.toString();
  const firstUrl = searchKey ? `/api/browse?${searchKey}` : "/api/browse";

  const query = useInfiniteQuery({
    queryKey: ["browse", searchKey],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => {
      const p = new URLSearchParams(searchKey);
      p.set("page", String(pageParam));
      if (pageParam === 1) p.set("stage", "first");
      return api<CatalogPage>(`/api/browse?${p}`, { signal });
    },
    getNextPageParam: (last, pages) => (last.hasNextPage ? pages.length + 1 : undefined),
    staleTime: 10 * 60_000,
  });
  const pages = query.data?.pages ?? [];
  const localization = useQuery({
    queryKey: ["browse-localized", searchKey],
    queryFn: ({ signal }) => api<CatalogPage>(firstUrl, { signal }),
    enabled: Boolean(pages[0]?.pendingLocalization),
    staleTime: 300_000,
    retry: false,
  });

  // Фильтр по спискам применяется на клиенте (AniList про наши списки не знает)
  const translated = new Map(localization.data?.media.map(media => [media.id, media]));
  const items = pages.flatMap((page, index) => index === 0 ? page.media.map(media => translated.get(media.id) ?? media) : page.media)
    .filter((m) => matchesMedia(m, { ...filters, q: "" }, byId.get(m.id)));
  const count = activeFilterCount(filters);
  const posters = useCatalogPosition(items.length > 0);
  const more = useInView<HTMLDivElement>(() => void query.fetchNextPage(),
    Boolean(query.hasNextPage && !query.isFetchingNextPage && !query.isFetchNextPageError && !query.isLoading));
  const select = "form-field h-9 min-w-0 px-2 text-sm text-gray-200 max-sm:flex-1";

  return (
    <div className="catalog-layout page-fluid flex gap-6">
      <div className="min-w-0 flex-1">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <h1 className="mr-auto min-w-0 wrap-anywhere text-2xl font-bold max-sm:w-full sm:text-3xl">{searching ? `Поиск: «${filters.q}»` : periodTitle(filters)}</h1>
          <select aria-label="Сортировка" className={select} value={sort} onChange={(e) => setParams({ sort: e.target.value || null })}>
            <option value="">{searching ? "По совпадению" : "Популярные"}</option>
            {SORTS.slice(1).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
          <div className="catalog-filter-action">
            <Button size="sm" className="h-9" aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
              <AdjustmentsHorizontalIcon className="h-4 w-4" /> Фильтры{count ? ` (${count})` : ""}
            </Button>
          </div>
          {searching && <Button size="sm" className="h-9 max-sm:w-full" onClick={() => setFilters({ ...filters, q: "" })}>Сбросить поиск</Button>}
        </div>

        {!searching && <FilterPresets />}

        {query.error && <div className="mb-4 space-y-3">
          <ErrorBox error={query.error} />
          <Button size="sm" onClick={() => query.isFetchNextPageError ? void query.fetchNextPage() : void query.refetch()}>Повторить</Button>
        </div>}
        {query.isLoading ? (
          // Шапка и фильтры уже работают, вместо постеров — заглушки в той же сетке
          <div aria-busy><SkelPosters count={21} className="poster-grid" /></div>
        ) : query.isError && !query.data ? null : items.length === 0 && !query.hasNextPage ? (
          <EmptyState title={pages[0]?.archived ? "В сохранённом каталоге ничего не найдено" : "Ничего не найдено"}>
            {pages[0]?.archived ? "Источник каталога недоступен. Попробуй обновить страницу позже." : "Попробуй ослабить фильтры."}
          </EmptyState>
        ) : (
          <div ref={posters} className="poster-grid">
            {items.map((m, index) => <TitleCard key={m.id} media={m} entry={byId.get(m.id)} coverPriority={index < 2} />)}
          </div>
        )}
        {/* Бесконечная лента: следующая страница — при подходе к концу; кнопка — запасной вариант */}
        <div ref={more} />
        {query.hasNextPage && (
          <div className="mt-8 flex justify-center">
            <Button onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage}>
              {query.isFetchingNextPage ? "Загрузка…" : "Показать ещё"}
            </Button>
          </div>
        )}
      </div>

      <aside ref={rail} className="catalog-filters w-80 shrink-0">
        <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-xl bg-gray-800/60 p-5 ring-1 ring-gray-700">
          <FilterPanel filters={filters} onChange={setFilters} showPeriod />
        </div>
      </aside>
      <Modal open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Фильтры">
        <FilterPanel filters={filters} onChange={setFilters} showPeriod />
      </Modal>
    </div>
  );
}
