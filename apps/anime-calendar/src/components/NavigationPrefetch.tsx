"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { animeFirstOptions, desktopDownloadOptions, episodeStatusOptions, groupPlanOptions, sharedListOptions, watchRoomsOptions } from "@/lib/client";
import type { SharedListSummary } from "@/lib/types";
import { allowsPrefetch } from "@/lib/prefetch-network";
import { useDeviceSelection } from "./DeviceSelector";

const INTENT_DELAY = 120;
const legacyRoom = process.env.NEXT_PUBLIC_GROUP_PLANNING_UI === "0";
type Destination =
  | { kind: "room" | "title"; id: number }
  | { kind: "watch"; id: number; device?: string; invites: boolean }
  | { kind: "downloads"; device: string };

function destination(url: URL, selected: string | undefined, available: Set<string>): Destination | null {
  const explicit = url.searchParams.get("device");
  if (url.pathname === "/downloads") {
    const device = explicit ?? selected;
    return device && available.has(device) ? { kind: "downloads", device } : null;
  }
  const room = /^\/groups\/(\d+)$/.exec(url.pathname);
  const anime = /^\/anime\/(\d+)(\/watch\/\d+)?$/.exec(url.pathname);
  const id = Number((room ?? anime)?.[1]);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  if (room) return url.searchParams.has("view") ? null : { kind: "room", id };
  if (!anime?.[2]) return { kind: "title", id };
  const device = explicit && available.has(explicit) ? explicit : undefined;
  return { kind: "watch", id, device, invites: !explicit && !url.searchParams.has("room") };
}

function warm(client: QueryClient, target: Destination) {
  switch (target.kind) {
    case "room": {
      const membership = client.getQueryData<SharedListSummary[]>(["shared-lists"])?.find(room => room.id === target.id)?.role;
      return Promise.all([
        client.prefetchQuery({ ...sharedListOptions(target.id, legacyRoom ? false : "summary", true), retry: false }),
        ...(membership === "invited" ? [] : [client.prefetchQuery({ ...groupPlanOptions(target.id, !legacyRoom, true), retry: false })]),
      ]);
    }
    case "title":
      return client.prefetchQuery({ ...animeFirstOptions(target.id, true), retry: false });
    case "watch":
      return Promise.all([
        client.prefetchQuery({ ...animeFirstOptions(target.id, true), retry: false }),
        client.prefetchQuery({ ...episodeStatusOptions(target.id, true), retry: false }),
        ...(target.device ? [client.prefetchQuery({ ...desktopDownloadOptions(target.device, true, target.id), retry: false })] : []),
        ...(target.invites ? [client.prefetchQuery({ ...watchRoomsOptions(target.id, true), retry: false })] : []),
      ]);
    case "downloads":
      return client.prefetchQuery({ ...desktopDownloadOptions(target.device, true), retry: false });
  }
}

function linkAt(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLAnchorElement>("a[href]") : null;
}

/** Covers all entry points to these pages, including search results and portal menus. */
export function NavigationPrefetch() {
  const client = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const devices = useDeviceSelection();
  const selected = devices?.selected?.id;
  const deviceData = devices?.devices.data;

  useEffect(() => {
    const available = new Set(deviceData?.filter(device => !device.revoked).map(device => device.id));
    let active: ReturnType<typeof warm> | undefined;
    let intent: { link: HTMLAnchorElement; mode: "pointer" | "focus"; timer: number } | undefined;

    function clear() {
      if (intent) window.clearTimeout(intent.timer);
      intent = undefined;
    }

    function schedule(link: HTMLAnchorElement, mode: "pointer" | "focus") {
      if (intent?.link === link) return;
      clear();
      if (link.hasAttribute("download") || (link.target && link.target !== "_self") || !allowsPrefetch()) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || (url.pathname === pathname && url.search === window.location.search)) return;
      const target = destination(url, selected, available);
      if (!target) return;
      const timer = window.setTimeout(async () => {
        // Keep only the newest intent while another target is already being fetched.
        if (active) await active;
        if (intent?.timer !== timer || !link.isConnected || link.href !== url.href || !allowsPrefetch()) return;
        router.prefetch(url.pathname + url.search);
        const request = warm(client, target);
        active = request;
        try { await request; } finally { if (active === request) active = undefined; }
      }, INTENT_DELAY);
      intent = { link, mode, timer };
    }

    function enter(event: PointerEvent) {
      if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
      const link = linkAt(event.target);
      if (link && linkAt(event.relatedTarget) !== link) schedule(link, "pointer");
    }
    function leave(event: PointerEvent) {
      if (intent?.mode === "pointer" && linkAt(event.target) === intent.link && linkAt(event.relatedTarget) !== intent.link) clear();
    }
    function focus(event: FocusEvent) {
      const link = linkAt(event.target);
      if (link && event.target instanceof Element && event.target.matches(":focus-visible")) schedule(link, "focus");
    }
    function blur(event: FocusEvent) {
      if (intent?.mode === "focus" && linkAt(event.target) === intent.link && linkAt(event.relatedTarget) !== intent.link) clear();
    }
    document.addEventListener("pointerover", enter, true);
    document.addEventListener("pointerout", leave, true);
    document.addEventListener("focusin", focus, true);
    document.addEventListener("focusout", blur, true);
    return () => {
      clear();
      document.removeEventListener("pointerover", enter, true);
      document.removeEventListener("pointerout", leave, true);
      document.removeEventListener("focusin", focus, true);
      document.removeEventListener("focusout", blur, true);
    };
  }, [client, router, pathname, selected, deviceData]);
  return null;
}
