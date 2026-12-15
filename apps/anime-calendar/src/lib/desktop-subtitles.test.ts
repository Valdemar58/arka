import { expect, it, vi } from "vitest";
import { maxSubtitleBytes, parseTracks, receiveSubtitles, subtitleBlob } from "./desktop-subtitles";
import { rememberedSub } from "./player";

it("keeps peer URLs out of the player and remembers an explicit off choice", () => {
  const tracks=parseTracks([{index:3,format:"ass",lang:"rus",label:"Русский",url:"https://example.invalid/"}]);
  expect(tracks[0]).toMatchObject({url:"",ass:true,index:3,lang:"rus"});
  expect(rememberedSub(tracks,{off:true},3)).toBeNull();
  expect(()=>parseTracks([{index:3,format:"html",label:"x"}])).toThrow();
});

it("limits chunks and reconstructs the complete track across UTF-8 boundaries", async () => {
  const dc={} as RTCDataChannel;
  const list=vi.fn(),done=vi.fn(),error=vi.fn();
  const send=(data:unknown)=>dc.onmessage!(new MessageEvent("message",{data}));
  receiveSubtitles(dc,list,done,error);
  send(JSON.stringify({index:1,bytes:maxSubtitleBytes+1}));
  expect(error).toHaveBeenCalledOnce();
  const text=new TextEncoder().encode("1\n00:00:00,000 --> 00:01:00,000\nПеревод");
  send(JSON.stringify({index:1,bytes:text.byteLength}));
  send(text.slice(0,-1).buffer);
  expect(done).not.toHaveBeenCalled();
  send(text.slice(-1).buffer);
  expect(done).toHaveBeenCalledWith(1,text);
  expect(await subtitleBlob(text,"srt").text()).toContain("00:00:00.000 --> 00:01:00.000\nПеревод");
  expect(()=>subtitleBlob(text,"ass")).toThrow();
});
