import { describe, expect, it } from "vitest";
import { zoomAt } from "./map-zoom";

describe("zoomAt", () => {
  it("keeps the centre at the centre for toolbar zoom", () => {
    const view = { x: 0, y: 0, k: 1 };
    const close = zoomAt(view, 2);
    expect(close).toEqual({ x: -0.5, y: -0.5, k: 2 });
    expect(zoomAt(close, 1)).toEqual(view);
  });

  it("keeps a point under the pointer after panning", () => {
    const view = { x: -0.24, y: -0.17, k: 1.6 };
    const next = zoomAt(view, 2.4, 0.1, 0.82);
    expect((0.1 - next.x) / next.k).toBeCloseTo((0.1 - view.x) / view.k);
    expect((0.82 - next.y) / next.k).toBeCloseTo((0.82 - view.y) / view.k);
  });
});
