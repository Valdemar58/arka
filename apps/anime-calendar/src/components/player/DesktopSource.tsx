"use client";
import { api } from "@/lib/client";
import { DeviceIcon, DeviceMenu } from "../DeviceSelector";
import { ErrorBox } from "../ui";
import { useState } from "react";
export type DesktopSources = { selected: string | null; active: string | null; release?: string | null; relayEnabled?: boolean; hosts: { id: string; userId?: number; name: string; label: string; online: boolean; files: { id: string; ep: number; preparedVersion: string; preparedBytes: number }[] }[] };
export function DesktopSource({ room, ep, data, serverAvailable, refresh }: { room: string; ep: number; data?: DesktopSources; serverAvailable: boolean; refresh: () => void }) {
  const [error, setError] = useState<unknown>(null), [busy, setBusy] = useState(false);
  async function select(device: string | null) {
    setBusy(true); setError(null);
    try { await api("/api/desktop/stream", { method: "POST", json: { action: "select", room, device } }); refresh(); }
    catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <DeviceMenu buttonId="watch-room-host" label="Хост серии" name={data?.hosts.find(h => h.id === data.selected)?.label ?? (data?.selected ? "Хост недоступен" : "Выбрать компьютер")}
      status="Хост серии" online={Boolean(data?.hosts.find(h => h.id === data.selected)?.online)} busy={busy || !data}>
      {close => <>
        {data?.hosts.map(h => <button key={h.id} type="button" aria-pressed={h.id === data.selected}
          disabled={!h.online || !h.files.some(f => f.ep === ep)} title={h.label}
          className="flex h-12 w-full min-w-0 items-center gap-2 rounded-md px-2.5 text-left hover:bg-gray-800 disabled:opacity-50 aria-pressed:bg-gray-800"
          onClick={() => { close(); if (h.id !== data.selected) void select(h.id); }}>
          <DeviceIcon online={h.online}/><span className="min-w-0"><span className="block truncate text-sm font-medium">{h.label}</span>
          <span className="block truncate text-xs text-gray-400">{h.name} · {!h.online ? "Не в сети" : h.files.some(f => f.ep === ep) ? "В сети" : "Серия не готова"}</span></span>
        </button>)}
        {data?.selected && <button type="button" className="w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-gray-800" onClick={() => { close(); void select(null); }}>{serverAvailable ? "Серверная библиотека" : "Отключить хост"}</button>}
      </>}
    </DeviceMenu>
    {data?.active && data.active !== data.selected && <p className="text-xs text-gray-300">Передаёт {data.hosts.find(h => h.id === data.active)?.label || "запасной хост"} · та же версия файла</p>}
    {data && !data.hosts.length && <p className="text-xs text-gray-400">Компьютеры для этой комнаты пока недоступны.</p>}
    {error ? <ErrorBox error={error} /> : null}
  </div>;
}
