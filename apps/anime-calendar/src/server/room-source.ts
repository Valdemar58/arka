import "server-only";
import { db } from "./db";
import { createRoom } from "./rooms";
import { setOwnedGrant } from "./desktop";
import { selectSource } from "./desktop-stream";

/** Carry a personally selected host into a group watch, or leave the original watch intact. */
export function createRoomWithSource(device: string | undefined, ...args: Parameters<typeof createRoom>) {
  return createRoomWithRelease(device, undefined, ...args);
}
export function createRoomWithRelease(device: string | undefined, release: string | undefined, ...args: Parameters<typeof createRoom>) {
  if (!device) return createRoom(...args);
  const [user, title, , , , , group] = args;
  return db.transaction(() => {
    if (group) setOwnedGrant(user.id, device, group.id, title, true);
    const room = createRoom(...args);
    selectSource(user.id, room.id, device, release);
    return room;
  })();
}
