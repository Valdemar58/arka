import "server-only";
import { db, now } from "./db";
import { listWithMedia, getMedia } from "./lists";
import { latestCycle, cycleEpisodes } from "./watch-history";
import { episodeAvailability } from "@/lib/session-plan";
import { groupPlan } from "./groups";
import { membersOf } from "./together";
import { ownDevices } from "./desktop";
import { deviceDownloads } from "./desktop-commands";

/** Personal dashboard. No external API fan-out and no other users' device state. */
export function homeData(user: number) {
  // List edits/imports and idle-cycle adoption do not mean the title was watched.
  // Current cycles record actual coverage changes/manual marks; older installations
  // may only have a resume position or the legacy watch journal.
  const activity = new Map(db.prepare<[number, number, number], { anilist_id: number; last_watched: number }>(`
    SELECT anilist_id, MAX(at) AS last_watched FROM (
      SELECT c.anilist_id, c.last_activity AS at FROM watch_cycles c WHERE c.user_id=? AND c.started_at IS NOT NULL
        AND (EXISTS (SELECT 1 FROM watch_episode_events e WHERE e.cycle_id=c.id AND e.revoked_at IS NULL)
          OR EXISTS (SELECT 1 FROM playback_coverage p WHERE p.cycle_id=c.id AND p.intervals<>'[]'))
      UNION ALL
      SELECT p.anilist_id, p.updated_at AS at FROM playback_pos p WHERE p.user_id=? AND p.pos>0
        AND NOT EXISTS (SELECT 1 FROM playback_coverage c WHERE c.user_id=p.user_id AND c.anilist_id=p.anilist_id AND c.intervals<>'[]')
      UNION ALL
      SELECT anilist_id, at FROM watch_log WHERE user_id=? AND episodes>0 AND cycle_id IS NULL
    ) activity GROUP BY anilist_id`).all(user, user, user).map(row => [row.anilist_id, row.last_watched]));
  const continuing = listWithMedia(user).filter(e => e.media && ["watching", "rewatching"].includes(e.status)).map(e => {
    const media = e.media!;
    const cycle = latestCycle(user, e.anilistId);
    const watched = new Set(cycle && !cycle.ended_at ? cycleEpisodes(cycle) : []);
    const baseline = cycle && !cycle.ended_at ? cycle.baseline : e.episodes;
    let ep = baseline + 1;
    while (watched.has(ep)) ep++;
    const recent = db.prepare<[number,number], {ep:number;pos:number;dur:number|null;updated_at:number}>("SELECT ep,pos,dur,updated_at FROM playback_pos WHERE user_id=? AND anilist_id=? ORDER BY updated_at DESC").all(user,media.id)
      .find(p => p.ep > baseline && !watched.has(p.ep) && p.pos>0 && (!p.dur || p.pos<p.dur*.8) && (!cycle || p.updated_at >= (cycle.started_at ?? cycle.last_activity)));
    if (recent) ep=recent.ep;
    const availability = episodeAvailability(media, ep, now());
    const saved = db.prepare<[number, number, number], {pos:number;dur:number|null;updated_at:number}>("SELECT pos,dur,updated_at FROM playback_pos WHERE user_id=? AND anilist_id=? AND ep=?").get(user, media.id, ep);
    const current = saved && (!cycle || saved.updated_at >= (cycle.started_at ?? cycle.last_activity));
    return { media, ep, status: e.status, available: availability.selectable, releaseAt: availability.releaseAt ?? null,
      position: current && saved.pos > 0 && (!saved.dur || saved.pos < saved.dur * .8) ? saved.pos : 0,
      updatedAt: activity.get(media.id) ?? 0 };
  }).sort((a,b) => b.updatedAt - a.updatedAt || a.media.id - b.media.id).slice(0,3);
  const upcoming = db.prepare<[number, number], {id:number;list_id:number;name:string}>(`SELECT s.id,s.list_id,l.name FROM group_sessions s
    JOIN shared_lists l ON l.id=s.list_id JOIN shared_list_members m ON m.list_id=l.id
    WHERE m.user_id=? AND m.status='member' AND (s.status='live' OR (s.status='planned' AND s.starts_at>?))
    ORDER BY CASE WHEN s.status='live' THEN 0 ELSE 1 END,s.starts_at LIMIT 1`).get(user, now()-7200);
  const session = upcoming ? groupPlan(user, upcoming.list_id).sessions.find(s => s.id === upcoming.id) : null;
  const next = session && upcoming ? { ...session, groupId: upcoming.list_id, groupName: upcoming.name,
    titles: (session.plan?.blocks ?? []).map(b => ({ ...b, media: getMedia(b.anilistId) })),
    attendees: membersOf(upcoming.list_id).filter(m => session.rsvp.some(r => r.userId === m.user_id && r.answer === "yes")).map(m => ({id:m.user_id,name:m.name})) } : null;
  const devices = ownDevices(user).filter(d => !d.revoked).map(d => {
    const snapshot = deviceDownloads(user,d.id);
    return { ...d, updatedAt: snapshot.updatedAt, jobs: snapshot.jobs, queued: snapshot.commands.filter(c => c.state === "queued").length };
  });
  return { continuing, next, devices };
}
