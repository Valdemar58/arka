import type { DownloadContext, DownloadJob, LibraryFile, Storage } from "@/components/DownloadInventory";

export type DeviceDownloadData = {
  library: LibraryFile[];
  storage: Storage | null;
  capabilities: string[];
  context: Record<number, Pick<DownloadContext, "name" | "episodes" | "cover">>;
  jobs: DownloadJob[];
  updatedAt: number | null;
  rooms: { id: number; name: string }[];
  grants: { list_id: number; anilist_id: number }[];
  commands: { id: string; kind: string; state: string; result: { job?: string; error?: string } }[];
};
