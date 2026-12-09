import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "list-paging-"));
const { db } = await import("./db");
const { listPage, listCounts } = await import("./lists");

it("paginates one status, searches aliases beyond the first page, and excludes deleted entries", () => {
  db.exec("INSERT INTO users (id,jellyfin_id,name,created_at) VALUES (1,'one','One',0)");
  const media = db.prepare("INSERT INTO media (anilist_id,json,updated_at) VALUES (?,?,0)");
  const entry = db.prepare("INSERT INTO list_entries (user_id,anilist_id,status,waiting,updated_at,deleted) VALUES (1,?,'planned',?,?,?)");
  for(let id=1;id<=35;id++){
    media.run(id,JSON.stringify({id,title:{romaji:`Title ${id}`,ru:id===1?"Ёжик":"Тайтл"},nextAiringEpisode: id===2?{airingAt:100}:null}));
    entry.run(id,Number(id===2),id,Number(id===35));
  }
  const first = listPage(1,"planned","",0);
  expect(first.items).toHaveLength(30);
  expect(first.next).toBe(30);
  expect(first.items[0].anilistId).toBe(34);
  expect(listPage(1,"planned","",30).items.map(e=>e.anilistId)).toEqual([4,3,1]);
  expect(listPage(1,"planned","ЕЖИК",0).items.map(e=>e.anilistId)).toEqual([1]);
  expect(listPage(1,"waiting","",0).items.map(e=>e.anilistId)).toEqual([2]);
  expect(listCounts(1)).toEqual({planned:33,waiting:1});
});
