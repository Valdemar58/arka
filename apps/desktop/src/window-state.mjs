import {readFileSync, renameSync, writeFileSync} from "node:fs";
import {join} from "node:path";

const minimum = {width:360,height:500};
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));

export function restoreWindow(directory,screen) {
  let saved;
  const file=join(directory,"window-state.json");
  try {
    const data=JSON.parse(readFileSync(file,"utf8"));
    const b=data.bounds;
    if ([b.x,b.y,b.width,b.height].every(n=>Number.isInteger(n) && Math.abs(n)<2**30)
        && b.width>0 && b.height>0) saved=data;
  } catch { /* First launch or unreadable preferences. */ }

  const b=saved?.bounds;
  const area=b ? screen.getDisplayMatching(b).workArea : screen.getPrimaryDisplay().workArea;
  const minWidth=Math.min(minimum.width,area.width), minHeight=Math.min(minimum.height,area.height);
  const width=clamp(b?.width??1280,minWidth,area.width), height=clamp(b?.height??800,minHeight,area.height);
  const options={width,height,minWidth,minHeight};
  if (b) {
    options.x=clamp(b.x,area.x,area.x+area.width-width);
    options.y=clamp(b.y,area.y,area.y+area.height-height);
  }
  return {options,maximized:saved?.maximized===true};
}

export function rememberWindow(win,directory) {
  const file=join(directory,"window-state.json");
  let bounds=win.getNormalBounds();
  let maximized=win.isMaximized();
  function capture() {
    if (win.isMinimized() || win.isFullScreen()) return;
    maximized=win.isMaximized();
    bounds=win.getNormalBounds();
  }
  function save() {
    capture();
    try {
      // The window can be the last one alive. Finish this small write before Electron exits.
      writeFileSync(file+".tmp",JSON.stringify({bounds,maximized}),{mode:0o600});
      renameSync(file+".tmp",file);
    } catch { /* The window must still close when the preferences directory is read-only. */ }
  }
  for (const event of ["resize","move","maximize","unmaximize","restore"]) win.on(event,capture);
  win.on("close",save);
  win.on("session-end",save);
}
