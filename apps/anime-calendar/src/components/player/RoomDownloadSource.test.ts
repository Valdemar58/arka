import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RoomDownloadSource } from "./RoomDownloadSource";
const host = { id: "primary", name: "host_nick", label: "Компьютер хоста", online: true, files: [{ id: "file", ep: 1, preparedVersion: "version", preparedBytes: 100 }] };
const data = { selected: host.id, active: host.id, hosts: [host] };
beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());
function render(props: Partial<React.ComponentProps<typeof RoomDownloadSource>> = {}) {
  return renderToStaticMarkup(createElement(RoomDownloadSource, { data, ep: 1, loading: false, error: false, retry() {}, canControl: false, manage() {}, children: createElement("p", null, "Подключите домашний компьютер"), ...props }));
}
it("shows the room host without requiring or mounting a viewer's personal library", () => {
  const html = render();
  expect(html).toContain("Компьютер хоста"); expect(html).toContain("Своё приложение и скачивание зрителю не нужны");
  expect(html).not.toContain("Подключите домашний компьютер"); expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain("Управление источником комнаты");
});
it("shows an active backup rather than incorrectly blaming the viewer's missing desktop", () => {
  const html = render({ data: { ...data, active: "backup", hosts: [{ ...host, online: false }, { ...host, id: "backup", label: "Резервный компьютер" }] } });
  expect(html).toContain("Резервный компьютер"); expect(html).not.toContain("Ожидаем доступный хост");
});
it("waits for a host or episode without asking the viewer to link a device", () => {
  for (const props of [{ data: { ...data, hosts: [{ ...host, online: false }] } }, { ep: 2 }]) {
    const html = render(props); expect(html).toContain("Ожидаем доступный хост"); expect(html).not.toContain("Подключите домашний компьютер");
  }
});
it("distinguishes loading, errors and the legacy server source", () => {
  expect(render({ data: undefined, loading: true })).toContain("Получаем источник комнаты");
  expect(render({ data: undefined, error: true })).toContain("Повторить проверку источника");
  const html = render({ data: { selected: null, active: null, hosts: [] } });
  expect(html).toContain("Серверный источник"); expect(html).not.toContain("Ожидаем доступный хост");
});
it("preserves an explicit route to source management for participants with control rights", () => {
  expect(render({ canControl: true })).toContain("Управление источником комнаты");
});
