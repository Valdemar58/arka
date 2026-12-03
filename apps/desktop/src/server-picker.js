export const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statusLabels = {
  unknown: "Доступность ещё не проверена",
  online: "Сервер доступен",
  offline: "Сервер не ответил на последнюю проверку",
  incompatible: "Сервер отвечает, но несовместим с этой версией приложения",
};
// Shared by the trusted title-bar popup and the first-run screen.
export function serverPicker({profiles,active,availability={},onSelect,onAdd,onDisconnect,onUpdates}){
  const panel=document.createElement("div");panel.className="r5-picker-panel";panel.setAttribute("role","menu");panel.setAttribute("aria-label","Серверы");
  const announcer=document.createElement("span");
  announcer.className="r5-picker-announcer";
  announcer.setAttribute("role","status");
  const rows=new Map();
  let switching=false;
  function update(row, status) {
    const message = row.busy ? "Проверяем подключение…" : row.error || statusLabels[status];
    row.button.dataset.availability = status;
    row.button.setAttribute("aria-busy", String(row.busy));
    row.button.title = message;
    row.button.setAttribute("aria-description", message);
    row.button.querySelector(".r5-picker-progress").hidden = !row.busy;
    row.button.querySelector(".r5-picker-failed").hidden = row.busy || !row.error;
  }
  panel.setAvailability = snapshot => {
    for (const [origin, row] of rows) update(row, snapshot[origin] ?? "unknown");
  };
  panel.selectServer = async (profile, confirm = false) => {
    const row = rows.get(profile.origin);
    if (switching || !row) return;
    if (profile.id === active) return onSelect(profile, confirm);
    switching = row.busy = true;
    row.error = "";
    update(row, row.button.dataset.availability);
    announcer.textContent = "Проверяем подключение к серверу " + profile.name;
    try {
      await onSelect(profile, confirm);
      announcer.textContent = "";
    } catch (error) {
      row.error = error.message.replace(/^Error invoking remote method 'host': Error: /, "") + " Повторите нажатием на сервер.";
      announcer.textContent = row.error;
    } finally {
      switching = row.busy = false;
      update(row, row.button.dataset.availability);
    }
  };
  const heading=document.createElement("p");heading.className="r5-picker-heading";heading.textContent="Ваши серверы";panel.append(heading);
  for(const p of profiles){
    const button=document.createElement("button");
    button.type="button";
    button.className="r5-server-row";
    button.setAttribute("role","menuitemradio");
    button.setAttribute("aria-checked",String(p.id===active));
    button.innerHTML=`<span class="r5-server-symbol" aria-hidden="true">${icon('server')}<span class="r5-server-dot"></span></span><span class="r5-server-copy"><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(new URL(p.origin).host)}</small></span><span class="r5-picker-indicator" aria-hidden="true">${p.id===active?icon('check'):''}<span class="r5-spinner r5-picker-progress" hidden></span><span class="r5-picker-failed" hidden>${icon('circle-alert')}</span></span>`;
    button.onclick=()=>panel.selectServer(p);
    rows.set(p.origin,{button,busy:false,error:""});
    panel.append(button);
  }
  const line=document.createElement("div");line.className="r5-picker-divider";panel.append(line);
  const add=document.createElement("button");add.type="button";add.className="r5-server-row";add.setAttribute("role","menuitem");add.innerHTML=`<span class="r5-server-symbol">${icon('plus')}</span><span class="r5-server-copy"><strong>Добавить сервер</strong><small>Подключиться по своему адресу</small></span>`;add.onclick=()=>{if(!switching)onAdd();};panel.append(add);
  if(onUpdates){const updates=document.createElement('button');updates.type='button';updates.className='r5-disconnect';updates.setAttribute('role','menuitem');updates.textContent='Обновления приложения';updates.onclick=()=>{if(!switching)onUpdates();};panel.append(updates);}
  if(onDisconnect&&active){const disconnect=document.createElement('button');disconnect.type='button';disconnect.className='r5-disconnect';disconnect.setAttribute('role','menuitem');disconnect.textContent='Отключить сервер';disconnect.onclick=()=>{if(!switching)onDisconnect();};panel.append(disconnect);}
  panel.dataset.keyboard='false';panel.addEventListener('pointerdown',()=>{panel.dataset.keyboard='false';});
  panel.addEventListener("keydown",e=>{panel.dataset.keyboard='true';const buttons=[...panel.querySelectorAll("button")],i=buttons.indexOf(e.target.closest("button"));if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}});
  panel.append(announcer);
  panel.setAvailability(availability);
  return panel;
}
// Small, consistent local chrome icons; no network or third-party script loading.
export function icon(name){const paths={server:'<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01"/>',check:'<path d="m5 12 4 4L19 6"/>',plus:'<path d="M12 5v14M5 12h14"/>','arrow-right':'<path d="M5 12h14m-6-6 6 6-6 6"/>','arrow-left':'<path d="M19 12H5m6-6-6 6 6 6"/>','chevron-down':'<path d="m6 9 6 6 6-6"/>',play:'<path d="m8 4 12 8-12 8Z"/>',pause:'<path d="M8 4v16M16 4v16"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-4a6 6 0 0 1 12 0v4m2-16a3 3 0 0 1 0 6m2 3a6 6 0 0 1 2 5"/>','calendar-days':'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 11h18"/>',clapperboard:'<rect x="3" y="9" width="18" height="12" rx="2"/><path d="m3 9-1-5 18-3 1 5ZM7 3l4 4m3-5 4 4"/>',monitor:'<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8m-4-4v4"/>','book-open':'<path d="M12 5v16M2 3c4 0 7 0 10 2 3-2 6-2 10-2v16c-5 0-7 0-10 2-3-2-5-2-10-2Z"/>',lock:'<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>','circle-alert':'<circle cx="12" cy="12" r="10"/><path d="M12 7v6m0 3h.01"/>','circle-check':'<circle cx="12" cy="12" r="10"/><path d="m7 12 3 3 7-7"/>',globe:'<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/>'};return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||paths.server}</svg>`;}
