"use client";
import { ArrowsPointingOutIcon, PlayIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import { videoEmbed, youtubeError } from "@/lib/video-embed";
import { youtubeApi } from "@/lib/youtube-api";
import { imgSrc } from "@/lib/img";
import type { AnimeVideo } from "@/lib/types";
import { cx } from "./ui";

const KINDS: { kind: AnimeVideo["kind"]; label: string }[] = [
  { kind: "op", label: "Опенинги" },
  { kind: "ed", label: "Эндинги" },
  { kind: "pv", label: "Трейлеры" },
  { kind: "op_ed_clip", label: "Клипы" },
  { kind: "character_trailer", label: "Персонажи" },
  { kind: "episode_preview", label: "Превью серий" },
  { kind: "other", label: "Другое" },
];

// «OP2» после «OP1», «10» после «9»
const byName = (a: AnimeVideo, b: AnimeVideo) => (a.name ?? "").localeCompare(b.name ?? "", "ru", { numeric: true });

/** Опенинги, эндинги и трейлеры: вкладки по видам, плеер — во всплывающем окне. */
export function Videos({ videos }: { videos: AnimeVideo[] }) {
  const tabs = KINDS.map((k) => ({ ...k, items: videos.filter((v) => v.kind === k.kind).sort(byName) })).filter((t) => t.items.length);
  const [tab, setTab] = useState(tabs[0]?.kind);
  const [playing, setPlaying] = useState<AnimeVideo | null>(null);
  if (!tabs.length) return null;
  const current = tabs.find((t) => t.kind === tab) ?? tabs[0];

  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">Видео</h2>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button key={t.kind} onClick={() => setTab(t.kind)}
            className={cx("rounded-full px-3 py-1 text-sm transition",
              t.kind === current.kind ? "bg-indigo-600 text-white" : "bg-gray-800 text-gray-300 hover:bg-gray-700")}>
            {t.label} <span className="opacity-60">{t.items.length}</span>
          </button>
        ))}
      </div>
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {current.items.map((v) => (
          <button key={v.player} onClick={() => setPlaying(v)} className="group w-56 shrink-0 text-left">
            <div className="relative aspect-video overflow-hidden rounded-lg bg-gray-800 ring-1 ring-gray-700 transition group-hover:ring-indigo-400">
              {v.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imgSrc(v.image, "card")} alt="" loading="lazy" className="h-full w-full object-cover" />
              )}
              <span className="absolute inset-0 flex items-center justify-center bg-black/20 transition group-hover:bg-black/40">
                <PlayIcon className="h-10 w-10 text-white/90 drop-shadow" />
              </span>
            </div>
            <p className="mt-1.5 line-clamp-2 text-sm text-gray-300">{v.name || current.label}</p>
          </button>
        ))}
      </div>
      {playing && <Player video={playing} onClose={() => setPlaying(null)} />}
    </section>
  );
}

function Player({ video, onClose }: { video: AnimeVideo; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("Подключаем видео…");
  const [fullscreen, setFullscreen] = useState(false);
  useBodyScrollLock(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.fullscreenElement) onClose(); };
    const changed = () => setFullscreen(document.fullscreenElement === panel.current);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", changed);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", changed); };
  }, [onClose]);
  useEffect(() => {
    const container = mount.current;
    if (!container) return;
    let cancelled = false;
    let player: { destroy: () => void } | undefined;
    setError(null); setStatus("Подключаем видео…");
    const timer = setTimeout(() => { if (!cancelled) { setError("Видеосервис не отвечает. Проверьте сеть или откройте ролик на сайте."); setStatus(""); } }, 25000);
    const ready = () => { if (!cancelled) { clearTimeout(timer); setStatus(""); } };
    const fail = (message: string) => { if (!cancelled) { clearTimeout(timer); setError(message); setStatus(""); } };
    try {
      const embed = videoEmbed(video.player, window.location.origin);
      const frame = document.createElement("iframe");
      frame.title = video.name ?? "Видео";
      frame.className = "h-full w-full border-0";
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen = true;
      frame.onerror = () => fail("Не удалось загрузить видеоплеер. Проверьте сеть или откройте ролик на сайте.");
      if (!embed.youtube) frame.onload = ready;
      frame.src = embed.src;
      container.appendChild(frame);
      if (embed.youtube) void youtubeApi().then(api => {
        if (cancelled) return;
        player = new api.Player(frame, { events: {
          onReady: ready,
          onError: event => fail(youtubeError(event.data)),
          onStateChange: event => { if (event.data === 1) ready(); },
          onAutoplayBlocked: () => { if (!cancelled) { clearTimeout(timer); setStatus("Нажмите Play в плеере, чтобы начать просмотр."); } },
        } });
      }).catch(e => fail(e instanceof Error ? e.message : "Не удалось подключить YouTube."));
    } catch (e) { fail(e instanceof Error ? e.message : "Не удалось открыть видео."); }
    return () => { cancelled = true; clearTimeout(timer); player?.destroy(); container.replaceChildren(); };
  }, [video.player, video.name, attempt]);
  const toggleFullscreen = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await panel.current?.requestFullscreen(); }
    catch { setError("Не удалось включить полный экран. Попробуйте открыть ролик на сайте."); }
  };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={video.name ?? "Видео"} className="fixed inset-0 z-60 flex items-center justify-center bg-black/90 p-3 sm:p-4" onClick={onClose}>
      <div ref={panel} className="trailer-panel w-full max-w-5xl rounded-xl bg-gray-950 p-3" onClick={e => e.stopPropagation()}>
        <div className="mb-3 space-y-2 text-sm text-gray-300">
          <div className="flex items-center gap-3"><span className="min-w-0 flex-1 truncate">{video.name}</span>
            <button onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 rounded-lg hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300" aria-label="Закрыть"><XMarkIcon className="h-5 w-5" /></button>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={() => void toggleFullscreen()} className="inline-flex min-h-9 items-center [@media(pointer:coarse)]:min-h-11 gap-1.5 rounded-lg px-2 hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300"><ArrowsPointingOutIcon className="h-4 w-4" />{fullscreen ? "Выйти из полного экрана" : "На весь экран"}</button>
            <a href={video.url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center [@media(pointer:coarse)]:min-h-11 text-accent-300 hover:text-accent-200">Открыть на сайте</a>
          </div>
        </div>
        <div ref={mount} className="trailer-frame aspect-video min-h-[200px] w-full bg-black" />
        {status && <p className="mt-3 text-sm text-gray-400" role="status">{status}</p>}
        {error && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm"><p role="alert" className="min-w-0 flex-1 text-warning-200">{error}</p><button type="button" onClick={() => setAttempt(n => n + 1)} className="min-h-9 [@media(pointer:coarse)]:min-h-11 rounded-lg bg-gray-800 px-3 text-gray-100 hover:bg-gray-700">Повторить</button></div>}
      </div>
    </div>, document.body,
  );
}
