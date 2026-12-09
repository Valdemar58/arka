import { createList, myLists } from "@/server/together";
import { authed, json } from "@/server/route";
import { groupDirectory } from "@/server/groups";

export const GET = authed(async (req, user) =>
  json(new URL(req.url).searchParams.get("view") === "directory" ? groupDirectory(user.id) : myLists(user.id)));

export const POST = authed(async (req, user) => {
  const { name, invite } = (await req.json()) as { name: string; invite?: number[] };
  const id = createList(user, String(name ?? ""), (invite ?? []).map(Number));
  return json({ id });
});
