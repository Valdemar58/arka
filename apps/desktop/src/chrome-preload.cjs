// Narrow account bridge; secrets and filesystem access remain in the main process.
const { ipcRenderer, contextBridge } = require("electron");
contextBridge.exposeInMainWorld("homeTheaterDesktop", Object.freeze({
  linkDevice: () => ipcRenderer.invoke("desktop-link-device"),
  unlinkDevice: () => ipcRenderer.invoke("desktop-unlink-device"),
  deviceInfo: () => ipcRenderer.invoke("desktop-device-info"),
  openLocalLibrary: () => ipcRenderer.send("desktop-local-library"),
}));
window.addEventListener("DOMContentLoaded", () => {
  if (window.top !== window) return;
  const playback=()=>ipcRenderer.send("desktop-playback-state",[...document.querySelectorAll("video")].some(v=>!v.paused&&!v.ended));
  for(const event of ["play","pause","ended","emptied"])document.addEventListener(event,playback,true);
  playback();
  const chrome = document.createElement("div");
  chrome.id = "home-theater-chrome";
  const root = chrome.attachShadow({mode:"closed"});
  root.innerHTML = `<style>
    :host{position:fixed;inset:0 0 auto;height:40px;z-index:2147483647;background:#111827;color:#d1d5db;font:12px system-ui;-webkit-app-region:drag;user-select:none}
    nav{height:40px;display:flex;align-items:center;gap:2px;padding:0 150px 0 8px}
    button{height:32px;padding:0 10px;display:flex;align-items:center;gap:10px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;-webkit-app-region:no-drag;cursor:pointer;white-space:nowrap}
    button:hover{background:#1f2937;color:#fff}button:focus-visible{outline:2px solid #b4b8f6;outline-offset:-2px}
    button:disabled{opacity:.35;cursor:default}button:disabled:hover{background:transparent;color:inherit}
    #back{width:36px;padding:0;justify-content:center;flex-shrink:0}
    svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.5}
    #menu{min-width:0}#server{overflow:hidden;text-overflow:ellipsis;max-width:55vw}
    [hidden]{display:none!important}
    #download-queue{position:relative;display:grid;place-items:center;flex:0 0 36px;padding:0}
    #download-queue[aria-expanded=true]{background:#263349;color:#c6c2ff}
    #download-count{position:absolute;inset:1px 1px auto auto;min-width:14px;padding:0 2px;border-radius:8px;background:#655bd3;color:white;font-size:10px;font-weight:600;line-height:14px;box-shadow:0 0 0 2px #111827}
    #download-panel{position:absolute;top:42px;width:min(334px,calc(100vw - 16px));max-height:calc(100vh - 54px);box-sizing:border-box;overflow:auto;background:#182234;border:1px solid #303c53;border-radius:10px;box-shadow:0 12px 30px rgb(5 10 20/.32);color:#e8ecf5;-webkit-app-region:no-drag;animation:queue-enter 150ms ease-out}
    @keyframes queue-enter{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:translateY(0)}}
    @media(prefers-reduced-motion:reduce){#download-panel{animation:none}}
    #download-panel h2,#download-panel h3,#download-panel p{margin:0}
    #download-panel h2{font-size:14px;font-weight:600}
    #download-panel h3{display:flex;justify-content:space-between;gap:8px;color:#a8b5cc;font-size:12px;font-weight:500}
    #download-panel header,#download-panel section,#download-panel footer{padding:9px 11px}
    #download-panel header p,#download-panel small,#download-panel .queue-empty{color:#a8b5cc;font-size:12px}
    #download-panel section,#download-panel footer{border-top:1px solid #303c53}
    .queue-row{display:grid;gap:4px;width:100%;height:auto;min-height:42px;box-sizing:border-box;margin-top:3px;padding:5px 3px;text-align:left;white-space:normal}
    .queue-row strong,.queue-row small{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .queue-meter{display:flex;height:5px;border-radius:6px;overflow:hidden;background:#29364d}
    .queue-meter span{display:flex}
    .queue-meter span:first-child{width:80%}
    .queue-meter span:last-child{width:20%;margin-left:2px}
    .queue-meter b{display:block;background:#8b82f4}
    .queue-meter span:last-child b{background:#80d9b0}
    #download-panel footer{display:flex;justify-content:flex-end}
    #download-panel footer button{color:#b9b4ff}
  </style><nav aria-label="Навигация приложения"><button id="back" aria-label="Назад" title="Назад (Alt+←)" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg></button><button id="menu" aria-label="Выбрать сервер" aria-haspopup="menu"><span id="server">home_theater</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button><button id="download-queue" aria-label="Очередь загрузок этого компьютера" title="Очередь загрузок этого компьютера" aria-expanded="false" aria-controls="download-panel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" stroke-linecap="round" stroke-linejoin="round"/></svg><span id="download-count" aria-hidden="true" hidden></span></button></nav><section id="download-panel" aria-label="Очередь загрузок" hidden></section>`;
  root.querySelector("#menu").addEventListener("click",()=>{closeQueue();ipcRenderer.send("desktop-menu");});
  ipcRenderer.on("desktop-picker-state",(_event,state)=>{const menu=root.querySelector("#menu");menu.setAttribute("aria-expanded",String(!!state.open));if(state.focus)menu.focus();});
  const back = root.querySelector("#back");
  back.addEventListener("click",()=>ipcRenderer.send("desktop-go-back"));
  const queueButton = root.querySelector("#download-queue");
  const queuePanel = root.querySelector("#download-panel");
  const queueCount = root.querySelector("#download-count");
  const queueStates={downloading:"Скачивание",verifying:"Проверка файлов",downloaded:"Ожидает подготовки",preparing:"Подготовка",paused:"На паузе",error:"Требуется внимание",selecting:"Выберите серии",queued:"В очереди"};
  const rate = value => value >= 1e6 ? `${(value/1e6).toLocaleString("ru-RU",{maximumFractionDigits:1})} МБ/с` : `${Math.round(value/1000)} КБ/с`;
  const element = (tag,text,className) => {
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(className)node.className=className;
    return node;
  };
  let queueModel = null, queueRequest=false;
  function closeQueue(focus=false){
    if(queuePanel.hidden)return;
    queuePanel.hidden=true;
    queueButton.setAttribute("aria-expanded","false");
    if(focus)queueButton.focus();
  }
  function navigateQueue(title){
    closeQueue();
    ipcRenderer.send("desktop-open-downloads",title);
  }
  function queueGroup(title,items,active,speed){
    const section=element("section");
    const heading=element("h3");
    heading.append(element("span",title+` · ${items.length}`));
    if(speed>0)heading.append(element("span",rate(speed)));
    section.append(heading);
    for(const item of items){
      const row=element("button",null,"queue-row");
      row.type="button";row.dataset.focus=item.id;row.title=item.name;
      const episodes=item.episodes.length===1?`Серия ${item.episodes[0]} · `:item.episodes.length?`Серий: ${item.episodes.length} · `:"";
      const phase=queueStates[item.state]||"В очереди";
      const percent=item.state==="downloading"?` ${item.download}%`:item.state==="preparing"?` ${item.preparation}%`:"";
      row.append(element("strong",item.name),element("small",episodes+phase+percent+(item.speed>0?` · ${rate(item.speed)}`:"")));
      if(active){
        const meter=element("div",null,"queue-meter");
        meter.setAttribute("role","img");
        meter.setAttribute("aria-label",`Скачано ${item.download}%, подготовлено ${item.preparation}%`);
        for(const value of [item.download,item.preparation]){
          const track=element("span"),fill=element("b");fill.style.width=value+"%";track.append(fill);meter.append(track);
        }
        row.append(meter);
      }
      row.onclick=()=>navigateQueue(item.title);
      section.append(row);
    }
    return section;
  }
  function placeQueue(){
    if(queuePanel.hidden)return;
    const left=queueButton.getBoundingClientRect().left;
    queuePanel.style.left=Math.max(8,Math.min(left,innerWidth-queuePanel.offsetWidth-8))+"px";
  }
  function renderQueue(){
    const focus=root.activeElement?.dataset.focus;
    const scroll=queuePanel.scrollTop;
    const header=element("header"),footer=element("footer");
    header.append(element("h2","Загрузки"),element("p",queueModel?.label ? `Этот компьютер · ${queueModel.label}` : "Этот компьютер"));
    const button=element("button",queueModel&&!queueModel.deviceId?"Подключить устройство":queueModel&&!queueModel.hasStorage?"Настроить хранилище":"Открыть загрузки →");
    button.type="button";button.dataset.focus="footer";button.onclick=()=>navigateQueue();footer.append(button);
    queuePanel.replaceChildren(header);
    if(queueModel?.active.length)queuePanel.append(queueGroup("В работе",queueModel.active,true,queueModel.speed));
    if(queueModel?.waiting.length)queuePanel.append(queueGroup("В очереди",queueModel.waiting,false,0));
    if(!queueModel?.active.length&&!queueModel?.waiting.length){
      const empty=element("section",queueModel?"Нет активных загрузок":"Проверяем очередь…","queue-empty");
      queuePanel.append(empty);
    }
    queuePanel.append(footer);
    queuePanel.scrollTop=scroll;
    if(focus)[...queuePanel.querySelectorAll("button")].find(node=>node.dataset.focus===focus)?.focus({preventScroll:true});
    placeQueue();
  }
  async function refreshQueue(){
    if(queueRequest||document.hidden)return;
    queueRequest=true;
    try{
      const next=await ipcRenderer.invoke("desktop-download-queue");
      const changed=JSON.stringify(next)!==JSON.stringify(queueModel);
      queueModel=next;
      const running=next.active.length, waiting=next.waiting.length;
      const count=running||next.waiting.filter(item=>item.state==="queued").length;
      queueCount.hidden=!count;queueCount.textContent=count>99?"99+":String(count);
      const label=running||waiting?`Загрузки этого компьютера · в работе ${running} · в очереди ${waiting}`:"Очередь загрузок этого компьютера";
      queueButton.title=label;queueButton.setAttribute("aria-label",label);
      if(changed&&!queuePanel.hidden)renderQueue();
    }catch{
      if(!queueModel&&!queuePanel.hidden){renderQueue();queuePanel.querySelector(".queue-empty").textContent="Не удалось обновить очередь.";}
    }finally{queueRequest=false;}
  }
  queueButton.addEventListener("click",()=>{
    if(!queuePanel.hidden){closeQueue(true);return;}
    ipcRenderer.send("desktop-dismiss-picker");
    queuePanel.hidden=false;
    queueButton.setAttribute("aria-expanded","true");
    renderQueue();
    void refreshQueue();
  });
  document.addEventListener("pointerdown",event=>{if(!event.composedPath().includes(chrome)){closeQueue();ipcRenderer.send("desktop-dismiss-picker");}});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"){closeQueue(true);ipcRenderer.send("desktop-dismiss-picker");}});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)closeQueue();else void refreshQueue();});
  const queueTimer=setInterval(refreshQueue,2500);
  window.addEventListener("pagehide",()=>clearInterval(queueTimer),{once:true});
  window.addEventListener("resize",placeQueue);
  void refreshQueue();
  ipcRenderer.on("desktop-navigation-state",(_event,state)=>{back.disabled=!state?.canGoBack;const label=root.querySelector("#server");label.textContent=state?.server||"home_theater";label.title=label.textContent;});
  const style = document.createElement("style");
  style.textContent = `html{padding-top:40px;scroll-padding-top:120px}body{min-height:calc(100vh - 40px)!important}.app-header{top:40px!important}aside.fixed{top:40px!important;height:calc(100dvh - 40px)!important}html:is(:fullscreen,:has(:fullscreen)){padding-top:0}html:is(:fullscreen,:has(:fullscreen)) #home-theater-chrome{display:none}`;
  document.head.append(style);
  document.body.append(chrome);
  const dragLayout=()=>ipcRenderer.send("desktop-chrome-layout",{left:Math.ceil(queueButton.getBoundingClientRect().right)+8,visible:!document.fullscreenElement});
  new ResizeObserver(dragLayout).observe(root.querySelector('#menu'));
  window.addEventListener('resize',dragLayout);
  document.addEventListener('fullscreenchange',()=>{closeQueue();dragLayout();});
  dragLayout();
  ipcRenderer.send("desktop-navigation-ready");
});
