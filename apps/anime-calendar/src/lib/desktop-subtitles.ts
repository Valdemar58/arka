import { srtToVtt, type PlaySub } from "./player";

export const localIndex = 999999;
export const maxSubtitleBytes = 4 * 1024 * 1024;

export function parseTracks(raw: unknown): PlaySub[] {
  if (!Array.isArray(raw) || raw.length > 80) throw Error("Некорректный список субтитров");
  const seen = new Set<number>();
  return raw.map(t => {
    if (!t || !Number.isSafeInteger(t.index) || t.index < 0 || t.index >= localIndex || seen.has(t.index) ||
      !["srt","vtt","ass"].includes(t.format) || typeof t.label !== "string" || t.label.length > 180) {
      throw Error("Некорректная дорожка");
    }
    seen.add(t.index);
    return { index:t.index, lang:typeof t.lang === "string" ? t.lang.slice(0,12) : null, label:t.label, title:null,
      signs:!!t.signs, forced:!!t.signs, external:!!t.external, torrent:!!t.external,
      codec:t.format, ass:t.format === "ass", url:"" };
  }).sort((a,b)=>Number(b.lang==="rus" && !b.signs)-Number(a.lang==="rus" && !a.signs));
}

// Never use a peer-provided URL. Text lives in a short-lived URL owned by this player.
export function subtitleBlob(data: Uint8Array, format: string): Blob {
  if (!data.length || data.length > maxSubtitleBytes) throw Error("Допустимый размер файла до 4 МБ");
  let text: string;
  try { text = new TextDecoder("utf-8",{fatal:true}).decode(data); }
  catch { text = new TextDecoder("windows-1251").decode(data); }
  const ass = format === "ass" || format === "ssa";
  if (text.includes("\0") || !(ass ? /^Dialogue:/im : /\d:\d\d[.,]\d+\s+-->/).test(text)) throw Error("Не удалось прочитать реплики");
  return new Blob([format === "srt" ? srtToVtt(text) : text],{type:ass ? "text/x-ssa" : "text/vtt"});
}

export function receiveSubtitles(channel: RTCDataChannel, list: (tracks: PlaySub[])=>void,
  complete: (index:number, data:Uint8Array)=>void, fail: (index?:number)=>void) {
  let pending: { index:number; bytes:Uint8Array; offset:number } | undefined;
  channel.binaryType = "arraybuffer";
  channel.onmessage = ({ data }) => {
    try {
      if (typeof data === "string" && data.length <= 64000) {
        const message = JSON.parse(data);
        if (message.error) { pending = undefined; fail(message.index); return; }
        if (message.tracks) { list(parseTracks(message.tracks)); return; }
        const {index,bytes} = message;
        if (!Number.isSafeInteger(index) || index < 0 || index >= localIndex ||
            !Number.isSafeInteger(bytes) || bytes < 1 || bytes > maxSubtitleBytes) throw Error();
        pending = { index, bytes:new Uint8Array(bytes), offset:0 };
        return;
      }
      if (!pending || !(data instanceof ArrayBuffer) || !data.byteLength || data.byteLength > 16384) throw Error();
      pending.bytes.set(new Uint8Array(data),pending.offset);
      pending.offset += data.byteLength;
      if (pending.offset === pending.bytes.length) {
        const {index, bytes} = pending;
        pending = undefined;
        complete(index, bytes);
      }
    } catch { pending = undefined; fail(); }
  };
}
