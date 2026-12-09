import type { SessionBlock } from "./session-plan";

export type HostEpisode = { title: number; ep: number; state: string; progress: number; preparedVersion?: string };
export type HostCounts = { downloaded: number; ready: number };
export type RoomHostDevice = {
  id: string;
  userId: number;
  name: string;
  label: string;
  online: boolean;
  lastSeen: number;
  files?: HostEpisode[];
  counts?: Record<number, HostCounts>;
};

export const hostEpisodeReady = (file: HostEpisode) => file.state === "ready" && Boolean(file.preparedVersion);

export function hostEpisodeFiles(files: readonly HostEpisode[], block: SessionBlock) {
  const episodes = new Set(block.episodes);
  const result = new Map<number, HostEpisode>();
  for (const file of files) {
    if (file.title !== block.anilistId || !episodes.has(file.ep)) continue;
    const previous = result.get(file.ep);
    if (!previous || (hostEpisodeReady(file) && !hostEpisodeReady(previous))) result.set(file.ep, file);
  }
  return result;
}

export function hostEpisodeCounts(files: ReadonlyMap<number, HostEpisode>): HostCounts {
  let ready = 0;
  for (const file of files.values()) if (hostEpisodeReady(file)) ready++;
  return { downloaded: files.size, ready };
}
