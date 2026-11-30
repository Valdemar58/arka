import { describe, expect, it } from "vitest";
import { INVITE_LIMIT, inviteLimitReached, safeNext } from "./accounts";

describe("safeNext", () => {
  it("свой путь — как есть", () => {
    expect(safeNext("/anime/1/watch/2?room=x")).toBe("/anime/1/watch/2?room=x");
    for (const path of ["/", "/calendar", "/groups/3?tab=queue#session", "/anime/1/watch/2?room=x&play=1", "/devices?next=https%3A%2F%2Fexample.test", "/anime/%31/watch/2"]) expect(safeNext(path)).toBe(path);
  });
  it("чужой сайт и пустое — на Главную", () => {
    for (const bad of [
      "/\n/evil.example",
      "/\t/evil.example",
      "//evil.example",
      "/\\evil.example",
      "https://evil.example",
      "evil",
      "",
      null,
      undefined,
      "/%2f%2fevil.example",
      "/%5cevil.example",
      "/%250a/evil.example",
      "/%252f%252fevil.example",
      "/%00evil.example",
      "/%",
    ]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});

describe("inviteLimitReached", () => {
  it("лимит действующих приглашений", () => {
    expect(inviteLimitReached(INVITE_LIMIT - 1)).toBe(false);
    expect(inviteLimitReached(INVITE_LIMIT)).toBe(true);
  });
});
