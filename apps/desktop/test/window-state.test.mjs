import {test} from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {rememberWindow,restoreWindow} from "../src/window-state.mjs";

test("restore the main window across close, maximize, minimize and player fullscreen",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"arka-window-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const display={workArea:{x:-1920,y:0,width:1920,height:1040}};
  const screen={getDisplayMatching:()=>display,getPrimaryDisplay:()=>display};
  const restore=()=>restoreWindow(dir,screen);
  const bounds={x:-1800,y:25,width:1075,height:720};
  const win=Object.assign(new EventEmitter(),{
    getNormalBounds:()=>bounds,isMaximized:()=>false,isFullScreen:()=>false,isMinimized:()=>false,
  });
  assert.equal(restore().options.width,1280);
  rememberWindow(win,dir);win.emit("close");
  assert.deepEqual(restore(),{options:{...bounds,minWidth:360,minHeight:500},maximized:false});
  win.isMaximized=()=>true;win.emit("maximize");
  win.isMinimized=()=>true;win.isMaximized=()=>false;
  win.getNormalBounds=()=>{throw Error("transient window geometry")};
  win.emit("close");assert.equal(restore().maximized,true);
  win.isMinimized=()=>false;win.isFullScreen=()=>true;
  win.emit("close");assert.equal(restore().options.width,bounds.width);
  display.workArea={x:0,y:0,width:960,height:600};
  assert.deepEqual(restore().options,{x:0,y:0,width:960,height:600,minWidth:360,minHeight:500});
  await writeFile(join(dir,"window-state.json"),"invalid");
  assert.deepEqual(restore(),{options:{width:960,height:600,minWidth:360,minHeight:500},maximized:false});
});
