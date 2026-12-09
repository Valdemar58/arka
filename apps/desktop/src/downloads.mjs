import WebTorrent from "webtorrent";
import parseTorrent from "parse-torrent";
import { randomUUID } from "node:crypto";
import { readFile, mkdir, statfs, lstat, unlink } from "node:fs/promises";
import path from "node:path";
import { resolveMagnet } from "./magnet.mjs";
import { identifyFile } from "./file-identity.mjs";
import { atomicWrite } from "./atomic-file.mjs";

export function episodeGuess(name) {
  const base = name.replaceAll("\\", "/").split("/").at(-1).replace(/\.[^.]+$/, "");
  const extra = /(?:^|[\s._()[\]-])(?:S\d{1,2})?(?:NCOP|NCED|OP|ED|OAD|OVA|SP|SPECIAL|PV|CM|SAMPLE)(?=$|[\s._()[\]\d-])/i;
  if (extra.test(base)) return null;
  const numbered = base.match(/^(\d{1,3})\.\s+\p{L}/u);
  if (numbered) return Number(numbered[1]) || null;
  const explicit = base.match(/(?:^|[\s._()[\]-])(?:S\d{1,2}[ ._-]*E|EP?(?:ISODE)?[ ._-]*|СЕРИЯ[ ._-]*)(\d{1,4})(?:v\d+)?(?=$|[\s._()[\]-])/iu);
  if (explicit) return Number(explicit[1]) || null;
  const untagged = base
    .replace(/^\[[^\]]+\][ ._-]*/, "")
    .replace(/\[([^\]]*)\]/g, (_, tag) => /^\d{1,3}(?:v\d+)?$/i.test(tag) ? `[${tag}]` : " ")
    .replace(/(?:^|[\s._(])(?:2160|1080|720|576|480)p\b.*$/i, "")
    .trim();
  const match = untagged.match(/(?:^|\s[-–]\s|\[)(\d{1,3})(?:v\d+)?(?!\.\d)(?=$|[\s._()[\]])/i)
    ?? untagged.match(/(?:^|[\s._])(0\d{1,2})(?:v\d+)?[\s._-]*$/i);
  return Number(match?.[1]) || null;
}
export async function inspectTorrent(bytes) {
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new Error("Некорректный размер torrent-файла");
  const info = await parseTorrent(bytes);
  if (!info.infoHash || !info.files?.length || info.files.length > 5000) throw new Error("Раздача не содержит поддерживаемого списка файлов");
  const names = new Set();
  const files = info.files.map((f, index) => {
    const name = f.path.replaceAll("\\", "/");
    if (path.isAbsolute(name) || name.split("/").some(p => !p || p === "." || p === ".." || /[<>:"|?*\x00-\x1f]/.test(p) || /[. ]$/.test(p) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p))) throw new Error("Раздача содержит небезопасное имя файла");
    if (names.has(name.toLowerCase())) throw new Error("В раздаче повторяются имена файлов");
    names.add(name.toLowerCase());
    if (!Number.isSafeInteger(f.length) || f.length < 0) throw new Error("Некорректный размер файла");
    return { index, path: name, name: path.basename(name), bytes: f.length, video: /\.(mkv|mp4|m4v|avi|webm|mov|ts|m2ts)$/i.test(name), episode: episodeGuess(name) };
  });
  return { hash: info.infoHash, name: info.name, files };
}

export class Downloads {
  constructor(directory, library, prepare, options = {}) {
    this.directory = directory; this.library = library; this.prepare = prepare;
    this.jobs = []; this.active = new Map(); this.writes = Promise.resolve(); this.busy = false; this.closed = false;
    this.operations = Promise.resolve();
    for (const name of ["inspect", "start", "extend", "configureRelease", "removeRelease", "resume", "pause", "cancel", "forget", "removeEpisode", "removeLibrary", "close"]) {
      const operation = this[name].bind(this);
      this[name] = (...args) => this.serial(() => operation(...args));
    }
    this.options = options;
  }
  connect() {
    if (this.client) return;
    const { isInUse, validateFolder, ...torrentOptions } = this.options;
    this.client = new WebTorrent({ utp: false, natUpnp: false, natPmp: false, lsd: false, webSeeds: false, maxConns: 30, ...torrentOptions });
    this.client.on("error", () => { for (const j of this.jobs) if (this.active.has(j.id)) { j.state = "error"; j.error = "Ошибка торрент-соединения. Приостановите загрузку и повторите."; } });
  }
  serial(operation) { const result = this.operations.then(operation, operation); this.operations = result.catch(() => {}); return result; }
  async load() {
    await mkdir(this.directory, { recursive: true });
    try { this.jobs = JSON.parse(await readFile(path.join(this.directory, "downloads.json"), "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; }
    for (const job of this.jobs) for (const file of job.files) {
      if (file.video && file.episode == null) file.episode = episodeGuess(file.name);
    }
    // Resume is explicit after a process restart; partial files are verified on resume.
    for (const j of this.jobs) if (["downloading", "verifying", "preparing"].includes(j.state)) j.state = "paused";
    this.timer = setInterval(() => void this.tick().catch(() => {}), 700); this.timer.unref();
  }
  save() {
    const data = JSON.stringify(this.jobs);
    this.writes = this.writes.catch(() => {}).then(async () => {
      await atomicWrite(path.join(this.directory, "downloads.json"), data);
    });
    return this.writes;
  }
  async inspect(base64, title, titleName, releaseName, commandId) {
    const existing = commandId && this.jobs.find(j => j.commandId === commandId);
    if (existing) return this.view(existing);
    if (this.closed) throw new Error("Приложение завершается");
    if (!Number.isSafeInteger(title) || title < 1) throw new Error("Выберите тайтл");
    const metadata = await inspectTorrent(Buffer.from(base64, "base64"));
    const duplicate = this.jobs.find(j => j.hash === metadata.hash && j.state !== "cancelled");
    if (duplicate) {
      if (duplicate.title !== title) throw new Error("Эта раздача уже связана с другим тайтлом. Откройте её в загрузках и проверьте выбранный сезон.");
      return this.view(duplicate);
    }
    if (this.jobs.length >= 100) throw new Error("В списке уже 100 раздач. Уберите завершённые записи.");
    const job = { id: randomUUID(), ...metadata, title, titleName: String(titleName || title).slice(0, 250), releaseName: String(releaseName || metadata.name).slice(0, 500), torrent: base64, state: "selecting", selected: [], autoPrepare: true };
    if (commandId) job.commandId = commandId;
    this.jobs.push(job); await this.save(); return this.view(job);
  }
  async inspectMagnet(uri, title, titleName, releaseName, commandId) {
    const existing = commandId && this.jobs.find(j => j.commandId === commandId);
    if (existing) return this.view(existing);
    if (this.metadataAbort) throw new Error("Уже получаем список файлов. Дождитесь результата или отмените запрос.");
    if (this.closed) throw new Error("Приложение завершается");
    const controller = new AbortController(); this.metadataAbort = controller;
    try {
      const bytes = await resolveMagnet(uri, { signal: controller.signal });
      if (this.closed || controller.signal.aborted) throw new Error("Получение списка файлов отменено");
      return await this.inspect(bytes.toString("base64"), title, titleName, releaseName, commandId);
    } finally { if (this.metadataAbort === controller) this.metadataAbort = null; }
  }
  cancelMetadata() { this.metadataAbort?.abort(); }
  view(j) {
    const t = this.active.get(j.id);
    return { id: j.id, infoHash: j.hash, title: j.title, titleName: j.titleName, releaseName: j.releaseName, state: j.state, error: j.error, folder: j.folder, storageId:j.storageId, autoPrepare: j.autoPrepare, release: j.release, mapping: j.mapping, prefetch: j.prefetch, protected:!!j.protected,
      speed: t?.downloadSpeed || 0, peers: t?.numPeers || 0, files: j.files.map(f => {
        const selection = j.selected.find(s => s.index === f.index), lib = this.library.files.find(l => l.id === selection?.libraryId);
        return { ...f, selected: !!selection, episode: selection?.episode ?? f.episode, downloaded: t?.files[f.index]?.downloaded ?? selection?.downloaded ?? 0, libraryId: lib?.id, preparedBytes:lib?.preparedBytes||0, inUse:!!this.options.isInUse?.(lib?.id), prepareState: lib?.state, prepareProgress: lib?.progress || 0, error: selection?.error || lib?.error };
      }) };
  }
  snapshot() { return this.jobs.map(j => this.view(j)); }
  get(id) { const j = this.jobs.find(j => j.id === id); if (!j) throw new Error("Загрузка не найдена"); return j; }
  async start(id, selections, folder, autoPrepare = true) {
    return this._startConfigured(id, selections, folder, autoPrepare);
  }
  async _startConfigured(id, selections, folder, autoPrepare = true) {
    const j = this.get(id);
    if (j.state !== "selecting") throw new Error("Раздача уже настроена");
    if (!Array.isArray(selections) || !selections.length || selections.length > 500) throw new Error("Выберите от 1 до 500 серий");
    const indices = new Set(), episodes = new Set();
    for (const s of selections) {
      if (!Number.isSafeInteger(s.index) || !j.files[s.index]?.video || !Number.isSafeInteger(s.episode) || s.episode < 1 || s.episode > 10000 || indices.has(s.index) || episodes.has(s.episode)) throw new Error("У каждой выбранной серии должен быть уникальный номер");
      indices.add(s.index); episodes.add(s.episode);
    }
    await mkdir(folder, { recursive: true });
    const disk = await statfs(folder);
    const needed = selections.reduce((n, s) => n + j.files[s.index].bytes, 0);
    if (disk.bavail * disk.bsize < needed + 256 * 1024 * 1024) throw new Error("Недостаточно места для выбранных серий. Выберите другую папку.");
    j.folder = path.join(path.resolve(folder), j.id); j.autoPrepare = !!autoPrepare;
    j.selected = selections.map(s => ({ index: s.index, episode: s.episode, downloaded: 0 }));
    j.state = "paused"; await this.save(); await this._resume(id);
  }
  async resume(id) { return this._resume(id); }
  // Adding a file never requires reopening the torrent. During verification the
  // ready callback will select all files from the updated plan.
  appendActive(job, additions) {
    const torrent = this.active.get(job.id);
    if (!torrent || torrent.destroyed) return false;
    job.selected.push(...additions);
    if (torrent.ready) for (const file of additions) torrent.files[file.index].select();
    return true;
  }
  async configureRelease(id, { mapping, selections, prefetch }, folder) {
    const j = this.get(id);
    if (j.removing || j.deleting || j.state === "cancelled") throw new Error("Эту раздачу нельзя изменить");
    const mapped = new Map(mapping.map(({ index, episode }) => [index, episode]));
    if (mapping.length > 500 || mapped.size !== mapping.length || new Set(mapped.values()).size !== mapping.length ||
      mapping.some(({index, episode}) => !j.files[index]?.video || !Number.isSafeInteger(episode) || episode < 1 || episode > 10000) ||
      new Set(selections).size !== selections.length || selections.some(index => !mapped.has(index))) throw new Error("Проверьте номера и файлы серий");
    for (const old of j.selected) {
      const progress = this.active.get(id)?.files[old.index]?.downloaded ?? old.downloaded ?? 0;
      if ((old.libraryId || progress > 0) && (!selections.includes(old.index) || mapped.get(old.index) !== old.episode)) {
        throw new Error("Загрузку этой серии уже начали. Чтобы убрать её из очереди, удалите её файлы.");
      }
    }
    if (!j.folder && selections.length) {
      j.mapping = mapping; j.prefetch = prefetch;
      return this._startConfigured(id, selections.map(index => ({index, episode: mapped.get(index)})), folder);
    }
    if (!j.folder) { j.mapping = mapping; j.prefetch = prefetch; await this.save(); return; }
    await this.options.validateFolder?.(j.folder, j.storageId);
    const active = this.active.get(id);
    const old = new Map(j.selected.map(s => [s.index, s]));
    const next = selections.map(index => ({...old.get(index), index, episode: mapped.get(index), downloaded: active?.files[index]?.downloaded ?? old.get(index)?.downloaded ?? 0}));
    const changed = next.length !== old.size || next.some(s => s.episode !== old.get(s.index)?.episode);
    if (changed) {
      const disk = await statfs(j.folder);
      const needed = next.reduce((n, s) => n + Math.max(0, j.files[s.index].bytes - s.downloaded), 0);
      if (needed && disk.bavail * disk.bsize < needed + 256 * 1024 * 1024) throw new Error("Недостаточно места для выбранных серий");
      const additions = next.filter(s => !old.has(s.index));
      const appendOnly = additions.length > 0 && j.selected.every(s => selections.includes(s.index) && mapped.get(s.index) === s.episode);
      if (appendOnly && this.appendActive(j, additions)) {
        j.mapping = mapping; j.prefetch = prefetch;
        await this.save();
        return;
      }
      if (!active && this.active.size >= 2 && next.some(s => !s.libraryId) && (j.state !== "paused" || !old.size)) {
        throw new Error("Уже скачиваются две раздачи. Приостановите одну из них.");
      }
      await this.detach(j);
      j.selected = next;
    }
    j.mapping = mapping; j.prefetch = prefetch;
    const resume = changed && next.some(s => !s.libraryId) && (j.state !== "paused" || !old.size);
    if (changed) j.state = resume || j.state === "paused" || !next.length ? "paused" : "downloaded";
    await this.save();
    if (resume) await this._resume(id);
  }
  async removeRelease(id) {
    return this._removeRelease(id);
  }
  async _removeRelease(id) {
    const j = this.jobs.find(job => job.id === id);
    if (!j) return;
    for (const s of j.selected) this.checkRemoval(this.library.files.find(f => f.id === s.libraryId));
    if (j.folder) {
      await this.options.validateFolder?.(j.folder, j.storageId);
      await inspectTorrent(Buffer.from(j.torrent, "base64"));
      for (const f of j.files) await this.ownedPath(j, f);
      await this.detach(j);
      j.deleting = true; j.state = "paused"; await this.save();
      const selected = [...j.selected].sort((a, b) => Number(b.index === j.removing?.index) - Number(a.index === j.removing?.index));
      for (const s of selected) await this._removeEpisode(id, s.index);
      for (const f of j.files) await unlink(await this.ownedPath(j, f)).catch(e => { if (e.code !== "ENOENT") throw e; });
    }
    this.jobs = this.jobs.filter(job => job !== j);
    await this.save();
  }
  async releaseBytes(j) {
    if (!j.folder) return 0;
    await this.options.validateFolder?.(j.folder, j.storageId);
    const allocated = async target => {
      try {
        const info = await lstat(target);
        if (!info.isFile() || info.nlink > 1) return 0;
        return process.platform !== "win32" && Number.isFinite(info.blocks) ? info.blocks * 512 : info.size;
      } catch (e) { if (e.code === "ENOENT") return 0; throw e; }
    };
    let bytes = 0;
    for (const f of j.files) bytes += await allocated(await this.ownedPath(j, f));
    for (const id of new Set(j.selected.map(s => s.libraryId).filter(Boolean))) {
      const f = this.library.files.find(f => f.id === id);
      if (!f?.output || this.jobs.some(other => other !== j && other.selected.some(s => s.libraryId === id))) continue;
      const output = path.join(j.folder, ".prepared", `${id}.mp4`);
      if (f.output === output) bytes += await allocated(await this.ownedPath(j, {path:`.prepared/${id}.mp4`}));
      else if (f.output === path.join(this.library.directory, "prepared", `${id}.mp4`)) bytes += await allocated(f.output);
    }
    return bytes;
  }
  async extend(id, selections) {
    const job = this.get(id);
    if (!job.folder || job.removing || job.deleting || ["selecting", "cancelled"].includes(job.state)) throw new Error("Эту раздачу нельзя дополнить");
    const byIndex = new Map(job.selected.map(file => [file.index, file]));
    const occupied = new Set(job.selected.map(file => file.episode));
    const additions = [];
    for (const { index, episode } of selections) {
      if (!Number.isSafeInteger(index) || !job.files[index]?.video || !Number.isSafeInteger(episode) || episode < 1 || episode > 10000) throw new Error("Проверьте номера и файлы серий");
      if (byIndex.get(index)?.episode === episode) continue;
      if (byIndex.has(index) || occupied.has(episode)) throw new Error("Серия уже связана с другим файлом");
      const file = { index, episode, downloaded: 0 };
      additions.push(file); byIndex.set(index, file); occupied.add(episode);
    }
    if (!additions.length) return;
    if (byIndex.size > 500) throw new Error("Выберите до 500 серий");
    await this.options.validateFolder?.(job.folder, job.storageId);
    const disk = await statfs(job.folder);
    const active = this.active.get(id);
    const needed = [...byIndex.values()].reduce((sum, file) => sum + Math.max(0, job.files[file.index].bytes - (active?.files[file.index]?.downloaded ?? file.downloaded ?? 0)), 0);
    if (disk.bavail * disk.bsize < needed + 256 * 1024 * 1024) throw new Error("Недостаточно места для выбранных серий");
    const keepPaused = job.state === "paused" && job.selected.length > 0;
    if (!keepPaused && !active && this.active.size >= 2) throw new Error("Уже скачиваются две раздачи. Приостановите одну из них.");
    if (this.appendActive(job, additions)) { await this.save(); return; }
    job.selected.push(...additions);
    job.state = "paused";
    await this.save();
    if (!keepPaused) await this._resume(id);
  }
  async _resume(id) {
    const j = this.get(id);
    if(j.folder)await this.options.validateFolder?.(j.folder,j.storageId);
    if(j.removing || j.deleting) throw new Error("Завершите удаление перед продолжением загрузки");
    if (this.active.has(id)) return;
    if (!["paused", "error"].includes(j.state) || !j.folder) throw new Error("Эту загрузку нельзя продолжить");
    if (this.active.size >= 2) throw new Error("Уже скачиваются две раздачи. Приостановите одну из них.");
    // Validate the stored metadata again before writing anything to disk.
    await inspectTorrent(Buffer.from(j.torrent, "base64"));
    await mkdir(j.folder, { recursive: true });
    for (const f of j.files) {
      let location = j.folder;
      for (const segment of ["", ...f.path.split("/")]) {
        if (segment) location = path.join(location, segment);
        try { if ((await lstat(location)).isSymbolicLink()) throw new Error("В папке загрузки обнаружена ссылка. Выберите другую папку."); } catch (e) { if (e.code !== "ENOENT") throw e; }
      }
    }
    j.state = "verifying"; delete j.error;
    // An explicit retry verifies the existing pieces and retries failed imports.
    for (const selection of j.selected) delete selection.error;
    this.connect();
    const t = this.client.add(Buffer.from(j.torrent, "base64"), { path: j.folder, deselect: true, storeCacheSlots: 8 });
    this.active.set(id, t);
    t.on("error", () => { if (this.active.get(id) === t) { this.active.delete(id); j.state = "error"; j.error = "Загрузка прервана. Проверьте место на диске и повторите."; void this.save(); } });
    t.once("ready", () => {
      if (this.active.get(id) !== t) return;
      for (const s of j.selected) t.files[s.index].select();
      j.state = "downloading"; void this.save();
    });
    await this.save();
  }
  async detach(j) {
    const t = this.active.get(j.id);
    if (!t) return;
    for (const s of j.selected) s.downloaded = t.files[s.index]?.downloaded ?? s.downloaded;
    this.active.delete(j.id);
    await new Promise(resolve => t.destroy({ destroyStore: false }, resolve));
  }
  async pause(id) { const j = this.get(id); await this.detach(j); j.state = "paused"; await this.save(); }
  async cancel(id) { const j = this.get(id); await this.detach(j); j.state = "cancelled"; await this.save(); }
  async forget(id) { const j = this.get(id); if (this.active.has(id) || j.state === "preparing") throw new Error("Сначала остановите загрузку"); this.jobs = this.jobs.filter(x => x !== j); await this.save(); }
  checkRemoval(f) {
    if(f?.state==="preparing")throw new Error("Дождитесь окончания подготовки серии");
    if(f && this.options.isInUse?.(f.id))throw new Error("Эта серия сейчас транслируется. Сначала завершите просмотр.");
  }
  async removeLibrary(id) {
    const linked=this.jobs.find(j=>j.selected.some(s=>s.libraryId===id));
    if(linked)return this._removeEpisode(linked.id,linked.selected.find(s=>s.libraryId===id).index);
    const f=this.library.files.find(f=>f.id===id);this.checkRemoval(f);
    await this.library.remove(id); // Imported originals are never owned by the app.
  }
  async removeEpisode(id,index) { return this._removeEpisode(id,index); }
  async ownedPath(j, f) {
    if (!f || !j.folder) throw new Error("Файл серии не найден");
    const root=path.resolve(j.folder), target=path.resolve(root,f.path);
    if(path.basename(root)!==j.id || !target.startsWith(root+path.sep))throw new Error("Некорректная папка загрузки");
    // Refuse junctions/symlinks in every ancestor before touching any files.
    let location=target;
    while(true){try{if((await lstat(location)).isSymbolicLink())throw new Error("Удаление через ссылку запрещено");}catch(e){if(e.code!=="ENOENT")throw e;}const parent=path.dirname(location);if(parent===location)break;location=parent;}
    return target;
  }
  async _removeEpisode(id,index) {
    const j=this.get(id), selection=j.selected.find(s=>s.index===index);
    if(!selection)return; // A repeated delivery after a lost acknowledgement is harmless.
    await this.options.validateFolder?.(j.folder,j.storageId);
    if(j.removing && j.removing.index!==index)throw new Error("Сначала повторите незавершённое удаление");
    await inspectTorrent(Buffer.from(j.torrent,"base64"));
    const target = await this.ownedPath(j, j.files[index]);
    const libraryFile=this.library.files.find(f=>f.id===selection.libraryId);
    this.checkRemoval(libraryFile);
    const other=this.jobs.flatMap(job=>job.selected.filter(s=>s.libraryId && s.libraryId===selection.libraryId && (job.id!==id||s.index!==index)).map(s=>({job,s})))[0];
    if(other && libraryFile && path.resolve(libraryFile.path)===target) {
      const otherPath=path.join(other.job.folder,other.job.files[other.s.index].path);
      if((await identifyFile(otherPath)).version!==libraryFile.version)throw new Error("Другая копия серии изменилась. Сначала проверьте её в библиотеке.");
      await this.library.add(otherPath,libraryFile.title,libraryFile.ep);
    }
    await this.detach(j);j.state="paused";j.removing={index};await this.save();
    if(selection.libraryId && !other)await this.library.remove(selection.libraryId);
    await unlink(target).catch(e=>{if(e.code!=="ENOENT")throw e;});
    j.selected=j.selected.filter(s=>s.index!==index);delete j.removing;delete j.error;
    if(!j.selected.length)j.state=j.deleting?"cancelled":"paused";
    else if(j.selected.every(s=>this.library.files.find(f=>f.id===s.libraryId)?.state==="ready"))j.state="ready";
    await this.save();
  }
  async tick() {
    if (this.busy || this.closed) return;
    this.busy = true;
    return this.serial(async () => { try {
      for (const j of this.jobs) {
        const t = this.active.get(j.id);
        if (t?.ready) {
          for (const s of j.selected) {
            const f = t.files[s.index]; s.downloaded = f.downloaded;
            if (f.progress === 1 && !s.libraryId && !s.error) {
              try { const l = await this.library.add(path.join(j.folder, j.files[s.index].path), j.title, s.episode); l.titleName = j.titleName; l.preparedDirectory=path.join(j.folder,".prepared"); s.libraryId = l.id; await this.library.save(); }
              catch (e) { s.error = e.message; }
            }
          }
          if (j.selected.every(s => t.files[s.index].progress === 1)) { await this.detach(j); j.state = "downloaded"; await this.save(); }
        }
      }
      // One expensive preparation at a time; downloads continue while FFmpeg works.
      if (!this.preparing && !this.library.files.some(f => f.state === "preparing")) {
        for (const j of this.jobs) {
          if (!j.autoPrepare || ["paused", "cancelled", "selecting", "error"].includes(j.state)) continue;
          const f = j.selected.map(s => this.library.files.find(f => f.id === s.libraryId)).find(f => f?.state === "imported");
          if (f) {
            this.preparing = true;
            void this.prepare(this.library, f.id).catch(e => { f.state = "error"; f.error = e.message; return this.library.save(); }).finally(() => { this.preparing = false; });
            break;
          }
        }
      }
      for (const j of this.jobs) {
        for (const s of j.selected) {
          if (s.error && this.library.files.find(f => f.id === s.libraryId)?.state === "ready") delete s.error;
        }
        if (j.state === "error" && j.selected.length && j.selected.every(s => this.library.files.find(f => f.id === s.libraryId)?.state === "ready")) {
          j.state = "ready"; delete j.error;
        }
      }
      for (const j of this.jobs) if (["downloaded", "preparing"].includes(j.state) && j.autoPrepare) {
        const files = j.selected.map(s => this.library.files.find(f => f.id === s.libraryId));
        j.state = files.every(f => f?.state === "ready") ? "ready" : "preparing";
        if (files.some(f => f?.state === "error") || j.selected.some(s => s.error)) { j.state = "error"; j.error = "Не все серии подготовлены. Повторите подготовку в библиотеке."; }
      }
      const serialized = JSON.stringify(this.jobs);
      if (serialized !== this.lastSaved) { await this.save(); this.lastSaved = serialized; }
    } finally { this.busy = false; } });
  }
  async close() { this.closed = true; this.cancelMetadata(); clearInterval(this.timer); for (const j of this.jobs) await this.detach(j); await this.save(); if (this.client) await new Promise(resolve => this.client.destroy(resolve)); }
}
