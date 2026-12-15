import { useEffect, useState } from "react";
import { markTime, parseMarkTime, readMarks, type ChangeMark, type EpisodeMark } from "@/lib/episode-segments";
import type { PlayInfo } from "@/lib/player";

type Bridge = { episodeSegments?: (lease: string, change?: ChangeMark) => Promise<EpisodeMark[] | null> };
const bridge = () => (window as Window & { homeTheaterDesktop?: Bridge }).homeTheaterDesktop?.episodeSegments;

export function useEpisodeMarks(info: PlayInfo | null) {
  const lease = info?.desktop?.lease;
  const duration = info?.duration ?? 0;
  const [remote, setRemote] = useState<{ lease: string; marks: EpisodeMark[] }>();
  const [local, setLocal] = useState<{ lease: string; marks: EpisodeMark[] }>();
  useEffect(() => {
    const read = bridge();
    if (!lease || !read) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      const result = await read(lease).catch(() => null);
      if (!active) return;
      setLocal(previous => {
        if (!result) return undefined;
        const marks = readMarks(result, duration);
        if (previous?.lease === lease && JSON.stringify(previous.marks) === JSON.stringify(marks)) return previous;
        return { lease, marks };
      });
      timer = setTimeout(refresh, 2000);
    };
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [lease, duration]);

  const editable = lease && local?.lease === lease;
  const save = editable ? async (change: ChangeMark) => {
    const result = await bridge()?.(lease, change);
    if (!result) throw Error("Хост сменился. Откройте настройки заново.");
    setLocal({ lease, marks: readMarks(result, duration) });
  } : undefined;
  const marks = editable ? local.marks : lease && remote?.lease === lease ? remote.marks : [];
  function receive(data: unknown) {
    if (lease) setRemote({ lease, marks: readMarks(data, duration) });
  }
  return { marks, save, receive };
}

type EditorProps = {
  marks: EpisodeMark[];
  save: (change: ChangeMark) => Promise<void>;
  duration: number;
  position: () => number;
};

const labels = { manual: "Вручную", chapter: "Из файла", audio: "По звуку" };

export function EpisodeMarksEditor(props: EditorProps) {
  return <div className="divide-y divide-gray-700">
    {(["op", "ed"] as const).map(kind => {
      const mark = props.marks.find(m => m.kind === kind);
      return <MarkFields key={kind} {...props} kind={kind} mark={mark} />;
    })}
  </div>;
}

function MarkFields({ kind, mark, save, duration, position }: EditorProps & { kind: "op" | "ed"; mark?: EpisodeMark }) {
  const name = kind === "op" ? "Опенинг" : "Эндинг";
  const [draft, setDraft] = useState<{ start: string; end: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fields = draft ?? { start: mark ? markTime(mark.start) : "", end: mark ? markTime(mark.end) : "" };
  const submit = async (value: ChangeMark["value"]) => {
    setError("");
    if (value && value !== "reset" && (!Number.isFinite(value.start) || !Number.isFinite(value.end) ||
      value.start < 0 || value.end > duration + 0.0005 || value.end - value.start < 3 || value.end - value.start > 240)) {
      setError("Укажите границы в формате мм:сс. Длительность от 3 до 240 секунд.");
      return;
    }
    setBusy(true);
    try {
      await save({ kind, value: value && value !== "reset" ? { ...value, end: Math.min(duration, value.end) } : value });
      setDraft(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить разметку");
    } finally { setBusy(false); }
  };
  return <fieldset disabled={busy} className="min-w-0 space-y-2 px-2.5 py-3">
    <div className="flex items-center justify-between"><strong>{name}</strong>
      {mark && <span className="text-xs text-gray-300">{labels[mark.source]}</span>}
    </div>
    <div className="grid grid-cols-2 gap-2">
      {(["start", "end"] as const).map(key => {
        const label = key === "start" ? "Начало" : "Конец";
        const change = (text: string) => { setError(""); setDraft({ ...fields, [key]: text }); };
        return <div key={key} className="min-w-0">
          <button type="button" className="mb-1 text-xs text-accent-200 hover:underline" title="Взять текущую позицию"
            onClick={() => change(markTime(position()))}>{label} из видео</button>
          <input aria-label={name + ": " + label} className="w-full rounded-md border border-gray-600 bg-gray-800 px-2 py-1.5 tabular-nums focus:border-accent-300"
            placeholder="мм:сс" value={fields[key]} maxLength={11} onChange={event => change(event.target.value)} />
        </div>;
      })}
    </div>
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <button type="button" className="rounded-md bg-accent-300 px-2 py-1.5 font-medium text-gray-950 disabled:opacity-50"
        disabled={!draft} onClick={() => void submit({ start: parseMarkTime(fields.start), end: parseMarkTime(fields.end) })}>Сохранить</button>
      {mark && <button type="button" className="px-1 text-gray-200 hover:underline" onClick={() => void submit(null)}>Убрать</button>}
      <button type="button" className="px-1 text-accent-200 hover:underline" onClick={() => void submit("reset")}>Сбросить</button>
    </div>
  </fieldset>;
}
