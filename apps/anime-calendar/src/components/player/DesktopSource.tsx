"use client";
import { api } from "@/lib/client";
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
    <label className="block space-y-1 text-sm"><span className="text-gray-400">Хост серии</span>
      <select id="watch-room-host" aria-label="Хост серии" className="form-field w-full min-w-0 p-2 text-sm" disabled={busy || !data} value={data?.selected || ""} onChange={e => void select(e.target.value || null)}>
        <option value="">{serverAvailable ? "Серверная библиотека" : data?.selected ? "Отключить хост" : "Выберите компьютер"}</option>
        {data?.hosts.map(h => <option key={h.id} value={h.id} disabled={!h.online || !h.files.some(f => f.ep === ep)}>{h.name} · {h.label}{!h.online ? " · офлайн" : !h.files.some(f => f.ep === ep) ? " · серия не готова" : ""}</option>)}
        {data?.selected && !data.hosts.some(h => h.id === data.selected) && <option value={data.selected}>Хост недоступен</option>}
      </select>
    </label>
    {data?.active && data.active !== data.selected && <p className="text-xs text-gray-300">Передаёт {data.hosts.find(h => h.id === data.active)?.label || "запасной хост"} · та же версия файла</p>}
    {data && !data.hosts.length && <p className="text-xs text-gray-400">Компьютеры для этой комнаты пока недоступны.</p>}
    {error ? <ErrorBox error={error} /> : null}
  </div>;
}
