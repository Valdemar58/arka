import { roomHosts, roomHostSnapshot } from "@/server/desktop";
import { roomHostSessionBlocks } from "@/server/groups";
import { authed, intParam, json } from "@/server/route";
export const GET = authed(async (req, user) => {
  const params = new URL(req.url).searchParams;
  const room = intParam(params.get("room"),"room");
  const scope = params.get("scope");
  if (scope !== "summary" && scope !== "detail") return json(roomHosts(room,user.id));
  const session = params.get("session");
  const blocks = session ? roomHostSessionBlocks(user.id,room,intParam(session,"session")) : [];
  return json(roomHostSnapshot(room,user.id,blocks,scope === "detail"));
});
