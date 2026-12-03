import type { SharedListSummary } from "@/lib/types";
import { RoomMemberStack } from "./RoomMemberStack";

export function RoomInvitePreview({ room }: { room: SharedListSummary }) {
  const members = room.members.filter(member => member.status === "member");
  return <div className="flex items-center justify-between gap-3 rounded-lg bg-gray-900/70 p-3">
    <div className="min-w-0">
      <p className="truncate font-medium" title={room.name}>{room.name}</p>
      <p className="text-xs text-gray-400">Участников {members.length} · тайтлов {room.counts.total}</p>
    </div>
    <RoomMemberStack members={members} label="Участники комнаты" limit={3} />
  </div>;
}
