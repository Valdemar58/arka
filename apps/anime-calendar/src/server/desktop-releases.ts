import "server-only";
import { createHash } from "node:crypto";
import { searchOrig, searchRu, type ProwlarrRelease } from "./ru/arr";
import { env } from "./env";
import { ApiError } from "./route";
import { parseScene } from "./ru/parse-scene";
import { parseRelease } from "./ru/parse";
import { loadProfiles, scoreTitle } from "./ru/profiles";

type Target = { season: number | null; episodes?: number | null; format: string | null };
/** Exclude explicit conflicts only; season packs still need file-level confirmation. */
export function matchesDesktopTitle(title: string, target?: Target) {
  if (!target) return true;
  const parsed = parseRelease(title) ?? parseScene(title);
  const range = title.match(/\bS0*(\d{1,2})\s*[-–]\s*S?0*(\d{1,2})\b/i);
  const seasons = [...title.matchAll(/\bS0*(\d{1,2})(?=E\d|\b)/gi)].map(m => Number(m[1]));
  const pack = Boolean(range || new Set(seasons).size > 1);
  if (target.season !== null && range) return target.season >= Number(range[1]) && target.season <= Number(range[2]);
  if (target.season !== null && pack) return seasons.includes(target.season);
  const tv = ["TV", "TV_SHORT"].includes(target.format ?? "");
  const withExtras = /\bS\d{1,2}\s*\+\s*(?:SP|OVA|Special)/i.test(title);
  if (tv && !pack && !withExtras && (parsed?.kind === "Movie" || parsed?.kind === "OVA" || parsed?.kind === "Special" || /\bmovie\b|\bgekijouban\b/i.test(title))) return false;
  if (target.season !== null && parsed?.season != null && parsed.season !== target.season) return false;
  if (target.season !== null && parsed?.episodes && target.episodes && parsed.episodes.from > target.episodes) return false;
  return true;
}

// Device-scoped handles, never expose Prowlarr URLs/API keys to the client.
const entries = new Map<string, { device: string; release: ProwlarrRelease; metadata: ReturnType<typeof describeRelease>; expires: number }>();
const studios = [
  ["AniLibria", "ani[ ._-]*libria|анилибрия"],
  ["Dream Cast", "dream[ ._-]*cast"],
  ["StudioBand", "studio[ ._-]*band"],
  ["AniBaza", "ani[ ._-]*baza|анибаза"],
  ["Red Head Sound", "red[ ._-]*head[ ._-]*sound"],
  ["ТО Дубляжная", "(?:то[ ._-]+)?дубляжная"],
  ["AniPlague", "ani[ ._-]*plague"],
  ["AniDUB", "ani[ ._-]*dub(?:[ ._-]+online)?|анидаб"],
  ["AniMedia", "ani[ ._-]*media|анимедиа"],
  ["AniStar", "ani[ ._-]*star"],
  ["AnimeVost", "anime[ ._-]*vost"],
  ["DEEP", "deep"],
].map(([name, aliases]) => ({ name, pattern: new RegExp(`(?<![\\p{L}\\p{N}])(?:${aliases})(?![\\p{L}\\p{N}])`, "iu") }));

function describeRelease(title: string, episodeCount?: number | null) {
  const russian = parseRelease(title);
  const scene = parseScene(title);
  const parsed = russian ?? scene;
  const episodeRange = parsed?.episodes;
  const complete = Boolean(episodeCount && episodeRange?.from === 1 && episodeRange.to >= episodeCount);
  const subtitleMarks = /\b(?:RU|RUS|Russian|EN|ENG|English|JP|JAP|JPN|Japanese)[ ._-]*subs?\b(?!\.[a-z]{2,3}\b)|\bsubs?\s*[:=][^\])|·]+|\bsubs?\.(?:[a-z]{2,3}\.?)+|\bMulti[ ._-]*subs?\b|русск(?:ие|ими|их)\s+(?:субтитр\p{L}*|саб\p{L}*)/giu;
  const subtitlesText = (title.match(subtitleMarks) ?? []).join(" ");
  const trackText = title.replace(subtitleMarks, " ");
  const russianSubs = /русск|\b(?:ru|rus|russian)\b/i.test(subtitlesText);
  const subtitles = [
    ...(russianSubs ? ["RU"] : []),
    ...(/\b(?:en|eng|english)\b/i.test(subtitlesText) ? ["EN"] : []),
    ...(/\bMulti[ ._-]*subs?\b/i.test(subtitlesText) ? ["Несколько языков"] : []),
  ];
  const original = /^\[(?:SubsPlease|Erai-raws|HorribleSubs)\]|(?:в оригинале|без озвучки|оригинальная дорожка)|\bVOST[A-Z]{0,3}\b/iu.test(trackText);
  const studioNames = studios.filter(({pattern}) => pattern.test(trackText)).map(({name}) => name);
  const voices = [...new Set([...studioNames,...(russian?.voices ?? []).filter(name =>
    !studioNames.includes(name) && name !== "Анимедиа" && !["Crunchyroll", "Wakanim"].includes(name),
  )])];
  const audio = [
    ...(/(?<![\p{L}\p{N}])(?:RU|RUS|Russian|русск(?:ий|ая)\s+(?:звук|язык|озвучка|дорожка))(?![\p{L}\p{N}])/iu.test(trackText) ||
      russian?.audio.rus === "int" || russian?.audio.rus === "ext" ||
      (!original && !russianSubs && (voices.length > 0 || /[а-яё]/iu.test(trackText))) ? ["RU"] : []),
    ...(original || /(?<![\p{L}\p{N}])(?:JP|JAP|JPN|Japanese)(?![\p{L}\p{N}])|\bDual[ ._-]*Audio\b/iu.test(trackText) ? ["JP"] : []),
    ...(/(?<![\p{L}\p{N}])(?:EN|ENG|English[ ._-]*(?:audio|dub))(?![\p{L}\p{N}])|\bDual[ ._-]*Audio\b/iu.test(trackText) ? ["EN"] : []),
  ];
  const quality = title.match(/\b(2160|1080|720|576|480)p\b/i)?.[0] ?? (parsed?.resolution ? String(parsed.resolution) : null);
  const score = scoreTitle(title, loadProfiles().anime.filter(rule => rule.name.startsWith("Studio ")));
  const usableScore = (audio.includes("RU") ? 100 : 0) + (complete ? 80 : 0) + (quality === "1080p" ? 40 : quality === "720p" ? 20 : 0);
  return {
    audio, subtitles, voices: audio.includes("RU") ? voices : [], quality, source: russian?.source ?? scene?.source ?? null,
    complete, score: score.score + usableScore,
    reasons: [...score.matched, ...(audio.includes("RU") ? ["Русская озвучка указана"] : []), ...(complete ? ["Покрывает заявленные серии сезона"] : []), ...(["1080p", "720p"].includes(quality ?? "") ? [quality!] : [])],
  };
}
export function savedReleaseDetails(title: string, bytes: number) {
  const { audio, voices, quality, source } = describeRelease(title);
  return { audio, voices, quality, source, size:bytes };
}
function infoHash(release: ProwlarrRelease) {
  const valid = /^(?:[a-f0-9]{40}|[a-z2-7]{32})$/i;
  let hash = release.infoHash?.trim().toLowerCase();
  const magnet = release.magnetUrl || release.downloadUrl;
  if ((!hash || !valid.test(hash)) && magnet && /^magnet:\?/i.test(magnet)) {
    hash = new URLSearchParams(magnet.slice(8)).getAll("xt").find(value => /^urn:btih:/i.test(value))?.slice(9).toLowerCase();
  }
  if (!hash) return null;
  if (/^[a-f0-9]{40}$/.test(hash)) return hash;
  if (!/^[a-z2-7]{32}$/.test(hash)) return null;
  let bits = 0, next = 0, hex = "";
  for (const char of hash) {
    next = (next << 5) | "abcdefghijklmnopqrstuvwxyz234567".indexOf(char);
    bits += 5;
    if (bits >= 8) { bits -= 8; hex += ((next >>> bits) & 255).toString(16).padStart(2, "0"); }
  }
  return hex;
}

function uniqueReleases(releases: ProwlarrRelease[]) {
  const seen = new Set<string>();
  return releases.sort((a,b) => (b.seeders ?? 0) - (a.seeders ?? 0)).filter(r => {
    const hash = infoHash(r);
    const title = r.title.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
    const keys = [`guid:${r.guid}`, ...(hash ? [`hash:${hash}`] : []), ...(r.size > 0 ? [`file:${r.size}:${title}`] : [])];
    if (keys.some(key => seen.has(key))) return false;
    keys.forEach(key => seen.add(key));
    return true;
  });
}
export async function desktopReleases(device: string, query: string, aliases: string[] = [], movie = true, target?: Target) {
  if (query.trim().length < 2 || query.length > 150) throw new ApiError(400, "Введите название раздачи (2–150 символов)");
  if (!env.prowlarrUrl || !env.prowlarrApiKey) throw new ApiError(503, "Поиск раздач не подключён. Добавьте torrent-файл или magnet-ссылку на устройство.");
  const latin = [query,...aliases].find(q => /^[\x20-\x7e]+$/.test(q));
  const targeted = target?.season != null && latin ? [`${latin} S${String(target.season).padStart(2, "0")}`] : [];
  const queries = [...new Set([query, ...aliases, ...targeted].map(q => q.trim()).filter(q => q.length >= 2 && q.length <= 150))].slice(0, 4);
  const results = await Promise.allSettled(queries.flatMap(q => [searchRu(q, 10_000), searchOrig(q, movie, 10_000)]));
  if (results.every(r => r.status === "rejected")) throw new ApiError(502, "Индексаторы недоступны. Проверьте серверные подключения и повторите поиск.");
  for (const [id, e] of entries) if (e.expires < Date.now()) entries.delete(id);
  const releases = uniqueReleases(results.flatMap(r => r.status === "fulfilled" ? r.value : [])
    .filter(r => (r.downloadUrl || r.magnetUrl) && matchesDesktopTitle(r.title, target)))
    .map(r => ({ r, metadata: describeRelease(r.title, target?.episodes) }))
    .sort((a, b) => Number(Boolean(b.r.seeders)) - Number(Boolean(a.r.seeders)) || b.metadata.score - a.metadata.score || (b.r.seeders ?? 0) - (a.r.seeders ?? 0))
    .slice(0, 100).map(({ r, metadata }) => {
      const id = createHash("sha256").update(`${device}\0${r.guid}`).digest("hex");
      entries.set(id, { device, release: r, metadata, expires: Date.now() + 30 * 60_000 });
      return { id, title: r.title, size: r.size, seeders: r.seeders ?? undefined, indexer: r.indexer, infoHash: infoHash(r), ...metadata };
    });
  while (entries.size > 2000) entries.delete(entries.keys().next().value!);
  return { releases, queries, warning: results.some(r => r.status === "rejected") ? releases.length ? "Часть источников поиска недоступна. Показаны найденные раздачи." : "Раздачи не найдены; часть источников поиска недоступна. Повторите поиск позже или измените запрос." : null };
}

export async function desktopTorrent(device: string, id: string) {
  const entry = entries.get(id);
  if (!entry || entry.device !== device || entry.expires < Date.now()) throw new ApiError(404, "Результат поиска устарел. Найдите раздачу ещё раз.");
  const magnetResult = (value: string) => {
    if (value.length > 16384 || !/^magnet:\?/i.test(value)) throw new ApiError(400, "Некорректная magnet-ссылка");
    const params = new URL(value).searchParams;
    const hash = params.getAll("xt").find(v => /^urn:btih:(?:[a-f0-9]{40}|[a-z2-7]{32})$/i.test(v));
    if (!hash) throw new ApiError(400, "Magnet должен содержать BitTorrent v1 info-hash");
    const safe = new URLSearchParams({ xt: hash });
    if (params.get("dn")) safe.set("dn", params.get("dn")!.slice(0, 500));
    for (const tracker of params.getAll("tr").slice(0, 30)) {
      try { if (["http:", "https:", "udp:", "ws:", "wss:"].includes(new URL(tracker).protocol)) safe.append("tr", tracker); } catch { /* ignore invalid tracker */ }
    }
    return { magnet: `magnet:?${safe.toString().replace(/%3A/gi, ":")}`, title: entry.release.title, release: metadata };
  };
  const metadata = { ...entry.metadata, size: entry.release.size, seeders: entry.release.seeders ?? undefined, indexer: entry.release.indexer };
  const source = entry.release.downloadUrl || entry.release.magnetUrl!;
  if (/^magnet:/i.test(source)) return magnetResult(source);
  const url = new URL(source);
  if (url.origin !== new URL(env.prowlarrUrl).origin) throw new ApiError(400, "Индексатор не предоставил серверную ссылку на torrent-файл");
  const unavailable = () => {
    if (entry.release.magnetUrl) return magnetResult(entry.release.magnetUrl);
    throw new ApiError(502, "Не удалось получить torrent-файл. Повторите выбор раздачи или добавьте magnet-ссылку.");
  };
  let res: Response;
  try {
    res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(60000) });
  } catch { return unavailable(); }
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("location") || "";
    await res.body?.cancel();
    if (/^magnet:/i.test(location)) return magnetResult(location);
    if (entry.release.magnetUrl) return magnetResult(entry.release.magnetUrl);
    throw new ApiError(502, "Индексатор перенаправил запрос без torrent-файла или magnet-ссылки");
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    return unavailable();
  }
  const reader = res.body?.getReader();
  if (!reader) return unavailable();
  const parts: Uint8Array[] = []; let size = 0;
  try {
    while (true) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > 8 * 1024 * 1024) throw new ApiError(413, "Torrent-файл слишком большой"); parts.push(value); }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return unavailable();
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = Buffer.concat(parts);
  if (bytes.subarray(0, 8).toString().toLowerCase() === "magnet:?") return magnetResult(bytes.toString().trim());
  // A .torrent must be a bencoded dictionary. Some trackers return an HTML login page with HTTP 200.
  if (bytes[0] !== 0x64 || bytes[bytes.length - 1] !== 0x65) return unavailable();
  return { torrent: bytes.toString("base64"), title: entry.release.title, release: metadata };
}
