import { expect, test } from "vitest";
import { load } from "cheerio";

test("LNReader HTML dependencies support nested chapter links, text and selectors", () => {
  const $ = load('<main><ul><li><a href="/1">Глава <b>1</b></a></li><li><a href="/2">Глава 2</a></li></ul></main>');
  const links = $("main").find("li > a[href]");
  expect(links.map((_, a) => $(a).text()).get()).toEqual(["Глава 1", "Глава 2"]);
  expect(links.filter('[href="/2"]').attr("href")).toBe("/2");
  expect($("li:first a").html()).toBe("Глава <b>1</b>");
});
