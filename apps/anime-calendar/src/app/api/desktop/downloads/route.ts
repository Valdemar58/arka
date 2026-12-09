import { authed, ApiError, intParam, json } from "@/server/route";
import { deviceDownloads, enqueue, ownedDevice } from "@/server/desktop-commands";
import { desktopReleases, desktopTorrent } from "@/server/desktop-releases";
import { setOwnedGrant } from "@/server/desktop";
import { getMedia } from "@/server/lists";
import { mappingForAnilist } from "@/server/idmap";
import { episodeAvailability } from "@/lib/session-plan";
import { validTorrentSelection, torrentGroups, missingTorrentFolders, type TorrentVideo } from "@/lib/torrent-series";
export const GET = authed(async (req, user) => {
  const params = new URL(req.url).searchParams;
  const title = params.get("title");
  return json(deviceDownloads(user.id, params.get("device") || "", title === null ? undefined : intParam(title, "title"), params.get("view") === "library"));
});
export const POST = authed(async (req, user) => {
  if (!req.headers.get("origin") || new URL(req.headers.get("origin")!).host !== req.headers.get("host")) throw new ApiError(403, "Откройте приложение для выполнения действия");
  const text = await req.text();
  if (text.length > 50000) throw new ApiError(413, "Слишком большой запрос");
  const b = JSON.parse(text), device = String(b.device);
  ownedDevice(user.id, device);
  if(["storage-add","storage-scan","storage-disconnect","storage-recover","storage-default","move-titles","storage-rename","storage-remove","move-release","protect-release"].includes(b.action)) {
    const snapshot=deviceDownloads(user.id,device);
    if(!snapshot.capabilities?.includes("storage-volumes-v1"))throw new ApiError(409,"Обновите desktop для управления дисками");
    const updated=["storage-rename","storage-remove","move-release","protect-release"].includes(b.action)||b.name!==undefined;
    if(updated&&!snapshot.capabilities.includes("storage-management-v2"))throw new ApiError(409,"Обновите desktop для этого действия");
    const name=typeof b.name==="string"?b.name.trim():undefined;
    if(b.name!==undefined&&(!name||name.length>40||/[\u0000-\u001f\u007f]/u.test(name)))throw new ApiError(400,"Введите название до 40 символов");
    if(b.action==="storage-add") {
      if(snapshot.capabilities.includes("storage-discovery-v1")&&(typeof b.volume!=="string"||!snapshot.storage?.available?.some((v:{id:string})=>v.id===b.volume)))throw new ApiError(400,"Выберите обнаруженный том");
      return json(enqueue(user.id,device,b.action,{volume:b.volume,name}));
    }
    if(["storage-scan","storage-recover"].includes(b.action))return json(enqueue(user.id,device,b.action,{}));
    if(b.action==="protect-release"){
      if(typeof b.enabled!=="boolean"||!snapshot.jobs.some((j:{id:string})=>j.id===b.job))throw new ApiError(400,"Выберите раздачу");
      return json(enqueue(user.id,device,b.action,{job:b.job,enabled:b.enabled}));
    }
    if(typeof b.target!=="string"||!snapshot.storage?.volumes?.some((v:{targetId?:string})=>v.targetId===b.target))throw new ApiError(400,"Выберите подключённый диск");
    if(b.action==="storage-rename"){
      if(!name)throw new ApiError(400,"Введите название");
      return json(enqueue(user.id,device,b.action,{target:b.target,name}));
    }
    if(b.action==="storage-remove"){
      if(!Array.isArray(b.jobs)||b.jobs.length>100||b.jobs.some((id:unknown)=>typeof id!=="string"||!snapshot.jobs.some((j:{id:string;storageId?:string})=>j.id===id&&j.storageId===b.target)))throw new ApiError(400,"Проверьте список раздач на диске");
      return json(enqueue(user.id,device,b.action,{target:b.target,jobs:b.jobs}));
    }
    if(b.action==="move-release"){
      const job=snapshot.jobs.find((j:{id:string;title:number;storageId?:string})=>j.id===b.job);
      if(!job||!job.storageId||job.storageId===b.target)throw new ApiError(400,"Выберите раздачу и другой диск");
      return json(enqueue(user.id,device,b.action,{job:job.id,title:job.title,target:b.target}));
    }
    if(b.action==="storage-default")return json(enqueue(user.id,device,b.action,{target:b.target}));
    if(b.action==="storage-disconnect")return json(enqueue(user.id,device,b.action,{target:b.target}));
    if(!Array.isArray(b.titles)||!b.titles.length||b.titles.length>100||b.titles.some((id:number)=>!Number.isSafeInteger(id)||id<1)||new Set(b.titles).size!==b.titles.length)throw new ApiError(400,"Выберите сезоны для переноса");
    const titles=b.titles.map((id:number)=>({title:id,episodes:getMedia(id)?.episodes??0}));
    if(titles.some((t:{episodes:number})=>!t.episodes))throw new ApiError(409,"Количество серий сезона пока неизвестно");
    return json(enqueue(user.id,device,b.action,{target:b.target,titles}));
  }
  if(b.target!==undefined) {
    const snapshot=deviceDownloads(user.id,device);
    if(typeof b.target!=="string"||!snapshot.storage?.volumes?.some((v:{targetId?:string})=>v.targetId===b.target))throw new ApiError(400,"Выберите подключённый диск");
  }
  if(["remove-episode","prepare-episode"].includes(b.action)) {
    const snapshot=deviceDownloads(user.id,device);
    if(!snapshot.capabilities?.includes(b.action==="prepare-episode"?"episode-prepare-v1":"episode-delete-v1"))throw new ApiError(409,"Обновите desktop для управления отдельными сериями");
    if(b.library!==undefined) {
      if(typeof b.library!=="string" || !/^[a-f0-9-]{16,36}$/.test(b.library))throw new ApiError(400,"Некорректная серия");
      return json(enqueue(user.id,device,b.action,{library:b.library}));
    }
    if(typeof b.job!=="string" || !/^[a-f0-9-]{36}$/.test(b.job) || !Number.isSafeInteger(b.index) || b.index<0 || b.index>=5000)throw new ApiError(400,"Некорректная серия");
    return json(enqueue(user.id,device,b.action,{job:b.job,index:b.index}));
  }
  if (b.action === "grant") {
    if (typeof b.enabled !== "boolean") throw new ApiError(400, "Некорректное разрешение");
    setOwnedGrant(user.id, device, b.room, b.title, b.enabled);
    return json({ ok: true });
  }
  if (b.action === "search") {
    const media = Number.isSafeInteger(b.title) ? getMedia(b.title) : null;
    const aliases = b.automatic && media
      ? [media.title.romaji, media.title.english, media.title.ru].filter((n): n is string => Boolean(n))
      : Array.isArray(b.queries) ? b.queries.filter((q: unknown): q is string => typeof q === "string").slice(0, 3) : [];
    const seasonAware = media && (b.automatic || b.seasonAware === true);
    const mapping = seasonAware ? await mappingForAnilist(b.title) : null;
    const target = seasonAware ? { season: typeof mapping?.season === "number" ? mapping.season : null, episodes: media.episodes, format: media.format } : undefined;
    return json(await desktopReleases(device, String(b.query || ""), aliases, media ? media.format === "MOVIE" : true, target));
  }
  if (["configure-release", "quote-release", "remove-release", "prefetch-release"].includes(b.action)) {
    const snapshot = deviceDownloads(user.id, device);
    if (!snapshot.capabilities?.includes("release-management-v1")) throw new ApiError(409, "Обновите desktop для управления раздачами");
    const job = snapshot.jobs.find((j: {id:string}) => j.id === b.job) as {id:string; title:number; files:TorrentVideo[]} | undefined;
    if (!job) throw new ApiError(404, "Раздача не найдена");
    if (b.action === "remove-release" || b.action === "quote-release") return json(enqueue(user.id, device, b.action, {job:job.id}));
    if (b.action === "prefetch-release") {
      if (!Number.isSafeInteger(b.episode) || b.episode < 1 || b.episode >= 10000) throw new ApiError(400, "Некорректная серия");
      const media = getMedia(job.title);
      if (!media || !episodeAvailability(media, b.episode + 1, Date.now()/1000).selectable) return json({ skipped:true });
      return json(enqueue(user.id, device, b.action, {job:job.id, episode:b.episode}));
    }
    type Entry = {index:number;episode:number};
    if (!Array.isArray(b.mapping) || b.mapping.length > 500 || !Array.isArray(b.selections) || b.selections.length > 500 || typeof b.prefetch !== "boolean" ||
      b.mapping.some((s:Entry | null) => !s || !Number.isSafeInteger(s.index) || !Number.isSafeInteger(s.episode) || s.episode < 1 || s.episode > 10000) ||
      new Set(b.mapping.map((s:Entry) => s.episode)).size !== b.mapping.length || new Set(b.mapping.map((s:Entry) => s.index)).size !== b.mapping.length ||
      missingTorrentFolders(job.files) || new Set(b.selections).size !== b.selections.length || b.selections.some((index:unknown) => !b.mapping.some((s:Entry) => s.index === index))) throw new ApiError(400, "Проверьте номера и файлы серий");
    const groups = torrentGroups(job.files);
    const mediaCount = getMedia(job.title)?.episodes;
    const groupIds = new Set<string>();
    for (const entry of b.mapping as Entry[]) {
      const group = groups.find(g => g.files.some(f => f.index === entry.index));
      if (!group || (group.kind && mediaCount && entry.episode <= mediaCount && groups.some(g => !g.kind))) throw new ApiError(400, "Для дополнительных материалов укажите номер за пределами сезона");
      if (!group.kind || !mediaCount) groupIds.add(group.id);
    }
    if (groupIds.size > 1) throw new ApiError(400, "Выберите файлы одного сезона");
    return json(enqueue(user.id, device, b.action, {job:job.id,mapping:b.mapping,selections:b.selections,prefetch:b.prefetch,target:b.target}));
  }
  if (b.action === "inspect") {
    if (!Number.isSafeInteger(b.title) || b.title < 1 || typeof b.titleName !== "string" || b.titleName.length > 250) throw new ApiError(400, "Выберите тайтл");
    const source = await desktopTorrent(device, String(b.release));
    if (b.episodes !== undefined && (!Array.isArray(b.episodes) || !b.episodes.length || b.episodes.length > 500 || b.episodes.some((n: number) => !Number.isSafeInteger(n) || n < 1 || n > 10000) || new Set(b.episodes).size !== b.episodes.length)) throw new ApiError(400, "Некорректные номера серий");
    return json(enqueue(user.id, device, "inspect", { ...source, title: b.title, titleName: b.titleName, releaseName: source.title, episodes: b.episodes,target:b.target }));
  }
  if (!["start", "extend", "pause", "resume", "cancel"].includes(b.action) || typeof b.job !== "string" || !/^[a-f0-9-]{36}$/.test(b.job)) throw new ApiError(400, "Некорректное действие");
  if (["start", "extend"].includes(b.action)) {
    if (!Array.isArray(b.selections) || !b.selections.length || b.selections.length > 500 || b.selections.some((s: {index:number;episode:number} | null) => !s || !Number.isSafeInteger(s.index) || s.index < 0 || !Number.isSafeInteger(s.episode) || s.episode < 1 || s.episode > 10000)) throw new ApiError(400, "Выберите серии и проверьте их номера");
    const snapshot = deviceDownloads(user.id, device);
    const job = snapshot.jobs.find((j: { id: string }) => j.id === b.job) as { title: number; state: string; files: (TorrentVideo & {selected?: boolean})[] } | undefined;
    if (b.action === "extend" && !snapshot.capabilities?.includes("extend-download-v1")) throw new ApiError(409, "Обновите desktop, чтобы добавить серии к раздаче");
    const existing = b.action === "extend" ? job?.files.filter(f => f.selected) ?? [] : [];
    if (!job || (b.action === "extend" && ["selecting", "cancelled"].includes(job.state)) || !validTorrentSelection(job.files, [...existing.map(f => ({index: f.index, episode: f.episode!})), ...b.selections], getMedia(job.title)?.episodes || undefined)) throw new ApiError(400, "Выберите файлы одной группы и проверьте номера серий тайтла");
  }
  return json(enqueue(user.id, device, b.action, { job: b.job, selections: b.selections, autoPrepare: true,target:b.target }));
});
