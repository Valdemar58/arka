import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ ru: vi.fn(), orig: vi.fn() }));
vi.mock("./ru/arr", () => ({ searchRu: mocks.ru, searchOrig: mocks.orig }));
vi.mock("./env", () => ({ env: { prowlarrUrl: "http://indexer:9696", prowlarrApiKey: "test-indexer-key" } }));
const { desktopReleases, desktopTorrent, matchesDesktopTitle } = await import("./desktop-releases");
const magnet = `magnet:?xt=urn:btih:${"a".repeat(40)}&tr=https%3A%2F%2Ftracker.example%2Fannounce&xs=http%3A%2F%2Flocalhost%2Fsecret`;
it("includes magnet-only releases, validates hashes and removes metadata/web-seed URLs", async () => {
  mocks.ru.mockResolvedValue([{ guid: "magnet", title: "Magnet", magnetUrl: magnet }]);
  const result = await desktopReleases("magnet-device", "Title");
  const fetch = vi.spyOn(globalThis, "fetch");
  const descriptor = await desktopTorrent("magnet-device", result.releases[0].id);
  expect(descriptor).toHaveProperty("magnet");
  expect(JSON.stringify(descriptor)).not.toContain("localhost");
  expect(fetch).not.toHaveBeenCalled();
  mocks.ru.mockResolvedValue([{ guid: "bad-magnet", title: "Bad", magnetUrl: "magnet:?dn=NoHash" }]);
  const bad = await desktopReleases("magnet-device", "Title");
  await expect(desktopTorrent("magnet-device", bad.releases[0].id)).rejects.toThrow(/info-hash/);
});
it.each(["http", "network", "html", "empty"])("uses only the selected release's sanitized magnet on %s failure", async failure => {
  mocks.ru.mockResolvedValue([{ guid:"fallback", title:"Title", magnetUrl:magnet, downloadUrl:"http://indexer:9696/download" }]);
  const result = await desktopReleases("desktop", "Title");
  const fetch = vi.spyOn(globalThis, "fetch");
  if (failure === "network") fetch.mockRejectedValue(new Error("network"));
  else fetch.mockResolvedValue(new Response(failure === "html" ? "<html>Login</html>" : null, {status:failure === "http" ? 503 : 200}));
  const selected = await desktopTorrent("desktop", result.releases[0].id);
  expect(selected).toHaveProperty("magnet", expect.stringContaining("urn:btih:"));
  expect(JSON.stringify(selected)).not.toContain("secret");
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("reports an invalid descriptor before enqueueing when the tracker offers no magnet", async () => {
  const result = await desktopReleases("desktop", "Title");
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<html>Login</html>"));
  await expect(desktopTorrent("desktop", result.releases[0].id)).rejects.toThrow(/torrent-файл/);
});
it("accepts an indexer redirect to magnet without fetching the redirect", async () => {
  const result = await desktopReleases("redirect", "Title");
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 302, headers: { location: magnet } }));
  expect(await desktopTorrent("redirect", result.releases[0].id)).toHaveProperty("magnet");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][1]?.redirect).toBe("manual");
});
beforeEach(() => { vi.restoreAllMocks(); mocks.ru.mockResolvedValue([{ guid: "release", title: "Title 01", size: 123, seeders: 4, downloadUrl: "http://indexer:9696/download?apikey=secret", indexer: "test" }]); mocks.orig.mockResolvedValue([]); });
it("does not disclose tracker credentials and binds selection to the device", async () => {
  const result = await desktopReleases("device-a", "Title");
  expect(JSON.stringify(result)).not.toContain("secret");
  await expect(desktopTorrent("device-b", result.releases[0].id)).rejects.toThrow(/устарел/);
  const bytes = "d4:infod4:name5:Titleee";
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(bytes));
  expect(await desktopTorrent("device-a", result.releases[0].id)).toMatchObject({ torrent: Buffer.from(bytes).toString("base64"), title: "Title 01", release:{size:123,seeders:4,indexer:"test"} });
});
it("partial indexer failure remains usable; total failure is actionable", async () => {
  mocks.orig.mockRejectedValue(new Error("secret upstream url"));
  expect((await desktopReleases("partial", "Title")).warning).toBeTruthy();
  mocks.ru.mockRejectedValue(new Error("upstream"));
  await expect(desktopReleases("partial", "Title")).rejects.toThrow(/Индексаторы недоступны/);
});
it("tries title aliases automatically, deduplicates results and uses TV categories", async () => {
  mocks.ru.mockClear(); mocks.orig.mockClear();
  mocks.ru.mockResolvedValue([]);
  mocks.orig.mockImplementation(async (q: string) => q === "Original title" ? [{ guid: "same", title: "Original title 01", size: 12, magnetUrl: magnet }] : []);
  const result = await desktopReleases("aliases", "Русское название", ["Original title", "Original title"], false);
  expect(result.releases).toHaveLength(1);
  expect(result.queries).toEqual(["Русское название", "Original title"]);
  expect(mocks.orig).toHaveBeenCalledWith("Original title", false, 10_000);
  expect(mocks.ru).toHaveBeenCalledTimes(2);
});
it("ranks available releases with explicit audio and keeps subtitle language separate", async () => {
  mocks.ru.mockResolvedValue([
    { guid: "subs", title: "Русское название · RUS Subs · 1080p", seeders: 90, magnetUrl: magnet },
    { guid: "dub", title: "Show · Russian Dub · 1080p", seeders: 8, magnetUrl: magnet.replace("a".repeat(40), "b".repeat(40)) },
  ]);
  const { releases } = await desktopReleases("ranked", "Title");
  expect(releases.map(r => [r.audio, r.subtitles])).toEqual([[["RU"], []], [[], ["RU"]]]);
});
it("labels audio and studio variants observed on RuTor and Nyaa", async () => {
  const rows = [
    { title:"Провожающая в последний путь Фрирен / Sousou no Frieren [S02] (2026) WEBRip 1080p от MoscowGolem | D, L | DreamCast, StudioBand, AniBaza, AniLibria, Red Head Sound RUS", audio:["RU"], voices:["Dream Cast","StudioBand","AniBaza","AniLibria","Red Head Sound"] },
    { title:"Монолог фармацевта / Kusuriya no Hitorigoto [S03E01-09 of 24] (2026) WEBRip-HEVC 1080p by VLDeshka | D-DEEP RUS", audio:["RU"], voices:["DEEP"] },
    { title:"Необъятный океан / Grand Blue [S01] (2018) BDRip 1080p", audio:["RU"], voices:[] },
    { title:"[SubsPlease] Tensei Shitara Slime Datta Ken S4 (01-24) (1080p) [Batch]", audio:["JP"], voices:[] },
    { title:"Frieren - Oltre la Fine del Viaggio (2023) [BluRay.1080p.x265.FLAC.ITA.JPN.Subs.Ita.Eng.Jpn] [42.6GB] [stress]", audio:["JP"], voices:[] },
  ];
  mocks.ru.mockResolvedValue(rows.map(({title},i)=>({title,guid:`real-${i}`,size:100+i,downloadUrl:"http://indexer:9696/download"})));
  const {releases}=await desktopReleases("language", "Title");
  for(const row of rows){
    const release=releases.find(r=>r.title===row.title);
    expect(release?.audio,row.title).toEqual(row.audio);
    expect(release?.voices,row.title).toEqual(expect.arrayContaining(row.voices));
    expect(release?.voices,row.title).toHaveLength(row.voices.length);
  }
});
it("keeps the most seeded equivalent and preserves releases of equal size with different tracks", async () => {
  const source = "http://indexer:9696/download";
  mocks.ru.mockResolvedValue([
    {guid:"same-hash-low", title:"Grand Blue low", size:100, seeders:1, magnetUrl:`magnet:?xt=urn:btih:${"A".repeat(32)}`},
    {guid:"same-hash-high", title:"Grand Blue high", size:100, seeders:25, infoHash:"0".repeat(40), downloadUrl:source},
    {guid:"same-meta-low", title:"Grand Blue   [RU]", size:200, seeders:3, downloadUrl:source},
    {guid:"same-meta-high", title:"Grand Blue [RU]", size:200, seeders:13, downloadUrl:source},
    {guid:"alternative", title:"Grand Blue [JPN]", size:200, seeders:9, downloadUrl:source},
  ]);
  const {releases}=await desktopReleases("duplicate","Grand Blue");
  expect(releases.map(r=>r.seeders).sort((a,b)=>(a ?? -1)-(b ?? -1))).toEqual([9,13,25]);
  expect(releases.map(r=>r.title)).toContain("Grand Blue [JPN]");
});
it("keeps season packs and excludes explicit other seasons, movies, extras and absolute later episodes", () => {
  const target = { season: 1, episodes: 24, format: "TV" };
  for (const title of ["[Judas] Show (Season 04) [1080p] (Batch)", "Show S04E24 1080p", "Show S4 - 24 (720p)", "Show Movie 2 1080p", "Show [OVA] (2019) WEBRip 1080p", "Show - 96 (1080p)", "Show (49-72) (1080p) [Batch]", "Show S02-S04 [Batch]"]) expect(matchesDesktopTitle(title, target), title).toBe(false);
  for (const title of ["Show [S01] (2018) BDRip 1080p", "Show [S01-02 + OVA] (2018-2021) BDRip 1080p", "Show S01 + S02 [Batch]", "Show [S01 + SP] (2018) BDRip 1080p", "Show [1080p] (Batch)"]) expect(matchesDesktopTitle(title, target), title).toBe(true);
  expect(matchesDesktopTitle("Show S04E24", undefined)).toBe(true);
});
it("does not claim to show results when partial failure returned no releases", async () => {
  mocks.ru.mockRejectedValue(new Error("unavailable")); mocks.orig.mockResolvedValue([]);
  const result = await desktopReleases("empty", "Title");
  expect(result.releases).toEqual([]);
  expect(result.warning).toContain("Раздачи не найдены");
  expect(result.warning).not.toContain("Показаны");
});
it("rejects a download URL outside the configured indexer and expired handles", async () => {
  mocks.ru.mockResolvedValue([{ guid: "evil", title: "x", downloadUrl: "http://localhost/secret" }]);
  const result = await desktopReleases("a", "Title");
  await expect(desktopTorrent("a", result.releases[0].id)).rejects.toThrow(/серверную ссылку/);
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31 * 60_000);
  await expect(desktopTorrent("a", result.releases[0].id)).rejects.toThrow(/устарел/);
});
