import { parseAiCref } from "@/lib/book-translate";
import type { Edition } from "@/lib/books";
import { aiChapter } from "@/server/books/ai-chapters";
import { chapterContent } from "@/server/books/library";
import { pageUrl } from "@/server/books/pages-cache";
import { ApiError, authed, json } from "@/server/route";

/** Глава для ридера: ?provider=&cref= → текст (абзацы, иллюстрации) или страницы; картинки — через календарь. */
export const GET = authed<{ id: string }>(async (req, _user, { id }) => {
  const u = new URL(req.url);
  const provider = u.searchParams.get("provider") ?? "";
  const cref = u.searchParams.get("cref") ?? "";
  if (!provider || !cref) throw new ApiError(400, "Нужны provider и cref");
  const speculative = u.searchParams.get("prefetch") === "1";
  const chapter = speculative
    ? chapterContent(Number(id), provider, cref, false, true)
    : chapterContent(Number(id), provider, cref, u.searchParams.get("refresh") === "1");
  const c = await chapter.catch((e: unknown) => {
    throw new ApiError(e instanceof Error && /нет у книги/.test(e.message) ? 404 : 502, e instanceof Error ? e.message : String(e));
  });
  if (!c) return new Response(null, { status: 204 });
  let result = c;
  if (c.kind === "pages") result = { ...c, pages: c.pages.map((p) => ({ ...p, url: pageUrl(provider, p.url) })) };
  // Иллюстрации перевода ИИ — от провайдера оригинала (его Referer)
  if (c.kind === "text") {
    const ai = provider === "ai" ? parseAiCref(cref) : null;
    const imgFrom = ai ? aiChapter(Number(id), ai.edition as Edition, ai.key)?.value.source.provider ?? provider : provider;
    result = { ...c, blocks: c.blocks.map((b) => (b.t === "img" ? { ...b, url: pageUrl(imgFrom, b.url) } : b)) };
  }
  if (speculative && (result.kind === "external" || Buffer.byteLength(JSON.stringify(result)) > 128 * 1024)) return new Response(null, { status: 204 });
  return json(result);
});
