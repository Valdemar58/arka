import { createFile } from "mp4box";
import { expect, it } from "vitest";
import { seekPlaybackTracks } from "./desktop-media-source";

it("seeks the played tracks at the video keyframe even when a chapter starts at zero", () => {
  const parser = createFile();
  const addTrack = (type: "avc1" | "mp4a" | "wvtt", samples: [number, number, number][]) => {
    const id = parser.addTrack({ type, timescale: 1 });
    for (const [time, offset, duration] of samples) {
      const sample = parser.addSample(id, new Uint8Array([0]), { cts: time, dts: time, offset, duration, is_sync: true })!;
      sample.alreadyRead = 0;
    }
    return id;
  };
  const video = addTrack("avc1", [[0, 100, 40], [40, 1000, 20], [60, 2000, 6], [66, 3000, 6]]);
  const audio = addTrack("mp4a", [[0, 101, 40], [40, 990, 20], [60, 1990, 3], [63, 2250, 9]]);
  addTrack("wvtt", [[0, 80, 72]]);
  expect(parser.seek(63, true).time).toBe(0);
  expect(seekPlaybackTracks(parser, 63, video, audio)).toBe(1990);
  expect(seekPlaybackTracks(parser, 41, video, audio)).toBe(990);
  expect(seekPlaybackTracks(parser, 63, video)).toBe(2000);
});
