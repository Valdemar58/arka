import "server-only";
import { chapterKey, langGroup, type BookLite } from "@/lib/books";
import { getCachedSnapshots } from "../cache";
import { db } from "../db";
import { bookDetails } from "./anilist-books";
import { recentChapterRows } from "./library";

// «Выход глав» (TASKS 5.10) — календарь книг: какие главы вышли за последние недели у книг из моего списка
// (кроме прочитанных и брошенных), по оглавлениям провайдеров. Одна глава в нескольких переводах — одной строкой.

export type ReleaseItem = {
  bookId: number; date: number; key: string; numText: string; vol: number | null; edition: string;
  langs: { lang: string; team: string | null; provider: string; cref: string }[];
  /** Глава дальше прочитанного */
  unread: boolean;
};

const DAYS = 45;
const LIMIT = 400;

export async function bookReleases(userId: number, kind?: "manga" | "novel"): Promise<{ items: ReleaseItem[]; books: Record<number, BookLite & { status: string }> }> {
  const since = Math.floor(Date.now() / 1000) - DAYS * 86400;
  const entries = db.prepare<[number], { book_id: number; status: string; chapters: number }>(
    "SELECT book_id, status, chapters FROM read_entries WHERE user_id = ? AND deleted = 0 AND status NOT IN ('completed', 'dropped')").all(userId);
  const items: ReleaseItem[] = [];
  const books: Record<number, BookLite & { status: string }> = {};
  const recent = recentChapterRows(entries.map((e) => e.book_id), since);
  const active = entries.filter((e) => recent.has(e.book_id));
  const snapshots = getCachedSnapshots<BookLite>(active.map((e) => `book:lite:${e.book_id}`));
  const missing = active.filter((e) => !snapshots.has(`book:lite:${e.book_id}`));
  for (let offset = 0; offset < missing.length; offset += 4) {
    await Promise.all(missing.slice(offset, offset + 4).map(async ({ book_id }) => {
      const lite = await bookDetails(book_id).catch(() => null);
      if (lite) snapshots.set(`book:lite:${book_id}`, lite);
    }));
  }
  for (const e of active) {
    const lite = snapshots.get(`book:lite:${e.book_id}`);
    if (!lite || (kind && (lite.kind === "novel") !== (kind === "novel"))) continue;
    const byKey = new Map<string, ReleaseItem>();
    for (const r of recent.get(e.book_id) ?? []) {
      if (!r.date) continue;
      const key = `${r.edition}|${chapterKey(r.edition, r.vol, r.num, r.numText)}`;
      const it = byKey.get(key) ?? { bookId: e.book_id, date: r.date, key, numText: r.numText, vol: r.vol, edition: r.edition, langs: [], unread: (r.num ?? 0) > e.chapters };
      it.date = Math.max(it.date, r.date);
      if (!it.langs.some((l) => langGroup(l.lang) === langGroup(r.lang) && l.team === r.team)) it.langs.push({ lang: r.lang, team: r.team, provider: r.provider, cref: r.cref });
      byKey.set(key, it);
    }
    if (!byKey.size) continue;
    books[e.book_id] = { ...lite, status: e.status };
    items.push(...byKey.values());
  }
  items.sort((a, b) => b.date - a.date);
  const page = items.slice(0, LIMIT);
  const ids = new Set(page.map((item) => item.bookId));
  return { items: page, books: Object.fromEntries([...ids].map((id) => [id, books[id]])) };
}
