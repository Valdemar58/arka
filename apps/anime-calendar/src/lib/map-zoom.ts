type Viewport = { k: number; x: number; y: number };

/** Normalized map coordinates. Toolbar zoom keeps the centre fixed, wheel zoom keeps the cursor fixed. */
export function zoomAt(view: Viewport, k: number, x = 0.5, y = 0.5): Viewport {
  const ratio = k / view.k;
  return { k, x: x - (x - view.x) * ratio, y: y - (y - view.y) * ratio };
}
