const activeStates = new Set(["downloading", "verifying", "downloaded", "preparing"]);
const waitingStates = new Set(["selecting", "paused", "error", "queued"]);
const downloadCommands = new Set(["inspect", "start", "extend", "configure-release", "prefetch-release", "prepare-episode"]);
const clamp = (x) => Math.min(1, Math.max(0, x || 0));

/** Return the small read-only model used by the desktop title bar. */
export function downloadQueue(downloads, { deviceId, label, hasStorage, commands = [] }) {
  const active = [];
  const waiting = [];
  let speed = 0;
  for (const job of downloads.jobs) {
    if (!activeStates.has(job.state) && !waitingStates.has(job.state)) continue;
    const view = downloads.view(job);
    const files = view.files.filter(file => file.selected);
    const total = files.reduce((sum, file) => sum + file.bytes, 0);
    const downloaded = files.reduce((sum, file) => sum + Math.min(file.bytes, file.downloaded), 0);
    const prepared = files.reduce((sum, file) => sum + file.bytes * (file.prepareState === "ready" ? 1 : clamp(file.prepareProgress)), 0);
    const item = {
      id: job.id, title: job.title, name: job.titleName, state: job.state,
      episodes: files.flatMap(file => Number.isSafeInteger(file.episode) ? [file.episode] : []),
      download: total ? Math.round(clamp(downloaded / total) * 100) : 0,
      preparation: total ? Math.round(clamp(prepared / total) * 100) : 0,
      speed: activeStates.has(job.state) ? Math.max(0, view.speed || 0) : 0,
      tracks:files.filter(file=>file.prepareState!=="ready").slice(0,4).map(file=>({
        episode:file.episode,
        download:Math.round(clamp(file.downloaded/Math.max(1,file.bytes))*100),
        preparation:Math.round(clamp(file.prepareProgress)*100),
        state:file.prepareState==="preparing"?"preparing":job.state==="downloading"&&file.downloaded>=file.bytes?"downloaded":job.state,
      })),
    };
    if (activeStates.has(job.state)) { active.push(item); speed += item.speed; }
    else waiting.push(item);
  }
  const represented = new Set([...active, ...waiting].map(item => item.id));
  for (const command of commands) {
    if (!downloadCommands.has(command.kind)) continue;
    const payload = command.payload ?? {};
    if (represented.has(payload.job) || downloads.jobs.some(job => job.commandId === command.id)) continue;
    const job = downloads.jobs.find(item => item.id === payload.job);
    const title = job?.title ?? payload.title;
    if (!Number.isSafeInteger(title) || title <= 0) continue;
    waiting.push({
      id: command.id, title, name: job?.titleName || payload.titleName || `Тайтл ${title}`, state: "queued",
      episodes: (payload.episodes ?? []).filter(Number.isSafeInteger), download: 0, preparation: 0, speed: 0,
    });
  }
  return { deviceId, label, hasStorage, active, waiting, speed };
}
