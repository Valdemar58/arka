"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { activeTitleSection } from "@/lib/title-section";

export type TitleSection = { id: string; label: string };

/** A table of contents, not tabs: every section stays in the document. */
export function TitleSections({ sections }: { sections: TitleSection[] }) {
  const [active, setActive] = useState(sections[0]?.id);
  const nav = useRef<HTMLElement>(null);
  const requested = useRef<string | null>(null);
  const key = sections.map(s => s.id).join("|");
  useEffect(() => {
    const ids = key.split("|");
    const nodes = ids.map(id => document.getElementById(id)).filter((n): n is HTMLElement => !!n);
    let frame = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let realign = false;
    if (requested.current && !ids.includes(requested.current)) requested.current = null;

    const update = () => {
      frame = 0;
      if (requested.current) {
        setActive(requested.current);
        return;
      }
      const atBottom = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      const anchor = (parseFloat(getComputedStyle(nodes[0] ?? document.documentElement).scrollMarginTop) || 160) + 1;
      const positions = nodes.map(n => ({ id: n.id, top: n.getBoundingClientRect().top }));
      const current = activeTitleSection(positions, anchor, atBottom);
      if (current) setActive(current);
      // A stale section hash would override the browser's scroll restoration
      // when returning from the player after scrolling back up to Watch.
      const hash = location.hash.slice(1);
      if (ids.includes(hash) && (hash !== current || positions[0]?.top > anchor)) {
        history.replaceState(null, "", location.pathname + location.search);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
      if (!realign) return;
      clearTimeout(settle);
      settle = setTimeout(() => {
        realign = false;
        if (requested.current) document.getElementById(requested.current)?.scrollIntoView({ block: "start", behavior: "instant" });
      }, 160);
    };
    // Only user input releases an explicit section. Reflow can move scrollY
    // before ResizeObserver fires, especially when the facts move below the feed.
    const interrupt = (event: Event) => {
      // Pinning the app sidebar resizes the feed without leaving this section.
      if (event.target instanceof Element && event.target.closest("aside.fixed")) return;
      if (event instanceof KeyboardEvent && !["Tab", "ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) return;
      requested.current = null;
      realign = false;
      clearTimeout(settle);
      schedule();
    };
    const reflow = () => {
      realign = Boolean(requested.current);
      schedule();
    };
    const hash = () => {
      let id: string;
      try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
      requested.current = ids.includes(id) ? id : null;
      reflow();
    };
    if (!window.scrollY) hash();
    window.addEventListener("wheel", interrupt, { passive: true });
    window.addEventListener("pointerdown", interrupt, { passive: true });
    window.addEventListener("keydown", interrupt);
    window.addEventListener("hashchange", hash);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", reflow);
    const resize = new ResizeObserver(reflow);
    resize.observe(document.documentElement);
    nodes.forEach(node => resize.observe(node));
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      window.removeEventListener("wheel", interrupt);
      window.removeEventListener("pointerdown", interrupt);
      window.removeEventListener("keydown", interrupt);
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", reflow);
      resize.disconnect();
    };
  }, [key]);
  useEffect(() => {
    const element = nav.current;
    const link = element?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!element || !link) return;
    const reveal = () => {
      if (getComputedStyle(element).display !== "flex") return;
      const { left, width } = link.getBoundingClientRect();
      const center = element.getBoundingClientRect().left + element.clientWidth / 2;
      element.scrollBy({ left: left + width / 2 - center,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(element);
    return () => observer.disconnect();
  }, [active, key]);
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
        requested.current = section.id;
        setActive(section.id);
        history.replaceState(null, "", `#${section.id}`);
        node.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
        node.focus({ preventScroll: true });
      }}>{section.label}</a>)}
  </nav>;
}
