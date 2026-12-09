import { after } from "next/server";
import { LIST_STATUSES, type ListStatus } from "@/lib/types";
import { listCounts, listPage, listWithMedia, refreshListMedia } from "@/server/lists";
import { ApiError, authed, json } from "@/server/route";

export const GET = authed(async (req, user) => {
  const params = new URL(req.url).searchParams;
  if (params.get("scope") === "counts") return json(listCounts(user.id));
  const tab = params.get("tab") as ListStatus | "waiting" | null;
  const offset = Number(params.get("offset") ?? 0);
  if (tab && ((tab !== "waiting" && !LIST_STATUSES.includes(tab)) || !Number.isSafeInteger(offset) || offset < 0))
    throw new ApiError(400, "Некорректный фильтр списка");
  if (tab) {
    const page = listPage(user.id, tab, (params.get("q") ?? "").trim().slice(0, 120), offset);
    after(() => refreshListMedia(page.items.map(entry => entry.anilistId)).catch(e => console.warn(`[lists] ${e}`)));
    return json(page);
  }
  // Устаревшие снимки (серии, дата финала) обновляются после ответа, чтобы не тормозить страницу
  after(() => refreshListMedia().catch((e) => console.warn(`[lists] ${e}`)));
  return json(listWithMedia(user.id));
});
