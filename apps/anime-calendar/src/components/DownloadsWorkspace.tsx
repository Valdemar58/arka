"use client";
import { DesktopDownloads } from "./DesktopDownloads";

export function DownloadsWorkspace({admin,title,name}:{admin:boolean;title?:number;name?:string}) {
  return <div className="mx-auto w-full max-w-5xl space-y-5"><DesktopDownloads title={title} titleName={name}/></div>;
}
