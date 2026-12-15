import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebTorrent from "webtorrent";
import { embeddedTracks, subtitleFiles, decodeSubtitle, fetchSubtitle, Subtitles } from "../src/subtitles.mjs";
import { inspectTorrent } from "../src/downloads.mjs";

test("identifies Russian dialogue and signs, excludes image tracks and unrelated attachments", () => {
  const subs = embeddedTracks([
    {index:5,codec_name:"ass",tags:{language:"rus",title:"Russian"}},
    {index:6,codec_name:"subrip",tags:{language:"rus",title:"Надписи"}},
    {index:7,codec_name:"hdmv_pgs_subtitle"},
    {index:8,codec_name:"ttf"},
  ]);
  assert.deepEqual(subs.map(t=>[t.index,t.signs,t.format]),[[5,false,"ass"],[6,true,"vtt"]]);
  assert.equal(subs[0].label,"Русский");
  assert.deepEqual(subtitleFiles([{path:"e.ass",bytes:5e6},{path:"e.mkv",bytes:10},{path:"a.txt",bytes:19}],1),[]);
  assert.throws(()=>decodeSubtitle(Buffer.from("invalid"),"ass"));
  assert.equal(decodeSubtitle(Buffer.from("Dialogue: 1,\u0410"),"ass"),"Dialogue: 1,А");
});

test("downloads only an explicitly chosen subtitle via localhost BitTorrent without adding video", { timeout:30000 },async t=>{
  const dir=await mkdtemp(join(tmpdir(),"arka-subs-"));
  const client={dht:false,tracker:false,lsd:false,utp:false,natUpnp:false,natPmp:false};
  const seed=new WebTorrent(client);
  t.after(async()=>{
    await new Promise(resolve=>seed.destroy(resolve));
    await rm(dir,{recursive:true,force:true});
  });
  const srt=Buffer.from("1\n00:00:01,000 --> 00:00:04,000\nПример\n");
  const files=["Show S01E02.mkv","Show S01E02.rus.srt","Show S01E03.ass"].map(f=>join(dir,f));
  await Promise.all([writeFile(files[0],Buffer.alloc(1024*1024)),writeFile(files[1],srt),writeFile(files[2],"Dialogue: test")]);
  const torrent=await new Promise((resolve,reject)=>{
    seed.once("error",reject);
    seed.seed(files,{name:"Test",announce:[],pieceLength:16384},resolve);
  });
  const bytes=Buffer.from(torrent.torrentFile);
  const meta=await inspectTorrent(bytes);
  const signal=AbortSignal.timeout(20000);
  await assert.rejects(fetchSubtitle(bytes,meta.files.find(f=>f.video).index,signal),/Недопустимый/);
  const target=subtitleFiles(meta.files,2)[0];
  assert.equal(target.episode,2);
  let downloaded=0;
  const got=await fetchSubtitle(bytes,target.index,signal,{client,onTorrent:t=>{
    t.on("download",size=>{downloaded+=size;});
    t.once("infoHash",()=>t.addPeer("127.0.0.1:"+seed.torrentPort));
  }});
  assert.deepEqual(got,srt);
  assert.ok(downloaded>0 && downloaded<=32768);
  const service=new Subtitles(dir,async()=>({torrent:bytes.toString("base64")}),
    (descriptor,index,signal)=>fetchSubtitle(descriptor,index,signal,{client,onTorrent:t=>{
      t.once("infoHash",()=>t.addPeer("127.0.0.1:"+seed.torrentPort));
    }}));
  const file={id:"current",version:"sha256:"+"a".repeat(64),ep:2};
  const list=await service.manage(file,{kind:"files",id:"demo"},[]);
  assert.deepEqual(list.choices.map(c=>c.episode),[2,3]);
  await assert.rejects(service.manage({...file,version:"sha256:"+"b".repeat(64)},{kind:"add",key:list.key,index:target.index},[]),/заново/);
  const {index}=await service.manage(file,{kind:"add",key:list.key,index:target.index},[]);
  service.stop();
  const reopened=new Subtitles(dir);
  reopened.tracks.set(file.version,Promise.resolve([]));
  assert.equal(await reopened.read(file,index),srt.toString());
  const [track]=await reopened.list(file);
  assert.equal(track.format,"srt");
  assert.equal(track.lang,"rus");
  assert.equal(track.hash,undefined);
  await assert.rejects(reopened.read(file,"../outside"),/не найдена/);
  reopened.stop();
});
