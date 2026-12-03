import { deviceByToken, requireDesktopProtocol } from "@/server/desktop";
import { desktopRetention, finishCommand, pendingCommands, queuedDownloadCommands, reportDownloads, type RetentionJob } from "@/server/desktop-commands";
import { ApiError, json } from "@/server/route";
export async function POST(req: Request) {
  try {
    requireDesktopProtocol(req);
    const d = deviceByToken((req.headers.get("authorization") || "").replace(/^Bearer /, ""));
    const text = await req.text();
    if (text.length > 2600000) throw new ApiError(413, "Слишком большой запрос");
    const b = JSON.parse(text);
    if (b.receipt) finishCommand(d.id, String(b.receipt.id), b.receipt.result, b.receipt.error);
    if (b.jobs) reportDownloads(d.id, b.jobs, b.storage || b.capabilities ? {storage:b.storage,library:b.library,capabilities:b.capabilities} : undefined);
    const commands=pendingCommands(d.id);
    const cleanup=process.env.DESKTOP_WATCHED_CLEANUP==="1"&&!commands.length&&d.user_id&&Array.isArray(b.jobs)&&Array.isArray(b.capabilities)&&b.capabilities.includes("storage-management-v2")
      ? desktopRetention<RetentionJob>(d.user_id,b.jobs).flatMap(job=>job.files?.flatMap(file=>file.deleteAt&&file.deleteAt<=Date.now()/1000&&!file.inUse?[
        {job:job.id,index:file.index,library:file.libraryId}
      ]:[])??[]).slice(0,1):[];
    return json({ commands, queuedDownloads: queuedDownloadCommands(d.id),cleanup });
  } catch (e) { return json({ error: e instanceof Error ? e.message : "Ошибка очереди" }, e instanceof ApiError ? e.status : 400); }
}
