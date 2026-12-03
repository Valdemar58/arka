"use client";

import { useEffect, useState } from "react";
import { desktopBridge, type DesktopUpdateBranch, type DesktopUpdateSettings } from "./CurrentDesktopDevice";
import { ErrorBox } from "./ui";

export function DesktopUpdatesCard() {
  const [settings, setSettings] = useState<DesktopUpdateSettings | null>(null);
  const [state, setState] = useState<"loading" | "web" | "legacy" | "ready">("loading");
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) { setState("web"); return; }
    if (!bridge.updateSettings || !bridge.setUpdateBranch) { setState("legacy"); return; }
    let active = true;
    void bridge.updateSettings().then(result => {
      if (active) { setSettings(result); setState("ready"); }
    }).catch(error => {
      if (active) { setError(error); setState("ready"); }
    });
    return () => { active = false; };
  }, []);

  async function change(branch: DesktopUpdateBranch) {
    const setBranch = desktopBridge()?.setUpdateBranch;
    if (!setBranch || saving) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try { setSettings(await setBranch(branch)); setSaved(true); }
    catch (error) { setError(error); }
    finally { setSaving(false); }
  }

  return <div className="space-y-3 text-sm">
    {state === "loading" && <p className="text-gray-400" role="status">Загружаем настройки…</p>}
    {state === "web" && <p className="text-gray-400">Версия и ветка обновлений доступны в desktop-приложении.</p>}
    {state === "legacy" && <p className="text-gray-400">В этой версии ветку можно изменить в меню desktop-приложения.</p>}
    {settings && <>
      <p className="text-gray-300">Версия приложения <span className="ml-1 font-medium tabular-nums text-gray-100">{settings.version}</span></p>
      <label className="flex flex-wrap items-center gap-3 text-gray-300">
        <span>Ветка обновлений</span>
        <select value={settings.branch} disabled={saving} onChange={event => void change(event.target.value as DesktopUpdateBranch)}
          className="min-h-9 w-full rounded-lg bg-gray-900 px-3 text-gray-100 ring-1 ring-gray-700 focus-visible:outline-2 focus-visible:outline-accent-300 sm:w-auto">
          <option value="stable">Стабильная</option>
          <option value="preview">Экспериментальная</option>
        </select>
      </label>
      <p className="text-gray-400" role="status">{saved ? "Ветка сохранена. Проверим обновления при следующем запуске." : "Обновления проверяются при запуске."}</p>
    </>}
    {error ? <ErrorBox error={error} /> : null}
  </div>;
}
