import assert from "node:assert/strict";
import test from "node:test";
import { downloadQueue } from "../src/download-queue.mjs";

test("the desktop queue includes local work and server requests without duplicating jobs", () => {
  const jobs = [
    {id:"downloading",title:1,titleName:"Тайтл",state:"downloading",speed:1000,files:[
      {selected:true,bytes:100,downloaded:100,prepareState:"ready",episode:1},
      {selected:true,bytes:300,downloaded:150,prepareProgress:0,episode:2},
      {selected:false,bytes:500,downloaded:500,episode:3},
    ]},
    {id:"complete",title:2,titleName:"Завершён",state:"ready",files:[]},
    {id:"paused",title:2,titleName:"Пауза",state:"paused",files:[]},
  ];
  const commands = [
    {id:"duplicate",kind:"extend",payload:{job:"downloading"}},
    {id:"pending",kind:"inspect",payload:{title:3,titleName:"Ждёт загрузки",episodes:[4,5]}},
    {id:"settings",kind:"storage-default",payload:{title:4}},
  ];
  const result = downloadQueue({ jobs, view: job => job },{deviceId:"this-pc",label:"Дом",hasStorage:true,commands});
  assert.equal(result.deviceId,"this-pc");
  assert.equal(result.speed,1000);
  assert.deepEqual(result.active.map(item=>[item.id,item.download,item.preparation,item.episodes]),[["downloading",63,25,[1,2]]]);
  assert.deepEqual(result.waiting.map(item=>[item.id,item.state]),[["paused","paused"],["pending","queued"]]);
});
