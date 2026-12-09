import "server-only";
import type { MediaLite } from "@/lib/types";

type Field = "title" | "status" | "episodes" | "nextAiringEpisode.airingAt";

export function mediaField(field: Field) {
  return process.env.DATABASE_DRIVER === "sqlite"
    ? `json_extract(m.json, '$.${field}')`
    : `m.json::jsonb #>> '{${field.replaceAll(".", ",")}}'`;
}

export function titleMatcher(query: string) {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replaceAll("ё", "е");
  const needle = normalize(query.trim());
  return (title: string | null) => title !== null && Object.values(JSON.parse(title) as MediaLite["title"])
    .some(name => typeof name === "string" && normalize(name).includes(needle));
}
