"use client";
import { DesktopDownloads } from "./DesktopDownloads";

export function DownloadsWorkspace({admin,title,name,device}:{admin:boolean;title?:number;name?:string;device?:string}) {
  return <div className="page-wide @container/library space-y-5"><DesktopDownloads title={title} titleName={name} requestedDevice={device}/></div>;
}
