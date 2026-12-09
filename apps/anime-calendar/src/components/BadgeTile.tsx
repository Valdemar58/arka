"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { achievementDef, describe, GROUP_SHAPE, progressToNext, TIER_NAMES, type AchievementProgress, type Tier } from "@/lib/achievements";
import { achievementXp } from "@/lib/profile-rpg";
import { AchievementBadge, METAL } from "./AchievementBadge";
import { cx } from "./ui";

// Значок награды с подписью и подробной подсказкой при наведении: уровень, что дальше, прогресс,
// опыт с этой награды, пороги всех уровней и дата получения.

const GROUP_LABEL = { genre: "Жанры", habit: "Привычки зрителя", social: "С друзьями", event: "Сезонное событие" } as const;

export function BadgeTile({ a, hours, size = 56, label = true, className }: {
  a: AchievementProgress; hours: number; size?: number; label?: boolean; className?: string;
}) {
  const tipId = useId();
  const tip = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = tip.current;
    const tile = el?.parentElement;
    if (!open || !el || !tile) return;
    const position = () => {
      const rect = tile.getBoundingClientRect();
      const width = el.offsetWidth;
      const left = Math.max(12, Math.min(rect.left + (rect.width - width) / 2, document.documentElement.clientWidth - width - 12));
      el.style.setProperty("--badge-left", `${left - rect.left}px`);
      el.dataset.above = String(rect.bottom + el.offsetHeight + 8 > window.innerHeight && rect.top > el.offsetHeight + 80);
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(tile.closest("main") ?? document.documentElement);
    observer.observe(el);
    window.addEventListener("scroll", position, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", position);
    };
  }, [open]);
  const def = achievementDef(a.id);
  if (!def) return null;
  const { next, ratio } = progressToNext(a.value, def.thresholds);
  const xp = achievementXp(a, hours);
  return (
    <div tabIndex={0} aria-describedby={open ? tipId : undefined}
      onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
      className={cx("group relative flex w-20 flex-col items-center gap-1.5 rounded-lg text-center focus-visible:outline-2 focus-visible:outline-accent-300", className)}>
      <span className="transition duration-200 group-hover:-translate-y-0.5 group-hover:drop-shadow-[0_6px_14px_rgba(0,0,0,0.5)]">
        <AchievementBadge icon={def.icon} tier={a.tier} shape={GROUP_SHAPE[def.group]} size={size} progress={ratio} />
      </span>
      {label && <span className="text-[11px] leading-tight text-gray-300">{def.name}</span>}

      <div ref={tip} id={tipId} role="tooltip" hidden={!open}
        className="mobile-tooltip pointer-events-none absolute z-30 w-64 rounded-xl bg-gray-900/97 p-3 text-left shadow-2xl ring-1 ring-gray-700 md:left-[var(--badge-left)] md:top-[calc(100%+0.5rem)] md:data-[above=true]:top-auto md:data-[above=true]:bottom-[calc(100%+0.5rem)]">
        <p className="text-[10px] uppercase tracking-wider text-gray-500">{GROUP_LABEL[def.group]}</p>
        <p className="font-semibold">{def.name}
          <span className="ml-1.5 text-xs font-medium" style={{ color: METAL[a.tier].ink }}>{a.tier ? TIER_NAMES[a.tier] : "не получена"}</span>
        </p>
        <p className="mt-1 text-xs text-gray-300">{next ? `Дальше: ${describe(def, next)}` : `${describe(def, def.thresholds[3])} — высший уровень`}</p>
        {next && (
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-700">
              <div className="h-full rounded-full" style={{ width: `${ratio * 100}%`, background: `linear-gradient(90deg, ${METAL[(a.tier + 1) as Tier].to}, ${METAL[(a.tier + 1) as Tier].from})` }} />
            </div>
            <span className="text-[11px] tabular-nums text-gray-400">{a.value} / {next}</span>
          </div>
        )}
        <div className="mt-2 flex gap-1">
          {def.thresholds.map((t, i) => (
            <span key={i} className={cx("flex-1 rounded px-1 py-0.5 text-center text-[10px] tabular-nums", a.tier > i ? "text-gray-900" : "bg-gray-800 text-gray-500")}
              style={a.tier > i ? { background: `linear-gradient(135deg, ${METAL[(i + 1) as Tier].from}, ${METAL[(i + 1) as Tier].to})` } : undefined}>
              {t}
            </span>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-gray-400">
          Опыт: <b className="text-warning-200">{xp}</b>{a.id === "hours" && " — 10 за каждый час, растёт и после платины"}
          {a.earnedAt && a.tier > 0 && <span className="text-gray-500"> · получено {new Date(a.earnedAt * 1000).toLocaleDateString("ru-RU")}</span>}
        </p>
      </div>
    </div>
  );
}
