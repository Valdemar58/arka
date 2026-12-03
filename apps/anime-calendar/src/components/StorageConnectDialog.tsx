"use client";

import { useId, useState } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { suggestStorageName } from "@/lib/storage-names";
import { bytes, type AvailableVolume, type StorageVolume } from "./DownloadInventory";
import { Button, Modal } from "./ui";

export function StorageNameField({name,setName,letter,linux,connected}:{name:string;setName:(name:string)=>void;letter:string;linux:boolean;connected:StorageVolume[]}) {
  const id=useId();
  const randomize=()=>setName(suggestStorageName(letter,linux,connected.map(item=>item.label),name)||name);
  return <div className="space-y-1.5">
    <label htmlFor={id} className="text-sm text-gray-300">Название</label>
    <div className="relative">
      <input id={id} value={name} onChange={event=>setName(event.target.value)} maxLength={40} placeholder={linux?"Имя выбранной папки":"Случайное животное"} className="min-h-11 w-full rounded-lg bg-gray-900 py-2 pl-3 pr-12 text-base ring-1 ring-gray-600 focus-visible:outline-2 focus-visible:outline-accent-300"/>
      <button type="button" onClick={randomize} aria-label="Случайное название" title="Случайное название" className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-gray-400 hover:text-accent-300 focus-visible:outline-2 focus-visible:outline-accent-300">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="size-4"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7.5 7.5h.01m9 0h.01m-4.5 4.5h.01m-4.5 4.5h.01m9 0h.01" strokeLinecap="round" strokeWidth="2.5"/></svg>
      </button>
    </div>
  </div>;
}

export function StorageConnectDialog({volumes,connected,linux,naming,error,busy,onClose,onChoose,onRefresh}:{volumes:AvailableVolume[];connected:StorageVolume[];linux:boolean;naming:boolean;error?:string|null;busy:boolean;onClose:()=>void;onChoose:(volume:AvailableVolume,name?:string)=>void;onRefresh:()=>void}) {
  const [picked,setPicked]=useState("");
  const [name,setName]=useState("");
  const available=volumes.filter(volume=>volume.online&&!volume.registered);
  const volume=available.find(item=>item.id===picked)??available[0];
  return <Modal open onClose={onClose} title={linux?"Подключить папку":"Подключить диск"}>
    <form className="space-y-4" onSubmit={event=>{
      event.preventDefault();
      if(!volume||busy)return;
      const label=naming?(name.trim()||(!linux?suggestStorageName(volume.label,false,connected.map(item=>item.label),""):"")):"";
      onChoose(volume,label||undefined);
    }}>
      <label className="block space-y-1.5 text-sm text-gray-300"><span>{linux?"Том для папки":"Диск"}</span><select value={volume?.id??""} onChange={event=>{setPicked(event.target.value);setName("");}} disabled={!volume||busy} className="min-h-11 w-full rounded-lg bg-gray-900 px-3 text-gray-100 ring-1 ring-gray-600">
        {!volume&&<option value="">Нет доступных томов</option>}
        {available.map(item=><option key={item.id} value={item.id}>{item.label} · {bytes(item.free)} свободно</option>)}
      </select></label>
      {naming&&volume&&<StorageNameField name={name} setName={setName} letter={volume.label} linux={linux} connected={connected}/>}
      <p className="text-sm text-gray-400">Выбор папки откроется на выбранном компьютере.</p>
      {error&&<p role="alert" className="text-sm text-amber-300">{error}</p>}
      <div className="flex flex-wrap justify-between gap-2"><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onRefresh}><ArrowPathIcon className="size-4"/>Обновить список</Button><Button type="submit" disabled={!volume||busy}>Выбрать папку</Button></div>
    </form>
  </Modal>;
}
