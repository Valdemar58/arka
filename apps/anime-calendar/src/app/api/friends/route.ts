import { friendAction, people, peopleLogins, searchPeople } from "@/server/social";
import { ApiError, authed, json } from "@/server/route";

const ACTIONS = ["request", "accept", "decline", "cancel", "remove"] as const;

export const GET = authed(async (req, user) => {
  const query = new URL(req.url).searchParams;
  if (query.has("logins")) return json(peopleLogins());
  if (!query.has("page")) return json(await people(user.id));
  const page = Number(query.get("page"));
  if (!Number.isSafeInteger(page) || page < 1) throw new ApiError(400, "Неверная страница поиска");
  return json(await searchPeople(user.id, Boolean(user.is_admin), (query.get("q") || "").slice(0, 100), page));
});

export const POST = authed(async (req, user) => {
  const { userId, action } = (await req.json()) as { userId: number; action: (typeof ACTIONS)[number] };
  if (!ACTIONS.includes(action)) throw new ApiError(400, "Неизвестное действие");
  friendAction(user, Number(userId), action);
  return json(await people(user.id));
});
