"use client";

import { useEffect, type RefObject } from "react";

export function usePlayerScrollSnap(stage: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const header = document.querySelector(".app-header");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inputAt = -Infinity;
    let snapped = false;

    function markInput() { inputAt = performance.now(); }
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey ||
          (e.target instanceof Element && e.target.closest("input,textarea,select,button,[contenteditable=true]"))) return;
      if (["ArrowDown","ArrowUp","PageDown","PageUp","Home","End"," "].includes(e.key)) markInput();
    }
    function playerOffset() {
      const top = stage.current?.getBoundingClientRect().top;
      return top === undefined ? Infinity : top - Math.max(0, header?.getBoundingClientRect().bottom ?? 0) - 8;
    }
    function onScroll() {
      clearTimeout(timer);
      const distance = Math.abs(playerOffset());
      const range = Math.min(80, window.innerHeight * 0.12);
      if (distance > range) snapped = false;
      if (snapped || distance > range || performance.now() - inputAt > 700) return;
      timer = setTimeout(() => {
        const offset = playerOffset();
        if (reducedMotion.matches || document.fullscreenElement || window.scrollY <= 0 ||
            Math.abs(offset) < 3 || Math.abs(offset) > range) return;
        // A subsequent deliberate scroll can leave the anchor even with small wheel steps.
        snapped = true;
        inputAt = -Infinity;
        window.scrollBy({top:offset,behavior:"smooth"});
      }, 140);
    }

    window.addEventListener("wheel",markInput,{passive:true});
    window.addEventListener("touchmove",markInput,{passive:true});
    window.addEventListener("keydown",onKey);
    window.addEventListener("scroll",onScroll,{passive:true});
    return () => {
      clearTimeout(timer);
      window.removeEventListener("wheel",markInput);
      window.removeEventListener("touchmove",markInput);
      window.removeEventListener("keydown",onKey);
      window.removeEventListener("scroll",onScroll);
    };
  }, [stage]);
}
