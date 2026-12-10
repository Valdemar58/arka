import "server-only";
import { db, now } from "./db";
import type { ListStatus, MediaLite } from "@/lib/types";
import { latestCycle, cycleEpisodes } from "./watch-history";
import { episodeAvailability } from "@/lib/session-plan";
import { dashboardSession } from "./groups";
import { dashboardDownloads } from "./desktop-commands";

/** Personal dashboard. No external API fan-out and no other users' device state. */
export function homeData(user: number) {
  // List edits/imports and idle-cycle adoption do not mean the title was watched.
  // Current cycles record actual coverage changes/manual marks; older installations
  // may only have a resume position or the legacy watch journal.
  const candidates = db.prepare<[number, number, number, number], {
    anilist_id: number; status: ListStatus; episodes: number; json: string; last_watched: number;
  }>(`
    WITH candidates AS (
      SELECT e.anilist_id, e.status, e.episodes, m.json FROM list_entries e
      JOIN media m ON m.anilist_id = e.anilist_id
      WHERE e.user_id = ? AND e.deleted = 0 AND e.status IN ('watching', 'rewatching')
    ), activity AS (
      SELECT c.anilist_id, c.last_activity AS at FROM watch_cycles c WHERE c.user_id=? AND c.started_at IS NOT NULL
        AND c.anilist_id IN (SELECT anilist_id FROM candidates)
        AND (EXISTS (SELECT 1 FROM watch_episode_events e WHERE e.cycle_id=c.id AND e.revoked_at IS NULL)
          OR EXISTS (SELECT 1 FROM playback_coverage p WHERE p.cycle_id=c.id AND p.intervals<>'[]'))
      UNION ALL
      SELECT p.anilist_id, p.updated_at AS at FROM playback_pos p WHERE p.user_id=? AND p.pos>0
        AND p.anilist_id IN (SELECT anilist_id FROM candidates)
        AND NOT EXISTS (SELECT 1 FROM playback_coverage c WHERE c.user_id=p.user_id AND c.anilist_id=p.anilist_id AND c.intervals<>'[]')
      UNION ALL
      SELECT anilist_id, at FROM watch_log WHERE user_id=? AND episodes>0 AND cycle_id IS NULL
        AND anilist_id IN (SELECT anilist_id FROM candidates)
    ), latest AS (SELECT anilist_id, MAX(at) AS at FROM activity GROUP BY anilist_id)
    SELECT c.*, COALESCE(l.at, 0) AS last_watched FROM candidates c
    LEFT JOIN latest l ON l.anilist_id = c.anilist_id
    ORDER BY last_watched DESC, c.anilist_id LIMIT 3`).all(user, user, user, user);
  const continuing = candidates.map(e => {
    const media = JSON.parse(e.json) as MediaLite;
    const cycle = latestCycle(user, e.anilist_id);
    const watched = new Set(cycle && !cycle.ended_at ? cycleEpisodes(cycle) : []);
    const baseline = cycle && !cycle.ended_at ? cycle.baseline : e.episodes;
    let ep = baseline + 1;
    while (watched.has(ep)) ep++;
    const positions = db.prepare<[number,number], {ep:number;pos:number;dur:number|null;updated_at:number}>("SELECT ep,pos,dur,updated_at FROM playback_pos WHERE user_id=? AND anilist_id=? ORDER BY updated_at DESC").all(user,media.id);
    const recent = positions.find(p => p.ep > baseline && !watched.has(p.ep) && p.pos>0 && (!p.dur || p.pos<p.dur*.8) && (!cycle || p.updated_at >= (cycle.started_at ?? cycle.last_activity)));
    if (recent) ep=recent.ep;
    const availability = episodeAvailability(media, ep, now());
    const saved = recent ?? positions.find(p => p.ep === ep);
    const current = saved && (!cycle || saved.updated_at >= (cycle.started_at ?? cycle.last_activity));
    return { media, ep, status: e.status, available: availability.selectable, releaseAt: availability.releaseAt ?? null,
      position: current && saved.pos > 0 && (!saved.dur || saved.pos < saved.dur * .8) ? saved.pos : 0,
      updatedAt: e.last_watched };
  });
  return { continuing, next: dashboardSession(user), devices: dashboardDownloads(user) };
}
