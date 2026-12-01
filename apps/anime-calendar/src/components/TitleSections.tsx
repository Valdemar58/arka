"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { activeTitleSection } from "@/lib/title-section";

export type TitleSection = { id: string; label: string };

/** A table of contents, not tabs: every section stays in the document. */
export function TitleSections({ sections }: { sections: TitleSection[] }) {
  const [active, setActive] = useState(sections[0]?.id);
  const nav = useRef<HTMLElement>(null);
  const requested = useRef<{ id: string; settledY?: number } | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = sections.map(s => s.id).join("|");
  useEffect(() => {
    const ids = key.split("|");
    let frame = 0;
    if (requested.current && !ids.includes(requested.current.id)) requested.current = null;
    const update = () => {
      frame = 0;
      const nodes = ids.map(id => document.getElementById(id)).filter((n): n is HTMLElement => !!n);
      const intent = requested.current;
      if (intent && (intent.settledY === undefined || Math.abs(window.scrollY - intent.settledY) < 2)) { setActive(intent.id); return; }
      requested.current = null;
      const atBottom = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      const current = activeTitleSection(nodes.map(n => ({ id: n.id, top: n.getBoundingClientRect().top })), (parseFloat(getComputedStyle(nodes[0] ?? document.documentElement).scrollMarginTop) || 160) + 1, atBottom);
      if (current) setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
      if (settle.current) clearTimeout(settle.current);
      settle.current = setTimeout(() => { if (requested.current) requested.current.settledY = window.scrollY; }, 160);
    };
    const interrupt = (event: Event) => {
      if (event instanceof KeyboardEvent && !["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) return;
      requested.current = null; schedule();
    };
    const hash = () => { let id: string; try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; } if (ids.includes(id)) requested.current = { id }; schedule(); };
    window.addEventListener("wheel", interrupt, { passive: true });
    window.addEventListener("touchstart", interrupt, { passive: true });
    window.addEventListener("keydown", interrupt);
    window.addEventListener("hashchange", hash);
    hash();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(document.documentElement);
    ids.forEach(id => { const node = document.getElementById(id); if (node) resize.observe(node); });
    update();
    return () => { cancelAnimationFrame(frame); if (settle.current) clearTimeout(settle.current); window.removeEventListener("wheel", interrupt); window.removeEventListener("touchstart", interrupt); window.removeEventListener("keydown", interrupt); window.removeEventListener("hashchange", hash); resize.disconnect(); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); };
  }, [key]);
  useEffect(() => {
    const element = nav.current;
    const link = element?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!element || !link || window.innerWidth >= 1024) return;
    element.scrollTo({ left: link.offsetLeft - element.offsetLeft - (element.clientWidth - link.offsetWidth) / 2,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [active]);
  const selected = Math.max(0, sections.findIndex(s => s.id === active));
  return <nav ref={nav} aria-label="Разделы тайтла" className="title-drum" style={{ "--active-section": selected, "--section-count": sections.length } as CSSProperties}>
    <span className="title-drum-rail" aria-hidden="true"><span /></span>
    {sections.map((section, index) => <a key={section.id} href={`#${section.id}`}
      aria-current={active === section.id ? "location" : undefined}
      style={{ "--drum-y": `${index * 44 - selected * 12}px`, "--drum-angle": `${-(index - selected) * 9}deg`, "--drum-scale": Math.max(.9, 1 - Math.abs(index - selected) * .035), "--drum-opacity": Math.max(.6, 1 - Math.abs(index - selected) * .1) } as CSSProperties}
      onClick={event => {
        const node = document.getElementById(section.id);
        if (!node) return;
        event.preventDefault();
        requested.current = { id: section.id };
        if (settle.current) clearTimeout(settle.current);
        settle.current = setTimeout(() => { if (requested.current) requested.current.settledY = window.scrollY; }, 160);
        setActive(section.id);
        history.replaceState(null, "", `#${section.id}`);
        node.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
        node.focus({ preventScroll: true });
      }}>{section.label}</a>)}
  </nav>;
}
