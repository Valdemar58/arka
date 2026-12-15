import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { promisify } from "node:util";
import WebTorrent from "webtorrent";
import MemoryStore from "memory-chunk-store";
import parseTorrent from "parse-torrent";
import { inspectTorrent } from "./downloads.mjs";
import { resolveMagnet } from "./magnet.mjs";
import { atomicWrite } from "./atomic-file.mjs";

const require = createRequire(import.meta.url);
const execute = promisify(execFile);
const binary = p => p.replace("app.asar", "app.asar.unpacked");
const maxBytes = 4 * 1024 * 1024;
const supported = /\.(ass|ssa|srt|vtt)$/i;
const signs = /signs?|надпис|forced|вывеск/i;
const languages = { rus:"Русский", jpn:"Японский", eng:"Английский", fre:"Французский", fra:"Французский",
  spa:"Испанский", por:"Португальский", ger:"Немецкий", deu:"Немецкий", ita:"Итальянский", ara:"Арабский" };

export function embeddedTracks(streams) {
  return streams.filter(s => ["ass","ssa","subrip","webvtt","mov_text","text"].includes(s.codec_name))
    .slice(0, 64).map(s => {
      const lang = s.tags?.language || null;
      const title = s.tags?.title?.trim().slice(0, 90);
      const language = languages[lang] || (lang === "und" ? null : lang);
      const label = [language, title && !(lang === "rus" && /^(russian|русский)$/i.test(title)) && title]
        .filter(Boolean).join(" / ") || "Дорожка " + s.index;
      return { index:s.index, label, lang, signs:Boolean(s.disposition?.forced || signs.test(title || "")),
        format:/^ass|^ssa/.test(s.codec_name) ? "ass" : "vtt" };
    });
}

async function probe(file, signal) {
  const {stdout} = await execute(binary(require("ffprobe-static").path), [
    "-v","error","-select_streams","s","-show_entries","stream=index,codec_name:stream_tags=language,title:stream_disposition=forced",
    "-of","json",file.path,
  ], { windowsHide:true, timeout:30000, signal });
  return embeddedTracks(JSON.parse(stdout).streams || []);
}

export function subtitleFiles(files, ep) {
  return files.filter(f => supported.test(f.path) && f.bytes > 0 && f.bytes <= maxBytes)
    .map(f => ({ index:f.index, name:f.path, episode:f.episode, bytes:f.bytes }))
    .sort((a,b) => Number(b.episode === ep) - Number(a.episode === ep) || a.name.localeCompare(b.name, "ru"));
}

// An isolated, deselected torrent. Only the chosen text file's pieces enter memory.
// Boundary pieces can contain adjacent bytes. Never materialize the video on disk.
export async function fetchSubtitle(bytes, index, signal, options = {}) {
  const {files} = await inspectTorrent(bytes);
  const target = subtitleFiles(files).find(f => f.index === index);
  const {pieceLength} = await parseTorrent(bytes);
  if (!target || !Number.isSafeInteger(pieceLength) || pieceLength > 16 * 1024 * 1024) throw Error("Недопустимый файл субтитров");
  signal.throwIfAborted();
  const client = new WebTorrent({ utp:false, natUpnp:false, natPmp:false, lsd:false, webSeeds:false, maxConns:12, ...options.client });
  try {
    return await new Promise((resolve, reject) => {
      const fail = () => reject(Error("Не удалось получить субтитры от участников раздачи"));
      signal.addEventListener("abort", fail, { once:true });
      client.on("error", fail);
      const torrent = client.add(bytes, { deselect:true, store:MemoryStore, storeCacheSlots:0 });
      torrent.on("error", fail);
      torrent.once("ready", () => {
        const file = torrent.files[index];
        if (!file || file.length !== target.bytes) return fail();
        file.arrayBuffer().then(buffer => resolve(Buffer.from(buffer)), fail);
      });
      options.onTorrent?.(torrent);
    });
  } finally { await new Promise(resolve => client.destroy(resolve)); }
}

export function decodeSubtitle(bytes, format) {
  if (!bytes.length || bytes.length > maxBytes) throw Error("Размер субтитров превышает допустимый");
  let text;
  try { text = new TextDecoder("utf-8",{fatal:true}).decode(bytes); }
  catch { text = new TextDecoder("windows-1251").decode(bytes); }
  if (text.includes("\0") || Buffer.byteLength(text) > maxBytes ||
    !(format === "ass" ? /^Dialogue:/im : /\d:\d\d[.,]\d+\s+-->/).test(text)) throw Error("Файл не содержит реплик");
  return text;
}

export class Subtitles {
  constructor(directory, request, download = fetchSubtitle) {
    this.directory = join(directory,"subtitles");
    this.request = request;
    this.download = download;
    this.controller = new AbortController();
    this.tracks = new Map();
    this.revisions = new Map();
    this.pending = null;
  }
  stop() { this.controller.abort(); this.pending = null; }
  path(file) {
    if (!/^sha256:[a-f0-9]{64}$/.test(file.version)) throw Error("Нет хэша серии");
    return join(this.directory,file.version.slice(7));
  }
  async imported(file) {
    try { return JSON.parse(await readFile(join(this.path(file),"tracks.json"), "utf8")); }
    catch (e) { if (e.code === "ENOENT") return []; throw e; }
  }
  async list(file) {
    if (!this.tracks.has(file.version)) {
      this.tracks.set(file.version, probe(file,this.controller.signal).catch(e => { this.tracks.delete(file.version); throw e; }));
    }
    const tracks = await this.tracks.get(file.version);
    const external = (await this.imported(file)).map(({hash,...t}) => t);
    return [...external,...tracks];
  }
  async read(file, index) {
    const track = (await this.list(file)).find(t => t.index === index);
    if (!track) throw Error("Дорожка не найдена");
    const dir = this.path(file);
    const path = join(dir, String(track.index) + ".txt");
    try { return await readFile(path,"utf8"); }
    catch (e) { if (track.external || e.code !== "ENOENT") throw e; }
    const {stdout} = await execute(binary(require("ffmpeg-static")), [
      "-nostdin","-v","error","-i",file.path,"-map","0:" + index,"-f",track.format === "ass" ? "ass" : "webvtt","pipe:1",
    ], {windowsHide:true,timeout:60000,maxBuffer:maxBytes,encoding:"buffer",signal:this.controller.signal});
    const text = decodeSubtitle(stdout,track.format);
    await mkdir(dir,{recursive:true});
    await atomicWrite(path,text);
    return text;
  }
  // The trusted application frame of the host alone may initiate downloads.
  async manage(file, action, jobs) {
    const signal = AbortSignal.any([this.controller.signal,AbortSignal.timeout(90000)]);
    const own = jobs.find(j => j.selected.some(s => s.libraryId === file.id));
    if (action.kind === "status") return { current:Boolean(own) };
    if (action.kind === "search") {
      const data = await this.request({query:String(action.query).slice(0,150)},signal);
      return { results:data.releases.map(({id,title,subtitles,seeders}) => ({id,title,subtitles,seeders})) };
    }
    if (this.busy) throw Error("Дождитесь загрузки субтитров");
    this.busy = true;
    try {
      if (action.kind === "files") {
        const result = action.id === "current" && own ? {torrent:own.torrent} :
          await this.request({action:"torrent",id:String(action.id)},signal);
        const bytes = result.magnet ? await resolveMagnet(result.magnet,{signal}) : Buffer.from(result.torrent,"base64");
        const {files} = await inspectTorrent(bytes);
        const choices = subtitleFiles(files,file.ep);
        const key = randomUUID();
        this.pending = {version:file.version,key,bytes,choices};
        return {key, choices};
      }
      const pending = this.pending;
      if (action.kind !== "add" || !pending || pending.key !== action.key || pending.version !== file.version) throw Error("Выберите раздачу заново");
      const item = pending.choices.find(t=>t.index===action.index);
      if (!item) throw Error("Выберите файл субтитров");
      const data = await this.download(pending.bytes,item.index,signal);
      const format = /\.(ass|ssa)$/i.test(item.name) ? "ass" : /\.srt$/i.test(item.name) ? "srt" : "vtt";
      const text = decodeSubtitle(data,format);
      const hash = createHash("sha256").update(text).digest("hex");
      const tracks = await this.imported(file);
      const known = tracks.find(t=>t.hash===hash);
      if (known) return {index:known.index};
      if (tracks.length >= 16) throw Error("Для серии уже добавлено 16 переводов");
      const index = 100000 + tracks.length;
      const label = item.name.split("/").slice(-2).join(" / ").slice(-150);
      const lang = /(?:\bru(?:s|ssian)?\b|русск)/i.test(item.name) ? "rus" : null;
      tracks.push({index,label,format,lang,hash,external:true,signs:signs.test(label)});
      signal.throwIfAborted();
      const dir = this.path(file);
      await mkdir(dir,{recursive:true});
      await atomicWrite(join(dir,index + ".txt"),text);
      await atomicWrite(join(dir,"tracks.json"),JSON.stringify(tracks));
      this.revisions.set(file.version,tracks.length);
      return {index};
    } finally { this.busy = false; }
  }
}
