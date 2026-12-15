import { useEffect, useMemo, useRef, useState } from "react";
import { localIndex, maxSubtitleBytes, receiveSubtitles, subtitleBlob } from "@/lib/desktop-subtitles";
import type { PlayInfo, PlaySub } from "@/lib/player";

export function useDesktopSubtitles(stream:PlayInfo|null, sub:number|null, signs:number|null,
  select:(value:number|null)=>void, restore:(tracks:PlaySub[])=>number|null, remember:(row:PlaySub)=>void) {
  const lease = stream?.desktop?.lease;
  const [peer,setPeer] = useState<RTCDataChannel>();
  const [tracks,setTracks] = useState<PlaySub[]>([]);
  const [local,setLocal] = useState<PlaySub>();
  const [error,setError] = useState("");
  const [pending,setPending] = useState<number>();
  const preferred = useRef<number | null>(null);
  const localUrl = useRef("");
  const desired = useRef(sub);
  desired.current = sub;
  const layer = useRef(signs);
  layer.current = signs;
  const urls = useRef(new Map<number,string>());
  const manifest = useRef<PlaySub[]>([]);
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  const channel = useRef<RTCDataChannel | null>(null);

  function releasePeer() {
    if (channel.current) channel.current.onmessage = null;
    channel.current = null;
    for (const url of urls.current.values()) URL.revokeObjectURL(url);
    urls.current.clear();
    manifest.current = [];
  }
  useEffect(() => {
    setLocal(undefined); setTracks([]); setPending(undefined); setError(""); setPeer(undefined);
    preferred.current = null;
    return () => {
      releasePeer();
      if (localUrl.current) URL.revokeObjectURL(localUrl.current);
      localUrl.current = "";
    };
  },[lease]);

  function connect(dc: RTCDataChannel) {
    releasePeer();
    setTracks([]); setPending(undefined); setPeer(dc);
    channel.current = dc;
    const failure = (index?:number) => {
      if (index != null && index !== desired.current && index !== layer.current) {
        setPending(prev=>prev===index ? undefined : prev);
        return;
      }
      setError("Не удалось получить субтитры с хоста. Выберите дорожку ещё раз.");
      setPending(undefined);
    };
    receiveSubtitles(dc, rows => {
      const first = manifest.current.length === 0;
      const available = rows.map(t=>({...t,url:urls.current.get(t.index) || ""}));
      manifest.current = available;
      setTracks(available);
      setError("");
      const imported = rows.find(t=>t.index===preferred.current);
      if (imported) {
        remember(imported); select(imported.index); preferred.current = null;
      } else if (first && desired.current !== localIndex) select(restoreRef.current(rows));
    }, (index,bytes)=>{
      const row = manifest.current.find(t=>t.index===index);
      if (!row || urls.current.has(index)) return;
      const url = URL.createObjectURL(subtitleBlob(bytes,row.codec));
      urls.current.set(index,url);
      setTracks(prev=>prev.map(t=>t.index===index ? {...t,url} : t));
      setPending(prev=>prev===index ? undefined : prev);
    },failure);
  }

  useEffect(()=>{
    if (!peer || peer.readyState !== "open" || pending != null || error) return;
    const wanted = [sub,signs].find(i => i != null && tracks.some(t=>t.index===i && !t.url));
    if (wanted == null) return;
    setPending(wanted);
    peer.send(String(wanted));
  },[peer,tracks,sub,signs,pending,error]);

  useEffect(()=>{
    if (pending == null) return;
    const timer = setTimeout(()=>{setPending(undefined);setError("Хост не ответил. Выберите дорожку ещё раз.");},65000);
    return ()=>clearTimeout(timer);
  },[pending]);

  async function addFile(file:File) {
    const format = file.name.split(".").pop()?.toLowerCase();
    if (!format || !["ass","ssa","srt","vtt"].includes(format)) throw Error("Выберите ASS, SSA, SRT или VTT");
    if (file.size > maxSubtitleBytes) throw Error("Допустимый размер файла до 4 МБ");
    const blob = subtitleBlob(new Uint8Array(await file.arrayBuffer()),format);
    if (localUrl.current) URL.revokeObjectURL(localUrl.current);
    const url = localUrl.current = URL.createObjectURL(blob);
    setLocal({index:localIndex,label:file.name,codec:format,lang:null,title:null,external:true,signs:false,
      forced:false,ass:format==="ass"||format==="ssa",url});
    setError(""); select(localIndex);
  }
  function chooseImported(index:number) {
    setError("");
    const imported = tracks.find(t=>t.index===index);
    if (imported) { remember(imported); select(index); }
    else preferred.current = index;
  }
  const info = useMemo(()=>stream?.desktop ? {...stream,subs:local ? [local,...tracks] : tracks} : stream,[stream,local,tracks]);
  return {info,connect,addFile,chooseImported,clearError:()=>setError(""),pending,error};
}
