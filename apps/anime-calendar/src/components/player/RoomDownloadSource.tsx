"use client";
import { useState, type ReactNode } from "react";
import { ComputerDesktopIcon } from "@heroicons/react/24/outline";
import { Button } from "../ui";
import { PersonPreview } from "../PersonPreview";
import type { DesktopSources } from "./DesktopSource";

/** Room media is independent from the viewer's own device or download library. */
export function RoomDownloadSource({ data, ep, loading, error, retry, canControl, manage, children }: { data?: DesktopSources; ep: number; loading: boolean; error: boolean; retry: () => void; canControl: boolean; manage: () => void; children: ReactNode }) {
  const [personal, setPersonal] = useState(false);
  const host = data?.hosts.find(h => h.id === (data.active || data.selected));
  const available = host?.online && host.files.some(f => f.ep === ep);
  return <section className="min-w-0 space-y-4" aria-label="Источник совместного просмотра">
    <div className="space-y-3 rounded-xl bg-gray-800/40 p-4">
      <div className="flex items-start gap-3"><ComputerDesktopIcon className="mt-0.5 h-5 w-5 shrink-0 text-gray-400"/><div className="min-w-0 space-y-1"><h3 className="text-sm font-semibold">Источник комнаты</h3>
        <p role="status" className="break-words text-sm text-gray-200">{loading && !data ? "Получаем источник комнаты…" : error && !data ? "Не удалось получить источник комнаты" : data?.selected ? available ? host!.label : "Ожидаем доступный хост" : data ? "Серверный источник" : "Источник пока не определён"}</p>
        {host && data?.selected && <p className="break-words text-xs text-gray-400">{host.userId ? <PersonPreview user={{ id: host.userId, name: host.name }} /> : host.name}{!available ? ` · ${host.label}` : ""}</p>}
      </div></div>
      <p className="text-xs leading-relaxed text-gray-400">{data?.selected ? available ? `Хост предоставляет серию ${ep}. Своё приложение и скачивание зрителю не нужны.` : "Ожидаем хост или доступную копию серии. Подключать личный компьютер для просмотра не требуется." : "Участники используют общий источник комнаты. Личные загрузки не обязательны."}</p>
      {error && <div className="space-y-2"><p className="text-xs text-amber-300">Не удалось обновить сведения об источнике.</p><Button size="sm" onClick={retry}>Повторить проверку источника</Button></div>}
      {canControl && <Button size="sm" variant="ghost" onClick={manage}>Управление источником комнаты</Button>}
    </div>
    <button type="button" aria-expanded={personal} onClick={() => setPersonal(v => !v)} className="min-h-9 rounded-lg px-2 text-left text-xs text-gray-400 transition hover:bg-gray-800 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-accent-300">{personal ? "Скрыть личные загрузки" : "Скачать на своё устройство"}</button>
    {personal && children}
  </section>;
}
