import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ enqueue: vi.fn(() => ({ id: "command" })), snapshot: vi.fn(), media: vi.fn(() => ({ episodes: 24 })) }));
vi.mock("@/server/route", () => ({ authed: (handler: unknown) => handler, json: (value: unknown) => Response.json(value), ApiError: class extends Error { constructor(public status: number, message: string) { super(message); } } }));
vi.mock("@/server/desktop-commands", () => ({ deviceDownloads: mocks.snapshot, ownedDevice: vi.fn(), enqueue: mocks.enqueue }));
vi.mock("@/server/desktop-releases", () => ({ desktopReleases: vi.fn(), desktopTorrent: vi.fn() }));
vi.mock("@/server/desktop", () => ({ setOwnedGrant: vi.fn() }));
vi.mock("@/server/lists", () => ({ getMedia: mocks.media }));
vi.mock("@/server/idmap", () => ({ mappingForAnilist: vi.fn(async () => ({ season: 1 })) }));
import { POST } from "./route";
import { desktopReleases } from "@/server/desktop-releases";
const job = "00000000-0000-4000-8000-000000000114";
const files = ["Show S01E01.mkv", "Show S01E02.mkv", "Show S02E01.mkv"].map((name, index) => ({ name, index, video: true, episode: index === 1 ? 2 : 1, bytes: 100 }));
const start = (selections: {index: number; episode: number}[], action = "start") => (POST as unknown as (req: Request, user: { id: number }) => Promise<Response>)(new Request("https://example.test/api/desktop/downloads", { method: "POST", headers: { origin: "https://example.test", host: "example.test" }, body: JSON.stringify({ action, device: "device", job, selections }) }), { id: 1 });
beforeEach(() => { mocks.enqueue.mockClear(); mocks.snapshot.mockReturnValue({ jobs: [{ id: job, title: 42, files }] }); });
it("queues a specific subset of one season without changing file indices", async () => {
  expect((await start([{ index: 1, episode: 2 }])).status).toBe(200);
  expect(mocks.enqueue).toHaveBeenCalledWith(1, "device", "start", expect.objectContaining({ job, selections: [{ index: 1, episode: 2 }] }));
});
it("extends only the season already selected in a capable desktop job", async () => {
  const saved = [{ id: job, title: 42, state: "ready", files: files.map(f => ({ ...f, selected: f.index === 0 })) }];
  mocks.snapshot.mockReturnValue({ jobs: saved, capabilities: [] });
  await expect(start([{ index: 1, episode: 2 }], "extend")).rejects.toMatchObject({ status: 409 });
  mocks.snapshot.mockReturnValue({ jobs: saved, capabilities: ["extend-download-v1"] });
  await expect(start([{ index: 2, episode: 2 }], "extend")).rejects.toMatchObject({ status: 400 });
  expect((await start([{ index: 1, episode: 2 }], "extend")).status).toBe(200);
  expect(mocks.enqueue).toHaveBeenCalledWith(1, "device", "extend", expect.objectContaining({ job, selections: [{ index: 1, episode: 2 }] }));
});
it("uses cached title names for automatic search, while a custom query stays explicit", async () => {
  vi.mocked(mocks.media).mockReturnValueOnce({ episodes: 24, title: { romaji: "Original", english: "English", ru: "Название" }, format: "TV" } as never);
  const search = (automatic: boolean) => (POST as unknown as (req: Request, user: { id: number }) => Promise<Response>)(new Request("https://example.test/api/desktop/downloads", { method: "POST", headers: { origin: "https://example.test", host: "example.test" }, body: JSON.stringify({ action: "search", device: "device", title: 42, query: "Название", automatic }) }), { id: 1 });
  vi.mocked(desktopReleases).mockResolvedValue({ releases: [], queries: [], warning: null });
  await search(true);
  expect(desktopReleases).toHaveBeenLastCalledWith("device", "Название", ["Original", "English", "Название"], false, { season: 1, episodes: 24, format: "TV" });
  await search(false);
  expect(desktopReleases).toHaveBeenLastCalledWith("device", "Название", [], false, undefined);
});
it("refuses mixed seasons even when the caller renumbers them to hide duplicate episode numbers", async () => {
  await expect(start([{ index: 0, episode: 1 }, { index: 2, episode: 2 }])).rejects.toMatchObject({ status: 400 });
  expect(mocks.enqueue).not.toHaveBeenCalled();
});
it("refuses unknown files, duplicate episodes, missing jobs and episode numbers outside the title", async () => {
  for (const selections of [[{ index: 12, episode: 1 }], [{ index: 0, episode: 25 }], [{ index: 0, episode: 1 }, { index: 1, episode: 1 }]]) await expect(start(selections)).rejects.toMatchObject({ status: 400 });
  mocks.snapshot.mockReturnValue({ jobs: [] });
  await expect(start([{ index: 0, episode: 1 }])).rejects.toMatchObject({ status: 400 });
  expect(mocks.enqueue).not.toHaveBeenCalled();
});
