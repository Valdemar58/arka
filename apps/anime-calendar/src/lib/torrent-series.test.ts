import { expect, it } from "vitest";
import { initialTorrentGroup, numberedFilename, torrentGroups, validTorrentSelection, type TorrentVideo } from "./torrent-series";
it("recognizes numbered Russian names from legacy desktop snapshots", () => {
  expect(numberedFilename("01. Название серии.mkv")).toBe(1);
  expect(numberedFilename("24. Последняя серия.mkv")).toBe(24);
  expect(numberedFilename("2022. Название.mkv")).toBeNull();
  expect(numberedFilename("01.5. Спецвыпуск.mkv")).toBeNull();
});
const file = (index: number, name: string, episode: number | null, relativePath?: string): TorrentVideo => ({ index, name, relativePath, episode, video: true, bytes: 1024 });
it("separates seasons, spin-offs and OAD without selecting a multi-season batch by default", () => {
  const files = [file(0, "Slime S01E01.mkv", 1), file(1, "Slime S01E02.mkv", 2), file(2, "Slime S02E01.mkv", 1), file(3, "Tensura Nikki S01E01.mkv", 1), file(4, "Slime OAD 01.mkv", 1)];
  const groups = torrentGroups(files);
  expect(groups.map(g => g.files.map(f => f.index))).toEqual([[0, 1], [2], [3], [4]]);
  expect(groups.map(g => g.season)).toEqual([1, 2, 1, null]);
  expect(groups.at(-1)?.kind).toBe("OAD"); expect(initialTorrentGroup(groups)).toBe("");
  expect(validTorrentSelection(files, [{ index: 0, episode: 1 }, { index: 2, episode: 2 }])).toBe(false);
});
it("retains directory identity even when filenames repeat, ignoring the batch-root advertisement", () => {
  const files = [file(0, "01.mkv", 1, "Slime S01 + S02 + OAD/Season 1/01.mkv"), file(1, "02.mkv", 2, "Slime S01 + S02 + OAD/Season 1/02.mkv"), file(2, "01.mkv", 1, "Slime S01 + S02 + OAD/Season 2/01.mkv"), file(3, "01.mkv", 1, "Slime S01 + S02 + OAD/OAD/01.mkv")];
  const groups = torrentGroups(files);
  expect(groups).toHaveLength(3); expect(groups[0].files).toHaveLength(2);
  expect(groups.map(g => g.kind)).toEqual(["", "", "OAD"]);
  expect(groups.map(g => g.season)).toEqual([1, 2, null]);
});
it("keeps the simple season path and numeric-only files together", () => {
  const files = [file(0, "01.mkv", 1), file(1, "02.mkv", 2), { ...file(2, "cover.jpg", null), video: false }];
  const groups = torrentGroups(files); expect(groups).toHaveLength(1); expect(groups[0].files).toHaveLength(2);
  expect(initialTorrentGroup(groups)).toBe(groups[0].id);
  expect(validTorrentSelection(files, [{ index: 0, episode: 1 }, { index: 1, episode: 2 }], 2)).toBe(true);
});
it("requires unique in-range mappings and refuses unlisted or non-video files", () => {
  const files = [file(0, "Show S01E01.mkv", 1), file(1, "Show S01E02.mkv", 2), { ...file(2, "cover.jpg", null), video: false }];
  for (const selections of [[], [{ index: 0, episode: 3 }], [{ index: 0, episode: 1 }, { index: 1, episode: 1 }], [{ index: 2, episode: 1 }], [{ index: 4, episode: 1 }], [{ index: 0, episode: 1 }, { index: 0, episode: 2 }]]) expect(validTorrentSelection(files, selections, 2)).toBe(false);
});
it("never preselects extra-only releases, and does not confuse words with OP/ED", () => {
  expect(initialTorrentGroup(torrentGroups([file(0, "NCOP 01.mkv", null)]))).toBe("");
  expect(torrentGroups([file(0, "Odd Taxi S01E01.mkv", 1)])[0].kind).toBe("");
});
it("recognizes the real Trix S01OAD filenames and plural OADs folder instead of making five anonymous groups", () => {
  const files = [file(0, "[Trix] Slime - S01E01 (BD AV1).mkv", 1, "Slime S01+02+OADs/01 - Season 1/[Trix] Slime - S01E01 (BD AV1).mkv"), ...[1, 2].map((n, i) => file(i + 1, `[Trix] Slime - S01OAD0${n} (BD AV1).mkv`, null, `Slime S01+02+OADs/02 - OADs/[Trix] Slime - S01OAD0${n} (BD AV1).mkv`))];
  const groups = torrentGroups(files); expect(groups).toHaveLength(2);
  expect(groups[1]).toMatchObject({ kind: "OAD", season: 1 }); expect(groups[1].files).toHaveLength(2);
  expect(initialTorrentGroup(groups)).toBe("");
  const legacy = torrentGroups(files.map(({ relativePath: _, ...f }) => f));
  expect(legacy).toHaveLength(2); expect(legacy[1].kind).toBe("OAD");
});
it("does not let a legacy device hide different folders behind identical basenames and manual renumbering", () => {
  expect(validTorrentSelection([file(0, "01.mkv", 1), file(1, "01.mkv", 1)], [{ index: 0, episode: 1 }, { index: 1, episode: 2 }])).toBe(false);
});
