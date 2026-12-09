import type { MediaLite } from "@/lib/types";
import { displayTitle } from "@/lib/schedule";
import { Img } from "./Img";
import { cx } from "./ui";

const backgrounds = ["bg-accent-900/70", "bg-special-900/65", "bg-info-900/65"];

export function RoomPoster({ media, className }: { media?: MediaLite; className?: string }) {
  const title = media ? displayTitle(media.title) : "";
  const initials = title.split(/[\s-]+/).filter(Boolean).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  return <span aria-hidden className={cx("relative grid shrink-0 place-items-center overflow-hidden rounded-md text-xs font-semibold text-gray-200", backgrounds[(media?.id ?? 0) % backgrounds.length], className)}>
    {media?.coverImage.large ? <Img src={media.coverImage.large} size="thumb" className="absolute inset-0 size-full object-cover" alt=""/> : initials}
  </span>;
}
