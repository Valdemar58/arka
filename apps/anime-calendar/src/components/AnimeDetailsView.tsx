"use client";
import { AnimeBooks } from "./books/AnimeBooks";
import { ArrowTopRightOnSquareIcon, FlagIcon } from "@heroicons/react/24/outline";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { animeFirstOptions, animeOptions, useAnimeImages, useArchiveOpenedAnime, useList, useMe, useSimilar, useTagLabel, useTitleCast } from "@/lib/client";
import { useInView } from "@/lib/useInView";
import {
  COUNTRY_LABELS, FORMAT_LABELS, GENRE_LABELS, label, LIST_LABELS, RELATION_LABELS, SEASON_LABELS, SOURCE_LABELS, STATUS_LABELS,
} from "@/lib/labels";
import type { GalleryImage, SimilarItem } from "@/lib/types";
import { displayTitle, finaleOf, secondaryTitle } from "@/lib/schedule";
import { imgSrc } from "@/lib/img";
import { formatAiring, fuzzyDate, pluralEpisodes, relative } from "@/lib/time";
import { useRememberTitle } from "./Breadcrumbs";
import { FranchiseChip } from "./FranchiseChip";
import { Gallery } from "./Gallery";
import { MatchBadge } from "./MatchBadge";
import { Discussion } from "./Discussion";
import { FriendOpinions } from "./FriendOpinions";
import { Impressions } from "./Impressions";
import { Lightbox } from "./Lightbox";
import { NextEpisode, useNow } from "./NextEpisode";
import { PlotHub } from "./PlotHub";
import { Description } from "./Plot";
import { Scores } from "./Scores";
import { TitleReleaseStatus } from "./TitleWatchStatus";
import { TitleActions } from "./TitleActions";
import { TitleSections } from "./TitleSections";
import { TitleCard } from "./TitleCard";
import { Videos } from "./Videos";
import { Badge, cx, ErrorBox, Segmented, Skel, SkelPosters, SkelText } from "./ui";
import { Img, UpscaleBadge } from "./Img";

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-gray-700/60 px-4 py-2.5 text-sm last:border-0">
      <span className="text-gray-400">{name}</span>
      <span className="min-w-0 text-right font-medium text-gray-200">{children || "—"}</span>
    </div>
  );
}

function TitleHero({ poster, heading, children }: { poster: ReactNode; heading: ReactNode; children: ReactNode }) {
  return (
    <div className="title-hero">
      {poster}
      <div className="title-heading min-w-0 space-y-3">{heading}</div>
      <div className="title-options min-w-0 space-y-3">{children}</div>
    </div>
  );
}

function TitlePageSkeleton() {
  return (
    <div className="page-canvas -mt-4 md:-mt-6" aria-busy>
      <div className="title-banner bg-gray-800/60" />
      <div className="title-frame page-showcase">
        <TitleHero poster={<Skel className="aspect-2/3 w-full rounded-xl" />} heading={<>
          <div className="flex gap-2"><Skel className="h-6 w-16 rounded-full" /><Skel className="h-6 w-16 rounded-full" /></div>
          <div className="title-name flex flex-col gap-[0.35em] py-[0.175em]">
            <Skel className="h-[0.9em] w-11/12 max-w-3xl" />
            <Skel className="title-small-extra h-[0.9em] w-4/5" />
            <Skel className="title-name-extra h-[0.9em] w-2/5" />
          </div>
          <div className="title-alt flex flex-col gap-[0.5em] py-[0.25em]">
            <Skel className="h-[1em] w-3/4 max-w-sm" />
            <Skel className="title-small-extra h-[1em] w-1/3" />
          </div>
        </>}>
          <Skel className="h-9 w-64 rounded-full" />
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <Skel className="h-5 w-20" /><Skel className="h-5 w-14" /><Skel className="h-5 w-16" /><Skel className="h-5 w-18" />
          </div>
          <div className="title-action-skeleton w-full max-w-80 space-y-2 pt-2">
            <Skel className="h-11 w-full rounded-lg" />
            <div className="flex gap-2"><Skel className="h-11 flex-1 rounded-lg" /><Skel className="size-11 rounded-lg" /></div>
            <Skel className="h-4 w-32" />
          </div>
        </TitleHero>
        <div className="title-layout mt-8">
          <div className="title-nav-slot"><div className="title-nav-skeleton">
            {Array.from({ length: 6 }, (_, i) => <Skel key={i} className="h-4 w-24 shrink-0" />)}
          </div></div>
          <div className="title-content min-w-0">
            <Skel className="mb-5 h-12 w-full rounded-xl" />
            <div className="title-description"><Skel className="mb-3 h-7 w-32" /><SkelText lines={5} /></div>
          </div>
          <aside className="title-facts min-w-0 space-y-5"><div className="flex flex-wrap gap-1.5">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-5 w-16 rounded-full" />)}</div><Skel className="h-56 w-full rounded-xl" /></aside>
        </div>
      </div>
    </div>
  );
}

function useTitleSection(id: number, mounted: boolean, immediate = false) {
  const [reached, setReached] = useState<number>();
  const visible = immediate || reached === id;
  const ref = useInView<HTMLElement>(() => setReached(id), mounted && !visible, "180px");
  return { ref, visible };
}

export function AnimeDetailsView({ id, openVoices, together, undo, comment }: {
  id: number; openVoices?: boolean; together?: number; undo?: number; comment?: number;
}) {
  const [painted, setPainted] = useState<number>();
  const full = useQuery({ ...animeOptions(id), enabled: painted === id });
  const first = useQuery({ ...animeFirstOptions(id), enabled: !full.data });
  const a = full.data ?? first.data;
  useEffect(() => {
    if (!a || painted === id) return;
    let next = 0;
    const frame = requestAnimationFrame(() => { next = requestAnimationFrame(() => setPainted(id)); });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(next); };
  }, [a, id, painted]);
  useArchiveOpenedAnime(a?.id);
  useRememberTitle(id);
  const { data: me } = useMe();
  const story = useTitleSection(id, Boolean(a));
  const mediaSection = useTitleSection(id, Boolean(a));
  const relatedSection = useTitleSection(id, Boolean(a));
  const discussion = useTitleSection(id, Boolean(a), Boolean(comment));
  const { data: gallery, error: galleryError } = useAnimeImages(id, mediaSection.visible);
  const { data: similar, error: similarError } = useSimilar(id, relatedSection.visible);
  const { data: cast, error: castError } = useTitleCast(id, undefined, story.visible);
  const tagLabel = useTagLabel();
  const { byId: myList } = useList();
  const now = useNow();
  // Галерея на странице и полноэкранный просмотр листают один и тот же индекс
  const [shot, setShot] = useState(0);
  const [simSort, setSimSort] = useState<"similarity" | "match">("similarity");
  // Индекс в полноэкранном просмотре: 0 — постер из шапки, дальше — галерея (shot + 1)
  const [viewer, setViewer] = useState<number | null>(null);

  if (!a && first.isPending) return <TitlePageSkeleton />;
  if (!a) return <ErrorBox error={first.error ?? "Не найдено"} />;

  const finale = finaleOf(a, a.schedule);
  const entry = myList.get(a.id);
  const watched = entry?.status === "completed" ? (a.episodes ?? entry.episodes) : entry?.episodes ?? 0;
  const alt = secondaryTitle(a.title);
  const season = a.season ? `${SEASON_LABELS[a.season]} ${a.seasonYear}` : a.seasonYear;
  const images = gallery?.images ?? [];
  // Фон: пока галерея грузится — баннер AniList, потом лучшая широкая картинка
  const backdrop = gallery?.backdrop ?? a.bannerImage;
  const cover = a.coverXL ?? a.coverImage.large;
  const viewerImages: GalleryImage[] = cover ? [{ url: cover, thumb: a.coverImage.large ?? cover, kind: "poster", source: "AniList" }, ...images] : images;
  const offset = cover ? 1 : 0;
  // День недели выхода серий — по ближайшей серии, у вышедших — по последней
  const airDay = a.nextAiringEpisode?.airingAt ?? a.schedule.at(-1)?.airingAt;
  // Продолжение того, что я уже смотрел: предыстория или основная история есть в моём списке (не в планах)
  const continues = a.relations
    .filter((r) => r.relationType === "PREQUEL" || r.relationType === "PARENT")
    .map((r) => ({ media: r.media, entry: myList.get(r.media.id) }))
    .filter((r) => r.entry && r.entry.status !== "planned");

  return (
    <div className="page-canvas -mt-4 md:-mt-6">
      {/* Фон: баннер AniList, фон TMDB или кадр; если ничего нет — размытый постер */}
      <div className="title-banner relative overflow-hidden" style={{ backgroundColor: a.coverImage.color ?? "#1f2937" }}>
        {(backdrop || a.coverImage.large) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imgSrc(backdrop ?? a.coverImage.large!, "full")} alt=""
            className={cx("h-full w-full object-cover object-[50%_25%]", !backdrop && "scale-110 opacity-60 blur-2xl")} />
        )}
        <div className="absolute inset-0 bg-linear-to-t from-gray-900 via-gray-900/50 to-gray-900/0" />
        <div className="absolute inset-0 bg-linear-to-r from-gray-900/70 to-transparent" />
      </div>

      <div className="title-frame page-showcase">
        <TitleHero poster={
          <button onClick={() => viewerImages.length && setViewer(0)} className="group relative w-full" title="Открыть на весь экран">
            <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl shadow-2xl ring-1 ring-gray-700 transition group-hover:ring-indigo-400"
              style={{ backgroundColor: a.coverImage.color ?? undefined }}>
              {cover && <Img src={cover} size="full" lazy={false} priority className="absolute inset-0 h-full w-full object-cover" />}
              <UpscaleBadge src={cover} className="absolute left-2 top-2" />
            </div>
            {viewerImages.length > 1 && (
              <span className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2 py-0.5 text-xs text-white opacity-0 transition group-hover:opacity-100">
                {viewerImages.length} фото
              </span>
            )}
          </button>
        } heading={<>
            <div className="flex flex-wrap gap-2">
              <Badge tone="neutral">{label(FORMAT_LABELS, a.format)}</Badge>
              <Badge tone={a.status === "RELEASING" ? "positive" : "neutral"}>{label(STATUS_LABELS, a.status)}</Badge>
              {a.isAdult && <Badge tone="negative">18+</Badge>}
              {continues.map(({ media, entry }) => (
                <Link key={media.id} href={`/anime/${media.id}`} title={`${displayTitle(media.title)} — ${LIST_LABELS[entry!.status]}`}
                  className="inline-flex min-w-0 max-w-full">
                  <Badge tone="accent" className="min-w-0 max-w-80 transition hover:brightness-125">
                    <span className="min-w-0 truncate">Продолжение «{displayTitle(media.title)}»</span>
                  </Badge>
                </Link>
              ))}
            </div>
            <h1 className="title-name font-bold leading-tight">{displayTitle(a.title)}</h1>
            {alt && <p className="title-alt text-gray-400">{alt}{a.title.native ? ` · ${a.title.native}` : ""}</p>}
        </>}>
            {painted === id ? <FranchiseChip id={a.id} /> : <Skel className="h-9 w-64 rounded-full"/>}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-300">
              {season && <span>{season}</span>}
              {a.episodes && <span>{pluralEpisodes(a.episodes)}</span>}
              {a.duration && <span>по {a.duration} мин</span>}
              <Scores media={a} size="md" />
              {a.studios.length > 0 && <span className="min-w-0 max-w-full truncate" title={a.studios.join(", ")}>{a.studios.join(", ")}</span>}
            </div>
            <MatchBadge id={a.id} />
            <TitleActions media={a} watched={watched} now={now} together={together} undo={undo} openVoices={openVoices} />
        </TitleHero>

        {/* Следующая серия (если она не финал — финал показан ниже отдельно) */}
        {a.nextAiringEpisode && (
          <div className="mt-8">
            <NextEpisode media={a} />
          </div>
        )}

        {/* Финал */}
        {finale?.airingAt && finale.episode !== a.nextAiringEpisode?.episode && (
          <div className={cx(
            "mt-8 flex flex-wrap items-center gap-4 rounded-xl p-5 ring-1",
            finale.airingAt * 1000 > now ? "bg-linear-to-r from-indigo-600/25 to-purple-600/25 ring-purple-500/50" : "bg-gray-800/60 ring-gray-700")}>
            <FlagIcon className="h-8 w-8 text-purple-300" />
            <div>
              <p className="text-xl font-semibold" title={formatAiring(finale.airingAt).tzName}>
                <span className="font-normal text-gray-300">{finale.airingAt * 1000 > now ? "Финальная серия" : "Финальная серия вышла"}</span>{" "}
                {finale.episode}{a.episodes ? ` из ${a.episodes}` : ""} · {formatAiring(finale.airingAt).date} {formatAiring(finale.airingAt).time}{" "}
                <span className="text-sm font-normal text-gray-400">{formatAiring(finale.airingAt).tz}</span>
              </p>
              {finale.tentative && <p className="text-sm text-gray-400">Предварительно: число серий ещё не объявлено</p>}
            </div>
            <span className="ml-auto text-2xl font-bold text-purple-200">{relative(finale.airingAt, now)}</span>
          </div>
        )}

        <div className="title-layout mt-8">
          <div className="title-nav-slot"><TitleSections sections={[
            { id: "title-overview", label: "Описание" },
            { id: "title-story", label: "Мир и персонажи" },
            { id: "title-media", label: "Кадры и видео" },
            { id: "title-franchise", label: "Франшиза" },
            ...(!similar || similar.length ? [{ id: "title-similar", label: "Похожее" }] : []),
            { id: "title-discussion", label: "Обсуждение" },
          ]} /></div>
          <div className="title-content min-w-0 space-y-10">
            <section id="title-overview" tabIndex={-1} className="title-section"><TitleReleaseStatus media={a} watched={watched} now={now} /><Description media={a} /></section>

            <section ref={story.ref} id="title-story" tabIndex={-1} className="title-section">{!story.visible
              ? <div aria-busy="true"><h2 className="mb-3 text-xl font-bold">Мир и персонажи</h2><Skel className="h-32 w-full"/></div>
              : castError || (cast && !cast.built && !cast.members.length)
              ? <div><h2 className="text-xl font-bold">Мир и персонажи</h2><p className="mt-3 text-sm text-gray-400">{castError ? "Не удалось загрузить информацию о персонажах." : "Информация о персонажах пока не добавлена."}</p><Link href={`/anime/${a.id}/characters`} className="mt-3 inline-block text-sm text-accent-300 hover:text-accent-200">Открыть персонажей</Link></div>
              : <PlotHub media={a} />}</section>

            <section ref={mediaSection.ref} id="title-media" tabIndex={-1} className="title-section space-y-6">

            {/* Галерея грузится отдельно — место под неё заранее, чтобы серии ниже не прыгали */}
            {galleryError ? <ErrorBox error={galleryError}/> : !gallery && (
              <section aria-busy>
                <h2 className="mb-3 text-xl font-bold">Кадры и арт</h2>
                <Skel className="aspect-video max-h-[70vh] w-full rounded-xl" />
              </section>
            )}
            {images.length > 0 && (
              <section>
                <h2 className="mb-3 text-xl font-bold">Кадры и арт <span className="text-base font-normal text-gray-500">{images.length}</span></h2>
                <Gallery images={images} index={shot} onIndex={setShot} onOpen={() => setViewer(shot + offset)} />
              </section>
            )}

            {gallery && <Videos videos={gallery.videos} />}

            {gallery && images.length === 0 && !gallery.videos.length && <div><h2 className="text-xl font-bold">Кадры и видео</h2><p className="mt-3 text-sm text-gray-400">Кадры и видео пока не добавлены.</p></div>}
            </section>

            <section id="title-franchise" tabIndex={-1} className="title-section space-y-6">

            {!a.relations.length && <div><h2 className="text-xl font-bold">Франшиза</h2><Link href={`/franchise/${a.id}`} className="mt-3 inline-block text-sm text-accent-300 hover:text-accent-200">Открыть франшизу и источники</Link></div>}

            <AnimeBooks id={a.id} />

            {a.relations.length > 0 && (
              <section>
                <div className="mb-3 flex flex-wrap items-baseline gap-3">
                  <h2 className="mr-auto text-xl font-bold">Связанное</h2>
                  <Link href={`/franchise/${a.id}`} className="text-sm text-accent-300 hover:text-accent-200">Вся франшиза</Link>
                </div>
                <div className="poster-grid">
                  {a.relations.map((r) => (
                    <TitleCard key={r.media.id} media={r.media}
                      footer={<p className="text-center text-xs text-gray-400">{label(RELATION_LABELS, r.relationType)}</p>} />
                  ))}
                </div>
              </section>
            )}

            </section>

            {(!similar || similar.length > 0) && (
              <section ref={relatedSection.ref} id="title-similar" tabIndex={-1} className="title-section">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <h2 className="mr-auto text-xl font-bold">Похожее</h2>
                  {similar && <Segmented value={simSort} onChange={setSimSort}
                    options={[["similarity", "Самое похожее"], ["match", "Понравится больше"]]} />}
                </div>
                {similarError ? <ErrorBox error={similarError}/> : !similar ? <div aria-busy="true"><SkelPosters count={6} className="poster-grid" /></div> : <>
                <p className="-mt-1 mb-3 text-xs text-gray-500">
                  {simSort === "similarity"
                    ? "Плашка — насколько похоже: теги и жанры AniList, рекомендации зрителей. Франшизы — одним первым сезоном."
                    : "Плашка — прогноз, насколько понравится вам: по вашим оценкам и «рекомендую»."}
                </p>
                <div className="poster-grid">
                  {sortSimilar(similar, simSort).map((s) => (
                    <TitleCard key={s.media.id} media={s.media} entry={myList.get(s.media.id)}
                      hoverExtra={{ similarity: { value: s.similarity, to: displayTitle(a.title) } }}
                      corner={simSort === "similarity" ? { kind: "similarity", value: s.similarity } : s.match != null ? { kind: "match", value: s.match } : null} />
                  ))}
                </div>
                </>}
              </section>
            )}

            <section ref={discussion.ref} id="title-discussion" tabIndex={-1} className="title-section max-w-4xl">
              {discussion.visible ? <Discussion anilistId={a.id} highlight={comment} /> : <div aria-busy="true"><h2 className="mb-3 text-xl font-bold">Обсуждение</h2><Skel className="h-28 w-full"/></div>}
            </section>
          </div>

          <aside className="title-facts min-w-0 space-y-5">
            <FriendOpinions id={a.id} />
            {a.genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {a.genres.map((g) => <Badge key={g} tone="accent">{GENRE_LABELS[g] ?? g}</Badge>)}
              </div>
            )}
            {a.tags.filter((t) => !t.spoiler && t.rank >= 60).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {a.tags.filter((t) => !t.spoiler && t.rank >= 60).slice(0, 12).map((t) => <span key={t.name} title={t.name}><Badge>{tagLabel(t.name)}</Badge></span>)}
              </div>
            )}
            <div className="overflow-hidden rounded-xl bg-gray-800/60 ring-1 ring-gray-700">
              <Fact name="Статус">{label(STATUS_LABELS, a.status)}</Fact>
              <Fact name="Начало">{fuzzyDate(a.startDate)}</Fact>
              <Fact name="Окончание">{fuzzyDate(a.endDate)}</Fact>
              {airDay && (
                <Fact name={`День выхода (${formatAiring(airDay).tz})`}>
                  <span className="capitalize">{formatAiring(airDay).weekday}</span>, {formatAiring(airDay).time}
                </Fact>
              )}
              {!airDay && <Fact name="День выхода">Не объявлен</Fact>}
              <Fact name="Страна">{label(COUNTRY_LABELS, a.countryOfOrigin)}</Fact>
              <Fact name="Первоисточник">{label(SOURCE_LABELS, a.source)}</Fact>
              <Fact name="Студия">{a.studios.join(", ")}</Fact>
              <Fact name="Популярность">{a.popularity.toLocaleString("ru-RU")}</Fact>
            </div>
            <Impressions media={a} />
            <div className="flex flex-col gap-2 text-sm">
              <a className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200" href={`https://anilist.co/anime/${a.id}`} target="_blank" rel="noreferrer">
                AniList <ArrowTopRightOnSquareIcon className="h-4 w-4" />
              </a>
              {a.idMal && (
                <a className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200" href={`${me?.shikimori.url ?? "https://shikimori.io"}/animes/${a.idMal}`} target="_blank" rel="noreferrer">
                  Shikimori <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                </a>
              )}
              {a.trailer?.site === "youtube" && (
                <a className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200" href={`https://www.youtube.com/watch?v=${a.trailer.id}`} target="_blank" rel="noreferrer">
                  Трейлер <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                </a>
              )}
            </div>
          </aside>
        </div>
      </div>
      {viewer !== null && viewerImages.length > 0 && (
        <Lightbox images={viewerImages} index={Math.min(viewer, viewerImages.length - 1)}
          onIndex={(n) => { setViewer(n); if (n >= offset) setShot(n - offset); }} onClose={() => setViewer(null)} />
      )}
    </div>
  );
}

/** «Похожее»: по похожести или по прогнозу; просмотренное — в конце (для сравнения). */
function sortSimilar(items: SimilarItem[], by: "similarity" | "match"): SimilarItem[] {
  const key = (i: SimilarItem) => (by === "similarity" ? i.similarity : (i.match ?? -1));
  return [...items].sort((a, b) => Number(a.watched) - Number(b.watched) || key(b) - key(a));
}
