import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, mkdir, writeFile, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Profiles} from "../src/profiles.mjs";
import {moveOfficialProfile, nextOrigin, previousOrigin, savedOfficialAddress} from "../src/server-move.mjs";

const info = {service:"home_theater", desktopProtocol:2, canonicalOrigin:nextOrigin};
for (const legacy of [true,false]) {
  test("cutover preserves persisted device, session partition and media locations (legacy="+legacy+")",async t=>{
    const dir=await mkdtemp(join(tmpdir(),"arka-move-"));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const profiles=new Profiles(dir);
    if (!legacy) profiles.ensure("https://pivocinemadev.duckdns.org","Dev");
    const p=profiles.ensure(previousOrigin,legacy?"Пивосинема":"Мой сервер");
    p.settings={server:previousOrigin,approved:true,deviceId:"device-1",secret:"encrypted"};
    p.wizard={step:"done"};
    profiles.data.activeId=p.id;
    await profiles.save();
    const directory=profiles.directoryFor(), partition=profiles.partition();
    await mkdir(join(directory,"downloads"),{recursive:true});
    const jobs=join(directory,"downloads","downloads.json");
    await writeFile(jobs,'[{"id":"queued"}]');
    const cookie={name:"anime_calendar_session",value:"test-session",httpOnly:true,secure:true,hostOnly:true,path:"/",sameSite:"lax"};
    const writes=[],urls=[];
    await moveOfficialProfile(profiles,async(url,options)=>{
      urls.push(url);assert.equal(options.credentials,"omit");assert.equal(options.redirect,"error");
      return Response.json(info);
    },profile=>{
      assert.equal(profile.id,p.id);
      return {get:async filter=>filter.url===previousOrigin?[cookie]:[],set:async value=>writes.push(value),flushStore:async()=>{}};
    });
    const after=new Profiles(dir);await after.load();
    assert.deepEqual(urls,[previousOrigin,nextOrigin].map(s=>s+"/api/desktop/info"));
    assert.equal(writes.length,1);assert.equal(writes[0].url,nextOrigin);assert.equal(writes[0].value,cookie.value);
    assert.equal(after.active.id,p.id);assert.equal(after.active.origin,nextOrigin);assert.equal(after.active.name,legacy?"Arka":"Мой сервер");
    assert.deepEqual(after.active.settings,{...p.settings,server:nextOrigin,secret:"encrypted",deviceId:"device-1",approved:true});
    assert.equal(after.directoryFor(),directory);assert.equal(after.partition(),partition);assert.equal(await readFile(jobs,"utf8"),'[{"id":"queued"}]');
    assert.equal(savedOfficialAddress(after.list(),previousOrigin),nextOrigin);
    await moveOfficialProfile(after,()=>assert.fail("repeat migration"),()=>assert.fail());
  });
}

test("DNS alone, an incompatible target, and two existing accounts never transfer credentials",async()=>{
  const profiles=new Profiles(".");profiles.ensure(previousOrigin,"ПК");
  for(const [old,target] of [[{},info],[info,{}],[info,{...info,service:"other"}],[{...info,canonicalOrigin:"https://other.example"},info]]){
    await moveOfficialProfile(profiles,async url=>Response.json(url.startsWith(previousOrigin)?old:target),()=>assert.fail());
    assert.equal(profiles.list()[0].origin,previousOrigin);
  }
  profiles.ensure(nextOrigin,"Второй аккаунт");
  await moveOfficialProfile(profiles,()=>assert.fail(),()=>assert.fail());
  for(const origin of [previousOrigin,nextOrigin,"https://custom.example"])assert.equal(savedOfficialAddress(profiles.list(),origin),origin);
});
