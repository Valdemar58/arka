"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function useListSearch() {
  const params = useSearchParams();
  const pathname = usePathname();
  const search = params.get("q") ?? "";
  const [query, setQuery] = useState(search.trim());
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 240);
    return () => clearTimeout(timer);
  }, [search]);
  function change(patch: Record<string, string | null>) {
    const next = new URLSearchParams(location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    window.history.replaceState(null, "", pathname + (next.size ? `?${next}` : "") + location.hash);
  }
  return { params, search, query, change };
}

export function useListScroll(key: string, pages: number, hasMore: boolean, busy: boolean, load: () => void) {
  const slot = "home-theater:list-return:" + key;
  const savedHere = useRef(false);
  useEffect(() => {
    const capture = (event: MouseEvent) => {
      if (!pages || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest("a[data-list-title]");
      if (!link || link.getAttribute("target") === "_blank") return;
      savedHere.current = true;
      try { sessionStorage.setItem(slot, JSON.stringify({ y: window.scrollY, pages })); } catch {}
    };
    document.addEventListener("click", capture);
    return () => document.removeEventListener("click", capture);
  }, [slot, pages]);

  useEffect(() => {
    if (!pages || busy) return;
    let saved: { y: number; pages: number } | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(slot) ?? "null"); } catch {}
    if (!saved) return;
    if (pages < saved.pages && hasMore) { load(); return; }
    if (savedHere.current) return;
    let next = 0;
    const frame = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => {
        try { sessionStorage.removeItem(slot); } catch {}
        window.scrollTo({ top: saved.y, behavior: "instant" });
      });
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(next); };
  }, [slot, pages, busy, hasMore, load]);
}
