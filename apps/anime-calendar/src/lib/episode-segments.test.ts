import { expect, it } from "vitest";
import { markTime, parseMarkTime, readMarks } from "./episode-segments";

it("round-trips timestamps in the editor and accepts a decimal comma", () => {
  for (const t of [0, 0.007, 10, 59.999, 60, 120.044, 1326.04]) {
    expect(parseMarkTime(markTime(t))).toBeCloseTo(t, 3);
  }
  expect(parseMarkTime("01:00,456")).toBeCloseTo(60.456);
  for (const input of ["", "-01:00", "00:60", "00:05x"]) expect(parseMarkTime(input)).toBeNaN();
});

it("accepts only bounded, non-overlapping public metadata from a peer", () => {
  const op = { kind:"op", source:"audio", confidence:"medium", start:15, end:105 };
  const ed = { ...op, kind:"ed", start:115, end:205 };
  expect(readMarks([{ ...op, fingerprint:"private" }, ed], 210)).toEqual([op, ed]);
  for (const bad of [[op, op], [ed, op], [op, { ...ed, start:100 }], [{ ...op, end:Infinity }],
    [{ ...op, start:-1 }], [{ ...op, source:"peer" }], [{ ...op, confidence:"sure" }]]) {
    expect(readMarks(bad, 210)).toEqual([]);
  }
  expect(readMarks([ed], 200)).toEqual([]);
});
