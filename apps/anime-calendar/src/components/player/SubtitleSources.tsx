import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, MagnifyingGlassIcon, PaperClipIcon } from "@heroicons/react/24/outline";
import { Spinner } from "../ui";
import type { PlayerControls } from "./Player";

type Result = {id:string;title:string;seeders?:number;subtitles:string[]};
type Choice = {index:number;name:string;episode:number|null;bytes:number};
type Response = {current?:boolean; results?:Result[]; choices?:Choice[]; key?:string; index?:number};
type Command = {kind:"status"} | {kind:"search";query:string} | {kind:"files";id:string} | {kind:"add";key:string;index:number};
type Desktop = {subtitles?:(lease:string,action:Command)=>Promise<Response|null>};
const request = () => (window as Window & {homeTheaterDesktop?:Desktop}).homeTheaterDesktop?.subtitles;
const button = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm text-accent-200 hover:bg-gray-700/60 focus-visible:outline-2 focus-visible:outline-accent-300 disabled:opacity-50";

export function SubtitleSources({lease, title, controls}:{
  lease:string; title:string; controls:React.MutableRefObject<PlayerControls|null>;
}) {
  const [host,setHost] = useState<Response|null>(null);
  const [query,setQuery] = useState(title);
  const [results,setResults] = useState<Result[]>();
  const [files,setFiles] = useState<{key:string;choices:Choice[]}>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  useEffect(()=>{
    active.current = true;
    const api = request();
    if (!api) return;
    let timer:ReturnType<typeof setTimeout>;
    async function check() {
      const value = await api!(lease,{kind:"status"}).catch(()=>null);
      if (!active.current) return;
      setHost(value);
      if (!value) timer=setTimeout(check,5000);
    }
    void check();
    return ()=>{active.current=false;clearTimeout(timer);};
  },[lease]);

  async function run(action:Command|File) {
    setBusy(true);setError("");
    try {
      if (action instanceof File) {
        await controls.current?.addSubtitleFile(action);
        return;
      }
      const result = await request()?.(lease,action);
      if (!active.current) return;
      if (!result) throw Error("Нет связи с приложением хоста.");
      if (result.results) setResults([...result.results].sort((a,b)=>
        Number(b.subtitles.includes("RU"))-Number(a.subtitles.includes("RU"))));
      if (result.choices && result.key) setFiles({key:result.key,choices:result.choices});
      if (result.index != null) {
        controls.current?.selectImported(result.index);
        setFiles(undefined);setResults(undefined);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message.split("Error: ").pop() || "Ошибка загрузки" : "Не удалось загрузить субтитры");
    } finally { setBusy(false); }
  }
  return <div className="space-y-2 border-t border-gray-700 pt-2">
    {host && !files && <>
      <form className="flex items-center gap-2" onSubmit={e=>{e.preventDefault();if(!busy) void run({kind:"search",query:query.trim()});}}>
        <input aria-label="Название для поиска субтитров" value={query} onChange={e=>setQuery(e.currentTarget.value)}
          maxLength={150} placeholder="Название аниме" className="h-10 min-w-0 flex-1 rounded-lg border border-gray-600 bg-gray-900 px-3 text-sm text-white focus:border-accent-300"/>
        <button type="submit" className={button+" size-10 shrink-0 bg-accent-500/15"} title="Найти субтитры" aria-label="Найти субтитры" disabled={busy||query.trim().length<2}>
          <MagnifyingGlassIcon className="size-5"/>
        </button>
      </form>
      {results && !busy && (results.length ? <div className="max-h-60 overflow-y-auto">
        {results.map(r=><button key={r.id} onClick={()=>void run({kind:"files",id:r.id})}
          className="block w-full min-w-0 rounded-lg p-2 text-left hover:bg-gray-700/60 focus-visible:outline-accent-300">
          <span className="block text-xs text-accent-200">{r.subtitles.join(", ") || "Язык не указан"}{r.seeders!=null && " / Раздают " + r.seeders}</span>
          <span className="line-clamp-2 text-sm wrap-anywhere" title={r.title}>{r.title}</span>
        </button>)}
      </div> : <p className="px-2 text-sm text-gray-400">Ничего не найдено. Попробуйте другое название.</p>)}
    </>}
    {host && files && <>
      <button disabled={busy} className={button} onClick={()=>{setFiles(undefined);setError("");}}><ArrowLeftIcon className="size-4"/>Назад</button>
      {files.choices.length ? <div className="max-h-60 overflow-y-auto">
        {files.choices.map(f=><button className="block w-full rounded-lg p-2 text-left hover:bg-gray-700/60 disabled:opacity-50"
          disabled={busy} key={f.index} onClick={()=>void run({kind:"add",key:files.key,index:f.index})}>
          <span className="block text-xs text-accent-200">{f.episode ? "Серия "+f.episode+" / " : ""}{Math.ceil(f.bytes/1024)} КБ</span>
          <span className="block text-sm wrap-anywhere">{f.name}</span>
        </button>)}
      </div> : <p className="px-2 text-sm text-gray-400">Отдельных файлов субтитров не найдено.</p>}
    </>}
    {busy && <div role="status" className="flex items-center gap-2 px-2 text-sm text-gray-300"><Spinner className="size-4"/>Загрузка субтитров</div>}
    {error && <p role="alert" className="px-2 text-sm wrap-anywhere text-negative-300">{error}</p>}
    <div className="flex flex-wrap gap-1">
      {host?.current && !files && <button className={button} disabled={busy} onClick={()=>void run({kind:"files",id:"current"})}>Из текущей раздачи</button>}
      <input ref={input} hidden type="file" accept=".ass,.ssa,.srt,.vtt" aria-label="Файл субтитров"
        onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";if(f)void run(f);}}/>
      <button className={button} disabled={busy} onClick={()=>input.current?.click()} title="Только для текущего просмотра"><PaperClipIcon className="size-4"/>Открыть файл</button>
    </div>
  </div>;
}
