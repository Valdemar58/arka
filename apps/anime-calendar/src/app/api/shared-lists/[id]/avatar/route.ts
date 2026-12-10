import sharp from "sharp";
import { db } from "@/server/db";
import { ApiError, authed, intParam, json } from "@/server/route";
import { requireMember } from "@/server/together";

const limit = 2 * 1024 * 1024;
type Params = { id: string };

export const GET = authed<Params>(async (_req, user, { id }) => {
  const list = intParam(id, "id");
  requireMember(list, user.id);
  const avatar = db.prepare<[number], { image: Buffer }>("SELECT image FROM shared_list_avatars WHERE list_id = ?").get(list);
  if (!avatar) throw new ApiError(404, "У комнаты нет аватарки");
  return new Response(new Uint8Array(avatar.image), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
});

export const POST = authed<Params>(async (req, user, { id }) => {
  const list = intParam(id, "id");
  if (requireMember(list, user.id) !== "owner") throw new ApiError(403, "Аватарку меняет организатор");
  if (req.headers.get("content-type") !== "image/jpeg" || Number(req.headers.get("content-length")) > limit)
    throw new ApiError(400, "Загрузите JPEG до 2 МБ");
  const reader = req.body?.getReader();
  if (!reader) throw new ApiError(400, "Пустая картинка");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new ApiError(400, "Картинка больше 2 МБ"); }
    chunks.push(value);
  }
  let image: Buffer;
  try { image = await sharp(Buffer.concat(chunks), { limitInputPixels: 4096 * 4096 }).resize(512, 512).jpeg({ quality: 90 }).toBuffer(); }
  catch { throw new ApiError(400, "Не удалось открыть картинку"); }
  db.prepare("INSERT INTO shared_list_avatars (list_id,image,revision) VALUES (?, ?, ?) ON CONFLICT (list_id) DO UPDATE SET image=excluded.image, revision=excluded.revision").run(list, image, Date.now());
  return json({ ok: true });
});

export const DELETE = authed<Params>(async (_req, user, { id }) => {
  const list = intParam(id, "id");
  if (requireMember(list, user.id) !== "owner") throw new ApiError(403, "Аватарку меняет организатор");
  db.prepare("DELETE FROM shared_list_avatars WHERE list_id = ?").run(list);
  return json({ ok: true });
});
