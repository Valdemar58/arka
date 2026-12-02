"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownTrayIcon, ChevronLeftIcon, FolderIcon } from "@heroicons/react/24/outline";
import { Button, cx } from "./ui";
import { bytes, type DownloadJob } from "./DownloadInventory";
import { initialTorrentGroup, missingTorrentFolders, numberedFilename, torrentGroups, validTorrentSelection } from "@/lib/torrent-series";

export function TorrentSeriesSelection({ job, busy, start, episodeCount, preferredEpisode }: { job: DownloadJob; busy: boolean; episodeCount?: number; preferredEpisode?: number; start: (selections: { index: number; episode: number }[]) => void }) {
  const groups = useMemo(() => torrentGroups(job.files), [job.files]);
  const extending = job.state !== "selecting";
  const initial = extending ? (groups.find(g => g.files.some(f => f.selected))?.id ?? initialTorrentGroup(groups)) : initialTorrentGroup(groups);
  const [groupId, setGroupId] = useState(initial);
  const group = groups.find(g => g.id === groupId);
  const storageKey = `home-theater:episode-numbers:${job.id}`;
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const overridesRef = useRef(overrides);
  useEffect(() => {
    let restored: Record<number, string> = {};
    try { restored = JSON.parse(localStorage.getItem(storageKey) ?? "{}") ?? {}; } catch { /* storage may be unavailable */ }
    overridesRef.current = restored;
    setOverrides(restored);
  }, [storageKey]);
  function changeNumber(index: number, value: string) {
    const next = { ...overridesRef.current, [index]: value };
    overridesRef.current = next;
    setOverrides(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* allow editing without storage */ }
  }
  function inferredNumber(file: DownloadJob["files"][number], kind?: string) {
    const number = file.episode ?? (!kind ? numberedFilename(file.name) : null)
      ?? (job.files.filter(f => f.video).length === 1 && episodeCount === 1 ? 1 : null);
    return number !== null && number <= (episodeCount ?? 10000) ? String(number) : "";
  }
  const episodes = Object.fromEntries((group?.files ?? []).map(f => [
    f.index, extending && f.selected ? String(f.episode ?? "") : overrides[f.index] ?? inferredNumber(f, group?.kind),
  ]));
  const filesInOrder = [...(group?.files ?? [])].sort((a, b) => Number(episodes[a.index]) - Number(episodes[b.index]) || a.index - b.index);
  function defaultSelection(candidate: typeof group) {
    if (!candidate || candidate.kind || extending) return [];
    if (!preferredEpisode) return candidate.files.map(f => f.index);
    const matches = candidate.files.filter(f => Number(overridesRef.current[f.index] ?? inferredNumber(f, candidate.kind)) === preferredEpisode);
    return matches.length === 1 ? [matches[0].index] : [];
  }
  const [selected, setSelected] = useState<number[]>(() => defaultSelection(group));
  const [confirmed, setConfirmed] = useState(false);
  const anchor = useRef<number | null>(null);
  const drag = useRef<{ anchor: number; baseline: number[]; selecting: boolean } | null>(null);
  const mouseHandled = useRef(false);
  useEffect(() => {
    const cancel = () => { drag.current = null; mouseHandled.current = false; };
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, []);
  useEffect(() => { drag.current = null; mouseHandled.current = false; }, [busy]);
  function range(to: number, from: number, baseline: number[], selecting = true) {
    if (!group || busy) return;
    const a = filesInOrder.findIndex(f => f.index === from), b = filesInOrder.findIndex(f => f.index === to);
    if (a < 0 || b < 0) return;
    const next = new Set(baseline);
    for (const f of filesInOrder.slice(Math.min(a, b), Math.max(a, b) + 1)) {
      if (extending && f.selected) continue;
      if (selecting) next.add(f.index); else next.delete(f.index);
    }
    setSelected(group.files.filter(f => next.has(f.index)).map(f => f.index));
  }
  const selections = selected.filter(index => !extending || !job.files.find(f => f.index === index)?.selected).map(index => ({ index, episode: Number(episodes[index]) }));
  const existing = extending ? job.files.filter(f => f.selected).map(f => ({ index: f.index, episode: f.episode ?? 0 })) : [];
  const valid = selections.length > 0 && validTorrentSelection(job.files, [...existing, ...selections], episodeCount) && (!group?.kind || confirmed);
  const [mappingExpanded, setMappingExpanded] = useState<boolean | null>(null);
  function choose(id: string) {
    const next = groups.find(g => g.id === id);
    setGroupId(id); setConfirmed(false); setMappingExpanded(null);
    anchor.current = null; drag.current = null; mouseHandled.current = false;
    setSelected(defaultSelection(next));
  }
  return <section className="min-w-0 space-y-3" aria-label={`Выбор серий: ${job.releaseName}`}>
    <div className="space-y-1"><h3 className="text-sm font-semibold">Что скачать для «{job.titleName}»</h3><p className="break-words text-xs text-gray-400">{job.releaseName}</p></div>
    {missingTorrentFolders(job.files) ? <p role="status" className="text-sm text-amber-300">В раздаче повторяются имена файлов, но устройство не передало их папки. Обновите desktop, чтобы различать сезоны, или выберите другую раздачу.</p> : !groups.length ? <p className="text-sm text-gray-400">В раздаче нет поддерживаемых видеофайлов. Выберите другую раздачу.</p> : !group ? <>
      <p className="text-sm text-gray-300">В раздаче несколько групп. Выберите сезон или материал для этого тайтла.</p>
      <div className="divide-y divide-gray-700/60">{groups.map(g => <button key={g.id} disabled={busy} onClick={() => choose(g.id)} className="flex w-full min-w-0 items-start gap-3 rounded-lg px-2 py-3 text-left hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-40">
        <FolderIcon className="mt-0.5 h-4 w-4 shrink-0 text-gray-400"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{g.label}</span>{g.directory && <span className="mt-1 block break-all text-xs text-gray-400">{g.directory}</span>}<span className="mt-1 block text-xs text-gray-400">Файлов: {g.files.length} · {bytes(g.files.reduce((n, f) => n + f.bytes, 0))}</span></span>
      </button>)}</div>
    </> : <>
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2">{groups.length > 1 && !extending && <button aria-label="Выбрать другую группу" disabled={busy} onClick={() => choose("")} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-gray-700 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-300"><ChevronLeftIcon className="h-4 w-4"/></button>}<p className="min-w-0 break-words text-sm font-medium">{group.label}</p></div><div className="flex flex-wrap gap-1"><Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected([])}>Сбросить</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(group.files.filter(f => !extending || !f.selected).map(f => f.index))}>Отметить все</Button></div></div>
      {group.directory && <p className="break-all text-xs text-gray-400">{group.directory}</p>}
      <div>
        <button type="button" aria-expanded={mappingExpanded ?? group.files.some(f => !inferredNumber(f, group.kind))}
          onClick={() => setMappingExpanded(!(mappingExpanded ?? group.files.some(f => !inferredNumber(f, group.kind))))}
          className="min-h-9 rounded text-left text-sm text-gray-300 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-300">
          Указать номера серий
        </button>
        {(mappingExpanded ?? group.files.some(f => !inferredNumber(f, group.kind))) && (
          <div className="max-h-64 divide-y divide-gray-700/60 overflow-y-auto">
            {[...group.files].sort((a, b) => a.index - b.index).map(f => (
              <label key={f.index} className="flex min-w-0 items-center gap-3 py-2 text-xs">
                <span className="min-w-0 flex-1 break-all text-gray-300">{f.name}<span className="mt-1 block text-gray-400">{bytes(f.bytes)}</span></span>
                <input aria-label={`Номер серии: ${f.name}`} disabled={busy || (extending && f.selected)}
                  className="w-16 shrink-0 rounded-lg bg-gray-900 px-2 py-2 ring-1 ring-gray-600 focus-visible:outline-2 focus-visible:outline-accent-300"
                  type="number" min={1} max={episodeCount || 10000} placeholder="?" value={episodes[f.index] ?? ""}
                  onChange={e => changeNumber(f.index, e.target.value)} />
              </label>
            ))}
          </div>
        )}
      </div>
      <div className="flex select-none flex-wrap gap-2" aria-label="Серии выбранной группы"
        onPointerMove={e => {
          if (!drag.current || e.pointerType !== "mouse") return;
          if (!(e.buttons & 1)) { drag.current = null; return; }
          const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-torrent-file]");
          if (target && e.currentTarget.contains(target)) range(Number(target.dataset.torrentFile), drag.current.anchor, drag.current.baseline, drag.current.selecting);
        }}
        onPointerUp={e => { drag.current = null; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }}
        onPointerCancel={() => { drag.current = null; mouseHandled.current = false; }}
        onLostPointerCapture={() => { drag.current = null; }}>
        {filesInOrder.map(f => <button key={f.index} type="button" data-torrent-file={f.index} disabled={busy || (extending && f.selected)} aria-label={`${episodes[f.index] ? "Серия " + episodes[f.index] : "Без номера"} · ${f.name}, ${bytes(f.bytes)}`} aria-pressed={selected.includes(f.index)} title={`${f.relativePath || f.name}\n${bytes(f.bytes)}`}
          onPointerDown={e => {
            mouseHandled.current = false;
            if (e.pointerType !== "mouse" || e.button !== 0) return;
            e.preventDefault(); e.currentTarget.focus(); mouseHandled.current = true;
            const from = e.shiftKey && anchor.current !== null ? anchor.current : f.index;
            drag.current = { anchor: from, baseline: [...selected], selecting: e.shiftKey || !selected.includes(f.index) };
            anchor.current = from;
            e.currentTarget.parentElement!.setPointerCapture(e.pointerId);
            range(f.index, from, drag.current.baseline, drag.current.selecting);
          }}
          onClick={e => {
            if (e.detail > 0 && mouseHandled.current) { mouseHandled.current = false; return; }
            if (e.shiftKey && anchor.current !== null) range(f.index, anchor.current, selected);
            else { anchor.current = f.index; setSelected(v => v.includes(f.index) ? v.filter(i => i !== f.index) : [...v, f.index]); }
          }}
          className={cx("min-h-11 min-w-11 rounded-lg px-3 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-40", selected.includes(f.index) ? "tone-accent solid" : "bg-gray-700 text-gray-200 hover:bg-gray-600")}>
          {episodes[f.index] || "?"}
          {extending && f.selected && <span className="block text-xs">{f.error ? "Ошибка" : f.prepareState === "ready" ? "Готова" : f.prepareState === "preparing" ? "Готовится" : f.downloaded >= f.bytes ? "Скачана" : job.state === "paused" ? "Пауза" : f.downloaded > 0 ? `Скачивается · ${Math.floor(100 * f.downloaded / Math.max(1, f.bytes))}%` : "В очереди"}</span>}
        </button>)}
      </div>
      <p className="text-xs tabular-nums text-gray-400">Выбрано {selected.length} · {bytes(group.files.filter(f => selected.includes(f.index)).reduce((n, f) => n + f.bytes, 0))}{episodeCount ? ` · в тайтле ${episodeCount} серий` : ""}</p>
      {selections.length > 0 && !validTorrentSelection(job.files, [...existing, ...selections], episodeCount) && <p role="status" className="text-xs text-amber-300">Проверьте номера: они должны быть уникальными{episodeCount ? ` и от 1 до ${episodeCount}` : ""}. Неизвестные номера укажите вручную.</p>}
      {!!group.kind && <label className="flex items-start gap-2 text-xs text-gray-300"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} className="mt-0.5 accent-accent-400"/><span>Это серии тайтла «{job.titleName}», а не отдельный выпуск или дополнительные материалы.</span></label>}
      {preferredEpisode && <p className="text-xs leading-relaxed text-gray-400">Скачаются и подготовятся только выбранные серии. Текущую можно смотреть после её подготовки — ждать остальные не нужно.</p>}
      <Button disabled={!valid || busy} variant="primary" className="w-full" onClick={() => start(selections)}><ArrowDownTrayIcon className="h-4 w-4 shrink-0"/>{extending ? "Добавить в загрузку" : "Скачать и подготовить"}</Button>
    </>}
  </section>;
}
