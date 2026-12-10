import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RoomDownloadSource } from "./RoomDownloadSource";
const host = { id: "primary", name: "host_nick", label: "Компьютер хоста", online: true, files: [{ id: "file", ep: 1, preparedVersion: "version", preparedBytes: 100 }] };
const data = { selected: host.id, active: host.id, hosts: [host] };
beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());
function render(props: Partial<React.ComponentProps<typeof RoomDownloadSource>> = {}) {
  return renderToStaticMarkup(createElement(RoomDownloadSource, { room: "room", data, ep: 1, loading: false, error: false, retry() {}, canControl: false, serverAvailable: false, children: createElement("p", null, "Подключите домашний компьютер"), ...props }));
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
it("keeps loading, errors and a room waiting for a desktop distinct", () => {
  expect(render({ data: undefined, loading: true })).toContain("Получаем источник комнаты");
  expect(render({ data: undefined, error: true })).toContain("Повторить проверку источника");
  const html = render({ data: { selected: null, active: null, hosts: [] } });
  expect(html).toContain("Ожидаем выбора хоста"); expect(html).not.toMatch(/Серверн|<select/);
});
it("renders the host picker in the source panel and offers server media only when available", () => {
  const html = render({ canControl: true, data: { ...data, selected: null, active: null } });
  expect(html).not.toContain("<select"); expect(html).toContain('id="watch-room-host"'); expect(html).toContain("Выбрать компьютер"); expect(html).not.toMatch(/Серверн/);
  expect(render({ canControl: true, serverAvailable: true, data: { ...data, selected:null, active:null } })).toContain("Серверная библиотека");
});

it("opens the download controls immediately for the host, without a second picker or download prompt", () => {
  const html = render({ ownHost:true, canControl:true, children:createElement("p", null, "Очередь серий") });
  expect(html).toContain("Очередь серий");
  expect(html).not.toMatch(/Мои загрузки|Хост серии|Скачать на своё устройство|<select/);
});
