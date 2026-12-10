import type { DesktopRangeReader, RangeTrace } from "./desktop-transport";
import { createFile, MP4BoxBuffer } from "mp4box";
import { ROOM_REFILL_SECONDS } from "./media-readiness";

type Source = typeof MediaSource;

/** Only the tracks attached to SourceBuffers participate in the playback seek.
 * A chapter spanning the requested time may live at byte zero of the media. */
export function seekPlaybackTracks(parser: ReturnType<typeof createFile>, time: number, videoId: number, audioId?: number) {
  const video = parser.seekTrack(time, true, parser.getTrackById(videoId));
  const audio = audioId === undefined ? undefined : parser.seekTrack(video.time, true, parser.getTrackById(audioId));
  return parser.stream.getEndFilePositionAfter(Math.min(video.offset, audio?.offset ?? video.offset));
}

function ahead(ranges: TimeRanges, at: number) {
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= at + 0.05 && ranges.end(i) > at) return ranges.end(i) - at;
  }
  return 0;
}

/** WebKit may route <video src> outside the controlling service worker.
 * Read the prepared MP4 over the same RTC channel and remux it locally, without re-encoding. */
export function attachDesktopMedia(
  video: HTMLVideoElement, SourceClass: Source, read: DesktopRangeReader, bytes: number,
  start: number, duration: number, onError: (reason: Error) => void,
) {
  if (!Number.isSafeInteger(bytes) || bytes <= 0) throw Error("Хост не сообщил размер видео");
  const source = new SourceClass();
  const url = URL.createObjectURL(source);
  const previousRemoteSetting = video.disableRemotePlayback;
  const controller = new AbortController();
  const { signal } = controller;
  const parser = createFile();
  let videoId: number, audioId: number | undefined;
  const tracks = new Map<number, SourceBuffer>();
  const fragments: { track: number; data: ArrayBuffer }[] = [];
  let offset = 0, target = start, ready = false, seek: number | undefined, finished = false;
  let busy = false, failure: Error | undefined;
  let firstRange = true;
  let timeout: ReturnType<typeof setTimeout>;
  const fail = (error: unknown) => {
    if (signal.aborted) return;
    controller.abort();
    onError(error instanceof Error ? error : Error("Не удалось открыть поток с устройства"));
  };
  parser.onError = () => { failure = Error("Не удалось разобрать MP4 с устройства"); };
  parser.onReady = info => {
    if (!info.videoTracks.length) throw Error("В подготовленном файле нет видеодорожки");
    videoId = info.videoTracks[0].id;
    audioId = info.audioTracks[0]?.id;
    for (const track of [info.videoTracks[0], info.audioTracks[0]].filter(Boolean)) {
      const type = (track.video ? "video" : "audio") + '/mp4; codecs="' + track.codec + '"';
      if (!SourceClass.isTypeSupported(type)) throw Error("Браузер не поддерживает кодек " + track.codec);
      tracks.set(track.id, source.addSourceBuffer(type));
      parser.setSegmentOptions(track.id, null, { nbSamples: 24, rapAlignement: false });
    }
    for (const init of parser.initializeSegmentation("per-track")) fragments.push({ track: init.id, data: init.buffer });
    source.duration = Number.isFinite(duration) && duration > 0 ? duration : info.duration / info.timescale;
    ready = true;
  };
  parser.onSegment = (track, _, data, next) => {
    fragments.push({ track, data });
    parser.releaseUsedSamples(track, next);
  };

  function update(buffer: SourceBuffer, change: () => void) {
    signal.throwIfAborted();
    return new Promise<void>((resolve, reject) => {
      const done = () => finish();
      const error = () => finish(Error("Не удалось добавить фрагмент видео"));
      function finish(reason?: Error) {
        buffer.removeEventListener("updateend", done);
        buffer.removeEventListener("error", error);
        signal.removeEventListener("abort", error);
        if (reason) reject(reason); else resolve();
      }
      buffer.addEventListener("updateend", done);
      buffer.addEventListener("error", error);
      signal.addEventListener("abort", error, { once: true });
      try { change(); } catch (e) { finish(e as Error); }
    });
  }
  async function drain() {
    while (fragments.length && !signal.aborted) {
      const { track, data } = fragments.shift()!;
      const buffer = tracks.get(track)!;
      await update(buffer, () => buffer.appendBuffer(data));
    }
  }
  function wake() {
    if (busy || signal.aborted || source.readyState === "closed") return;
    clearTimeout(timeout);
    busy = true;
    void pump().catch(fail).finally(() => {
      busy = false;
      if (!signal.aborted && seek !== undefined) wake();
    });
  }
  async function pump() {
    while (!signal.aborted) {
      if (ready && seek !== undefined) {
        target = seek; seek = undefined; finished = false;
        parser.stop();
        // A distant backwards seek leaves disconnected future ranges on mobile.
        // Discard them so a later seek cannot resume an unrelated read position.
        for (const buffer of tracks.values()) {
          if (buffer.buffered.length && buffer.buffered.end(buffer.buffered.length - 1) > target) {
            await update(buffer, () => buffer.remove(target, Infinity));
          }
        }
        if (signal.aborted || seek !== undefined) continue;
        // Start audio at the video keyframe as well, so that both tracks cover the seek.
        offset = seekPlaybackTracks(parser, target, videoId, audioId);
        firstRange = true;
        parser.start();
        await drain();
        if (signal.aborted) return;
      }
      if (finished) return;
      const at = video.readyState ? video.currentTime : target;
      const buffered = ahead(video.buffered, at);
      if (ready && (buffered >= 24 ||
        ("streaming" in source && !source.streaming && buffered >= ROOM_REFILL_SECONDS + 2))) {
        timeout = setTimeout(wake, 500);
        return;
      }
      if (ready) for (const buffer of tracks.values()) {
        if (buffer.buffered.length && at - buffer.buffered.start(0) > 30) {
          await update(buffer, () => buffer.remove(0, at - 15));
        }
      }
      if (signal.aborted || seek !== undefined) continue;
      // Keep seeks responsive, then amortize mobile RTT across larger sequential reads.
      // The desktop protocol permits up to 1 MiB per request.
      const block = !ready || firstRange ? 256 : buffered < 3 ? 512 : 1024;
      const count = Math.min(block * 1024, bytes - offset);
      if (count <= 0) {
        if (!ready) throw Error("В файле отсутствуют данные о дорожках MP4");
        parser.flush();
        await drain();
        if (signal.aborted || seek !== undefined) continue;
        if (source.readyState === "open") source.endOfStream();
        finished = true;
        return;
      }
      let trace: RangeTrace | undefined;
      const chunk = await read(offset, count, signal, r => { trace = r; });
      if (signal.aborted || seek !== undefined) continue;
      if (chunk.byteLength !== count) throw Error("Хост вернул неполный фрагмент видео");
      const wasReady = ready;
      firstRange = false;
      const next = parser.appendBuffer(MP4BoxBuffer.fromArrayBuffer(chunk, offset));
      if (trace) { trace.parseEnd = Date.now(); trace.fragments = fragments.length; }
      if (failure) throw failure;
      offset = Number.isSafeInteger(next) && next > offset ? next : offset + count;
      await drain();
      if (trace) trace.delivered = Date.now(); // Parsed and all emitted fragments appended.
      if (!wasReady && ready && !signal.aborted) {
        seek = target;
        if (target > 0) video.currentTime = target;
      }
    }
  }

  const reposition = () => {
    if (!ready || signal.aborted || ahead(video.buffered, video.currentTime) > 0) return;
    seek = video.currentTime;
    wake();
  };
  // ManagedMediaSource requires either an AirPlay fallback or remote playback disabled.
  video.disableRemotePlayback = true;
  source.addEventListener("sourceopen", wake, { signal });
  source.addEventListener("startstreaming", wake, { signal });
  video.addEventListener("seeking", reposition, { signal });
  video.addEventListener("error", () => fail(Error("Не удалось декодировать видео с устройства")), { signal });
  video.src = url;
  return () => {
    controller.abort(); clearTimeout(timeout); parser.stop();
    if (video.src === url) { video.removeAttribute("src"); video.load(); }
    video.disableRemotePlayback = previousRemoteSetting;
    URL.revokeObjectURL(url);
  };
}
