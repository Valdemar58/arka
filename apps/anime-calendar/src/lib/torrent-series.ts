export type TorrentVideo = { index: number; name: string; relativePath?: string; video: boolean; episode: number | null; bytes: number };
export type TorrentGroup<T extends TorrentVideo = TorrentVideo> = { id: string; label: string; directory: string; kind: string; season: number | null; files: T[] };
const extra = /(?:^|[\s._\-\[\]()/])(?:S\d{1,2})?(NCOP|NCED|OP|ED|OADS?|OVAS?|SP|SPECIALS?|EXTRAS?|TRAILERS?|PV|CM|SAMPLE|ОПЕНИНГ|ЭНДИНГ|ТРЕЙЛЕР|СПЕШЛ)(?=$|[\s._\-\[\]()/\d])/i;
const seasonPattern = /(?:^|[\s._\-\[\]()])(?:S(?:EASON)?\s*0*(\d{1,2})(?=E\d|OAD|OVA|SP|\b|[._-])|(?:СЕЗОН)\s*0*(\d{1,2}))|(?:^|[\s._\-])(\d{1,2})[\s._-]*СЕЗОН\b/i;
function seasonOf(value: string) { const m = value.match(seasonPattern); return m ? Number(m[1] ?? m[2] ?? m[3]) : null; }
export function numberedFilename(name: string) {
  const match = name.match(/^(\d{1,3})\.\s+\p{L}/u);
  return Number(match?.[1]) || null;
}
function titlePrefix(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/^\[[^\]]+\]\s*/, "").split(/(?:S\d{1,2}(?:E\d|OAD|OVA|SP)|\bEP?(?:ISODE)?[ ._-]*\d|\s-\s\d|\[\d{1,3}\]|^\d{1,3}(?:\b|_)|[ ._]0\d{1,2}(?:v\d+)?(?=[ ._]*(?:\d{3,4}p\b|$))|\b(?:NCOP|NCED|OP|ED|OAD|OVA|SP|SPECIALS?|EXTRAS?|PV|CM)\s*\d*)/i)[0]
    .replace(/\[[^\]]*\]/g, "").replace(/[._-]+/g, " ").trim();
}
/** Conservative presentation groups, never a claim that a folder belongs to an AniList title. */
export function torrentGroups<T extends TorrentVideo>(files: T[]): TorrentGroup<T>[] {
  const groups = new Map<string, TorrentGroup<T>>();
  const videos = files.filter(f => f.video);
  const parents = videos.map(f => (f.relativePath || f.name).replaceAll("\\", "/").split("/").slice(0, -1));
  const shared = parents[0]?.findIndex((part, i) => parents.some(p => p[i] !== part)) ?? 0;
  const sharedLength = shared < 0 ? parents[0]?.length ?? 0 : shared;
  for (const file of videos) {
    const segments = (file.relativePath || file.name).replaceAll("\\", "/").split("/");
    const name = segments.pop()!, directory = segments.join("/");
    // A pack's root may advertise "S01 + S02 + OAD"; that is not a file classification.
    const context = [...segments].reverse().filter(s => !s.includes("+"));
    const kind = (name.match(extra)?.[1] || context.map(s => s.match(extra)?.[1]).find(Boolean) || "").replace(/^[\s._\-\[\]()/]+/, "").toUpperCase().replace(/^(OAD|OVA)S$/, "$1");
    const season = seasonOf(name) ?? context.map(seasonOf).find(n => n !== null) ?? null;
    const prefix = titlePrefix(name);
    // Directory boundaries also keep spin-offs and alternative encodes separate.
    const id = JSON.stringify([directory.toLowerCase(), season, kind, prefix.toLowerCase()]);
    if (!groups.has(id)) groups.set(id, { id, directory: segments.slice(sharedLength).join("/"), season, kind, label: [prefix || segments.at(-1), season !== null ? `Сезон ${season}` : "", kind || (!prefix && !directory ? "Серии" : "")].filter(Boolean).join(" · "), files: [] });
    groups.get(id)!.files.push(file);
  }
  return [...groups.values()].map(g => ({ ...g, files: g.files.sort((a, b) => (a.episode ?? Infinity) - (b.episode ?? Infinity) || a.index - b.index) }));
}
export function initialTorrentGroup(groups: TorrentGroup[]) {
  return groups.length === 1 && !groups[0].kind ? groups[0].id : "";
}
export function missingTorrentFolders(files: TorrentVideo[]) {
  const names = new Map<string, TorrentVideo[]>();
  for (const f of files.filter(f => f.video)) names.set(f.name.toLowerCase(), [...(names.get(f.name.toLowerCase()) ?? []), f]);
  return [...names.values()].some(batch => batch.length > 1 && batch.some(f => !f.relativePath));
}
export function validTorrentSelection(files: TorrentVideo[], selections: { index: number; episode: number }[], episodeCount?: number) {
  if (missingTorrentFolders(files)) return false;
  if (!selections.length || selections.length > 500 || new Set(selections.map(s => s.index)).size !== selections.length) return false;
  const groups = torrentGroups(files), chosen = groups.find(g => g.files.some(f => f.index === selections[0].index));
  return !!chosen && selections.every(s => chosen.files.some(f => f.index === s.index) && Number.isSafeInteger(s.episode) && s.episode > 0 && s.episode <= (episodeCount || 10000)) && new Set(selections.map(s => s.episode)).size === selections.length;
}
