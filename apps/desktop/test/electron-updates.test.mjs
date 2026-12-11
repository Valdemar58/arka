import {test} from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {ElectronUpdates} from "../src/electron-updates.mjs";
import {legacyUpdateFeed} from "../src/updates.mjs";

test("real updater adapter enables verified differential updates without enabling web installers or downgrades",async()=>{
  const engine=new EventEmitter();
  const adapter=new ElectronUpdates(engine);
  await adapter.configure("preview");
  assert.equal(engine.disableDifferentialDownload,false);
  assert.equal(engine.disableWebInstaller,true);
  assert.equal(engine.autoDownload,false);
  assert.equal(engine.autoInstallOnAppQuit,false);
  assert.equal(engine.allowDowngrade,false);
  assert.equal(engine.channel,"preview");
});

test("a missing canonical pointer retries the legacy feed with the same channel and download provider",async()=>{
  const engine=new EventEmitter(), switched=[];
  engine.setFeedURL=options=>switched.push(options);
  engine.checkForUpdates=async()=>{
    if(!switched.length)throw Object.assign(Error("404"),{code:"ERR_UPDATER_CHANNEL_FILE_NOT_FOUND"});
    return {updateInfo:{version:"1.0.0-rc.2"}};
  };
  const adapter=new ElectronUpdates(engine);await adapter.configure("preview");
  assert.equal((await adapter.check()).version,"1.0.0-rc.2");
  await adapter.check();
  assert.deepEqual(switched,[{provider:"generic",url:legacyUpdateFeed,useMultipleRangeRequest:false}]);
  assert.equal(engine.channel,"preview");assert.equal(engine.allowDowngrade,false);
  engine.checkForUpdates=async()=>{throw Error("Invalid manifest")};
  await assert.rejects(new ElectronUpdates(engine).check(),/Invalid manifest/);
  assert.equal(switched.length,1);
});
