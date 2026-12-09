import { after } from "next/server";
import type { AnimeDetails } from "@/lib/types";
import { archiveOpened } from "@/server/archive";
import { getDetails } from "@/server/anilist";
import { getCached } from "@/server/cache";
import { externalIds } from "@/server/idmap";
import { withCachedShikimori, withShikimori } from "@/server/lists";
import { ApiError, authed, intParam, json } from "@/server/route";
import { plotHubShape } from "@/server/plot-graph";
import { ruDescription } from "@/server/shikimori";

// Картинки галереи отдаёт /api/anime/[id]/images — страница не ждёт Shikimori/TMDB
export const GET = authed<{ id: string }>(async (req, _user, { id }) => {
  const raw = await getDetails(intParam(id, "id"));
  const details = structuredClone(raw);
  if (new URL(req.url).searchParams.get("stage") === "first") {
    withCachedShikimori([details, ...details.relations.map(r => r.media)]);
    return json({
      ...details,
      description: (details.idMal ? getCached<string | null>(`shiki-desc:${details.idMal}`, true) : null) ?? details.description,
      externalIds: { tmdbTv: null, tmdbMovie: null, tvdb: null, tmdbSeason: null },
      plotHub: plotHubShape(details.id),
    } satisfies AnimeDetails);
  }
  await withShikimori([details, ...details.relations.map((r) => r.media)]);
  const [ids, description] = await Promise.all([
    externalIds(details.id),
    details.idMal ? ruDescription(details.idMal).catch(() => null) : Promise.resolve(null),
  ]);
  const result: AnimeDetails = {
    ...details,
    description: description ?? details.description,
    externalIds: ids,
    plotHub: plotHubShape(details.id),
  };
  return json(result);
});

// Archiving is tied to a visible title or player, not to the cacheable metadata read.
export const POST = authed<{ id: string }>(async (req, _user, { id }) => {
  const origin = req.headers.get("origin");
  if (!origin || new URL(origin).host !== req.headers.get("host"))
    throw new ApiError(403, "Откройте приложение для выполнения действия");
  const anilistId = intParam(id, "id");
  after(async () => {
    try { archiveOpened(await getDetails(anilistId)); } catch (e) { console.warn(`[archive] ${String(e)}`); }
  });
  return json({ ok: true }, 202);
});
