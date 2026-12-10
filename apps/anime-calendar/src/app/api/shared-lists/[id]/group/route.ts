import { addQueueTitles, archivedPollResult, groupAction, groupPlan, meetingArchive, pollArchive, type GroupAction } from "@/server/groups";
import { ApiError, authed, intParam, json } from "@/server/route";
import type { MeetingFilter } from "@/lib/groups";

// Группа просмотра: план (пресет, пульт, очередь, сеансы, голосование) и действия с ним
export const GET = authed<{ id: string }>(async (req, user, { id }) => {
  const params = new URL(req.url).searchParams;
  const room = intParam(id,"id");
  const scope = params.get("scope");
  if (scope === "poll-result") return json(archivedPollResult(user.id,room,intParam(params.get("poll"),"poll")));
  if (scope === "meetings" || scope === "polls") {
    const offset = Number(params.get("offset")??0);
    if (!Number.isSafeInteger(offset)||offset<0) throw new ApiError(400,"Некорректная страница архива");
    if (scope === "polls") return json(pollArchive(user.id,room,offset));
    const status = (params.get("status")??"all") as MeetingFilter;
    if (!["all","done","missed","cancelled","interrupted"].includes(status)) throw new ApiError(400,"Некорректный статус сеанса");
    return json(meetingArchive(user.id,room,status,offset));
  }
  return json(groupPlan(user.id,room,scope==="overview"));
});

export const POST = authed<{ id: string }>(async (req, user, { id }) => {
  const body = await req.json().catch(() => null);
  const room = intParam(id, "id");
  const overview = new URL(req.url).searchParams.get("scope") === "overview";
  if (body?.action === "queue-add-selected") return json(await addQueueTitles(user.id, room, body.options, overview));
  return json(groupAction(user, room, (body ?? {}) as GroupAction, overview));
});
