"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, ChevronDownIcon, ComputerDesktopIcon } from "@heroicons/react/24/outline";
import { api } from "@/lib/client";
import { desktopBridge, useCurrentDesktop } from "./CurrentDesktopDevice";
import { cx, Skel } from "./ui";

export type DownloadDevice = { id: string; label: string; online: boolean; platform: string; revoked: number };
const devicesKey = ["desktop-devices"];

function useSelection(userId?: number) {
  const current = useCurrentDesktop();
  const devices = useQuery({ queryKey: devicesKey, queryFn: () => api<DownloadDevice[]>("/api/desktop/devices"), enabled: !!userId, refetchInterval: 5000 });
  const key = userId ? `home-theater-download-target:${userId}` : "";
  const [choice, setChoice] = useState<{ key: string; id: string }>();
  const available = devices.data?.filter(device => !device.revoked) ?? [];
  useEffect(() => {
    if (key) setChoice({ key, id: sessionStorage.getItem(key) ?? "" });
  }, [key]);
  function choose(id: string) {
    if (!key || !available.some(device => device.id === id)) return;
    sessionStorage.setItem(key, id);
    setChoice({ key, id });
  }
  const localId = current.data?.active ? current.data.id : null;
  const explicit = choice?.key === key ? available.find(device => device.id === choice?.id) : undefined;
  const selected = explicit ?? (current.desktop ? available.find(device => device.id === localId) : available.length === 1 ? available[0] : undefined);
  return { current, devices, available, selected, localId, choose };
}

const Selection = createContext<ReturnType<typeof useSelection> | null>(null);

export function DeviceSelectionProvider({ userId, children }: { userId?: number; children: ReactNode }) {
  const selection = useSelection(userId);
  return <Selection.Provider value={selection}>{children}</Selection.Provider>;
}

export function useDeviceSelection() {
  return useContext(Selection);
}

export function DeviceIcon({ online }: { online: boolean }) {
  return <span aria-hidden="true" className={cx("relative grid size-6 shrink-0 place-items-center", online ? "text-emerald-300" : "text-gray-400")}>
    <ComputerDesktopIcon className="size-5"/>
    <span className={cx("absolute right-0 bottom-0 size-2 rounded-full ring-2 ring-gray-900", online ? "bg-emerald-300" : "border border-gray-400 bg-gray-900")}/>
  </span>;
}

type Props = { sidebar?: boolean; labelClass?: string; inline?: boolean; onOpenChange?: (open: boolean) => void; onManageDevices?: () => void; busy?: boolean; loading?: boolean };

export function DeviceMenu({ name, status, online, label, buttonId, sidebar, labelClass, inline, onOpenChange, busy, loading, children }: Props & {
  name: string; status: string; online: boolean; label: string; buttonId?: string; children: (close: () => void) => ReactNode;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{left:number;top:number;maxHeight:number}>();

  function show(next: boolean) {
    setOpen(next);
    onOpenChange?.(next);
  }
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => { onOpenChangeRef.current = onOpenChange; }, [onOpenChange]);
  useEffect(() => {
    if (!open) return;
    const trigger = anchor.current;
    function place() {
      if (!trigger || !panel.current || inline) return;
      const bounds = trigger.getBoundingClientRect();
      const width = Math.min(280, window.innerWidth - 16);
      const height = panel.current.scrollHeight;
      const above = sidebar || bounds.bottom + height + 12 > window.innerHeight;
      const left = sidebar ? bounds.right + 8 : bounds.right - width;
      const top = above ? Math.min(bounds.bottom, window.innerHeight - 8) - height : bounds.bottom + 5;
      setPosition({ left: Math.max(8, Math.min(left, window.innerWidth - width - 8)), top: Math.max(8, top), maxHeight: Math.max(100, window.innerHeight - Math.max(8, top) - 8) });
    }
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !trigger?.contains(event.target) && !panel.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      trigger?.focus();
    }
    place();
    const frame = requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"],button')?.focus({ preventScroll: true }));
    const observer = new ResizeObserver(place);
    if (trigger) observer.observe(trigger);
    if (panel.current) observer.observe(panel.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape, true);
      onOpenChangeRef.current?.(false);
    };
  }, [open, inline, sidebar]);

  const content = open ? <div ref={panel} id={id} role="group" aria-label={label}
    className={cx("rounded-xl border border-gray-700 bg-gray-900 p-1.5 shadow-xl", inline ? "mt-2" : "fixed z-[80] w-[280px] max-w-[calc(100vw-16px)] overflow-y-auto")}
    style={inline ? undefined : position ?? {visibility:"hidden"}}>
    <p className="px-2.5 py-1.5 text-xs font-medium text-gray-300">{label}</p>
    {children(() => { show(false); anchor.current?.focus(); })}
  </div> : null;

  return <>
    <button ref={anchor} id={buttonId} type="button" disabled={busy || loading} onClick={() => show(!open)}
      aria-controls={open ? id : undefined} aria-expanded={open} aria-label={buttonId ? label : loading ? "Загружаем устройства" : status ? `${name} · ${status}. Выбрать устройство` : name} title={loading ? undefined : status ? `${name} · ${status}` : name}
      className={cx("flex h-11 min-w-0 items-center gap-2 overflow-hidden rounded-lg border border-gray-700 bg-gray-800/50 px-2.5 text-left hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-50", sidebar ? "w-full shrink-0" : "w-[200px] max-w-full")}>
      <DeviceIcon online={online}/>
      <span className={cx("min-w-0 flex-1",labelClass)}>{loading ? <>
        <span className="flex h-5 items-center"><Skel className="h-3 w-24"/></span><span className="flex h-4 items-center"><Skel className="h-2.5 w-12"/></span>
      </> : <><span className="block truncate text-sm font-medium">{name}</span>{status && <span className="block truncate text-xs text-gray-400">{status}</span>}</>}</span>
      <ChevronDownIcon className={cx("size-3.5 shrink-0 text-gray-400",labelClass)} aria-hidden="true"/>
    </button>
    {content && (inline ? content : createPortal(content, document.body))}
  </>;
}

export function DeviceSelector({ sidebar, labelClass, inline, onOpenChange, onManageDevices, busy, loading }: Props) {
  const selection = useDeviceSelection();
  const qc = useQueryClient();
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  if (!selection) return null;
  const { current, devices, available, selected, localId, choose } = selection;
  const binding = current.data;
  const needsBinding = current.desktop && binding && !binding.active;
  const name = selected?.label ?? (current.desktop ? binding?.label ?? "Этот компьютер" : "Выбрать устройство");
  const status = selected ? selected.online ? "В сети" : "Не в сети"
    : needsBinding ? binding.status === "other-account" ? "Другой аккаунт" : "Не привязано" : current.desktop && current.isPending ? "Проверяем подключение…" : "";
  return <DeviceMenu {...{ sidebar, labelClass, inline, busy, loading, name, status }}
    onOpenChange={open => { setError(""); onOpenChange?.(open); }}
    label="Устройство для загрузок" online={selected?.online === true || (!selected && binding?.active === true && binding.online === true)}>
    {close => <>
    {devices.isError && <p role="status" className="px-2.5 py-2 text-sm text-amber-300">Не удалось загрузить список устройств.</p>}
    {available.map(device => <button key={device.id} type="button" aria-pressed={selected?.id === device.id} title={device.label}
      onClick={() => { choose(device.id); close(); }}
      className="flex h-12 w-full min-w-0 items-center gap-2 rounded-md px-2.5 text-left hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-accent-300 aria-pressed:bg-gray-800">
      <DeviceIcon online={device.online}/>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{device.label}</span><span className="block truncate text-xs text-gray-400">{device.id === localId ? "Этот компьютер" : device.platform === "win32" ? "Windows" : "Linux"} · {device.online ? "В сети" : "Не в сети"}</span></span>
      <span className="grid size-4 shrink-0 place-items-center text-accent-300">{selected?.id === device.id && <CheckIcon className="size-4" aria-hidden="true"/>}</span>
    </button>)}
    {needsBinding && binding.status !== "other-account" && <button type="button" disabled={connecting} className="w-full rounded-md px-2.5 py-2 text-left text-sm text-accent-300 hover:bg-gray-800 disabled:opacity-50" onClick={async () => {
      setConnecting(true);
      setError("");
      try {
        await desktopBridge()!.linkDevice();
        await Promise.all([qc.invalidateQueries({queryKey:["current-desktop-device"]}),qc.invalidateQueries({queryKey:devicesKey}),qc.invalidateQueries({queryKey:["devices"]}),qc.invalidateQueries({queryKey:["home"]})]);
      } catch (reason) { setError((reason as Error).message); }
      finally { setConnecting(false); }
    }}>{connecting ? "Подключаем…" : "Подключить этот компьютер"}</button>}
    {!available.length && !needsBinding && !devices.isError && <p className="px-2.5 py-2 text-sm text-gray-400">{devices.isFetching ? "Загружаем устройства…" : "Пока нет подключённых устройств."}</p>}
    <Link href="/settings#devices" onClick={() => { close(); onManageDevices?.(); }} className="block rounded-md px-2.5 py-2 text-sm text-gray-300 hover:bg-gray-800">Мои устройства</Link>
    {error && <p role="alert" className="break-words px-2.5 py-2 text-xs text-amber-300">{error}</p>}
    </>}
  </DeviceMenu>;
}
