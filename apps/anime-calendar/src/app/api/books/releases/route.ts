import { bookReleases } from "@/server/books/releases";
import { authed, json } from "@/server/route";

/** Выход глав книг из моего списка за последние недели. */
export const GET = authed(async (req, user) => {
  const kind = new URL(req.url).searchParams.get("kind");
  return json(await bookReleases(user.id, kind === "manga" || kind === "novel" ? kind : undefined));
});
