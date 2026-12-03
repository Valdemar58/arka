const $ = id => document.getElementById(id);
const settings = new URLSearchParams(location.search).has("settings");
const mb = bytes => (Math.max(0, bytes || 0) / 1024 ** 2).toLocaleString("ru-RU", {minimumFractionDigits: 1, maximumFractionDigits: 1}) + " МиБ";
let state = {status:"checking"};
let acting = false;
let branchSaved = false;
let pendingRender = false;

const updateHeadings = {
  checking: "Проверяем обновления",
  downloading: "Загружаем обновление",
  installing: "Устанавливаем обновление",
  error: "Не удалось обновить приложение",
};

function failureFor(s) {
  if (s.status === "error") {
    const reasons = {
      UPDATE_TIMEOUT: "Источник обновлений не ответил вовремя",
      INVALID_UPDATE_SETTINGS: "Настройки ветки повреждены",
      UPDATE_CHANNEL_MISMATCH: "Для выбранной ветки получена другая сборка",
      INSTALL_NOT_COMPLETED: "Предыдущая установка не завершилась",
      ERR_UPDATER_CHECKSUM_MISMATCH: "Установщик не прошёл проверку",
    };
    return {reason:reasons[s.code] || "Обновление не завершилось", message:s.error, update:true};
  }
  if (s.compatibility?.status === "checking") return null;
  if (s.compatibility?.status !== "blocked" && !s.connectionErrorVisible) return null;
  const reasons = {
    SERVER_CONNECTION_TIMEOUT: "Сервер не ответил вовремя",
    SERVER_NETWORK_ERROR: "Не удалось установить HTTPS-соединение",
    SERVER_CHECK_FAILED: "Сервер не прошёл проверку",
  };
  return {
    reason:reasons[s.compatibility?.code] || "Подключение не завершилось",
    message:s.compatibility?.error || s.networkError || "Повторите подключение или выберите другой сервер.",
    update:false,
  };
}

function render(s) {
  state = s;
  const failure = settings ? null : failureFor(s);
  const checking = s.status === "checking";
  const downloading = s.status === "downloading";
  const installing = s.status === "installing";
  const updating = checking || downloading || installing;
  const serverLabel = s.server?.name || s.server?.address;
  const hasServer = Boolean(s.server?.address);
  const updateFailure = failure?.update === true;
  const connectionFailure = Boolean(failure && !failure.update);
  const validating = s.compatibility?.phase === "validating";
  const proxy = s.compatibility?.route === "proxy";

  $("startup").hidden = settings;
  $("settings").hidden = !settings;
  $("back").hidden = !settings;
  $("heading").textContent = connectionFailure ? "Не удалось подключиться" :
    checking && s.detail === "downloaded" ? "Проверяем последнюю версию" :
    updateHeadings[s.status] || "Подключаемся к серверу";
  $("detail").textContent = connectionFailure ? "Не удалось открыть выбранный сервер." :
    updateFailure ? "Подключение станет доступно после проверки обновлений." :
    downloading ? `Версия ${s.version} → ${s.target}` :
    installing ? "Приложение откроется снова после установки." :
    checking ? "Проверяем, доступна ли новая версия приложения." :
    "Проверяем соединение и совместимость приложения.";
  $("status").hidden = settings || Boolean(failure) || downloading;
  $("context").textContent = checking ? "Получаем данные о выпуске" :
    installing ? "Готовим перезапуск" :
    validating ? "Проверяем совместимость" :
    s.compatibility?.attempt === 2 ? "Повторяем подключение" :
    proxy ? "Подключаемся через системный прокси" :
    serverLabel || "Готовим подключение";

  $("download").hidden = !downloading;
  $("progress").value = s.progress || 0;
  $("transfer").textContent = `${Math.floor(s.progress || 0)}% · ${mb(s.transferred)} из ${mb(s.total)}`;
  $("failure").hidden = !failure;
  $("reason").textContent = failure?.reason || "";
  $("error").textContent = failure?.message || "";
  $("server").hidden = !connectionFailure || !hasServer;
  $("server-name").textContent = s.server?.name || "";
  $("server-name").hidden = !s.server?.name || s.server.name === s.server.address;
  $("server-address").textContent = s.server?.address || "";
  $("version").textContent = s.version || "";

  const branch = s.channel === "preview" ? "preview" : "stable";
  $("channel").value = branch;
  $("channel").disabled = acting || updating || (!s.runtimeReady && s.status !== "error");
  $("branch-note").textContent = branch === "preview" ? "Новые функции до стабильного выпуска." : "Только финальные версии приложения.";
  $("settings-status").hidden = !branchSaved;
  $("settings-status").textContent = branchSaved ? "Ветка сохранена. Проверка начнётся при следующем запуске." : "";
  $("primary").hidden = settings ? !s.runtimeReady || s.status === "development" : !(updateFailure || connectionFailure);
  $("primary").textContent = settings ? "Перезапустить и проверить" : updateFailure ? "Повторить проверку" : "Повторить подключение";
  $("choose").hidden = !connectionFailure;
  $("preferences").hidden = !updateFailure && !connectionFailure;
  $("releases").hidden = !updateFailure;
  $("local").hidden = !connectionFailure || !s.runtimeReady;
  $("primary").disabled = acting;
  $("back").disabled = acting;
}

function update(s) {
  state = s;
  if (pendingRender) return;
  pendingRender = true;
  requestAnimationFrame(() => { pendingRender = false; render(state); });
}

async function call(action, data) {
  if (acting) return;
  acting = true;
  $("action-error").hidden = true;
  render(state);
  try {
    const result = await window.host.call(action, data);
    if (action === "setup-update-channel" && result?.channel) {
      branchSaved = true;
      state = {...state, channel:result.channel};
    }
  } catch (e) {
    const message = e.message.replace(/^Error invoking remote method 'host': Error: /, "");
    if (failureFor(state)?.message !== message) {
      $("action-error").textContent = message;
      $("action-error").hidden = false;
    }
  } finally {
    acting = false;
    render(state);
  }
}

$("choose").onclick = () => call("setup-server-picker");
$("local").onclick = () => call("setup-local-library");
$("back").onclick = () => call("setup-update-return");
$("preferences").onclick = () => call("setup-updates-panel");
$("primary").onclick = () => call(settings ? "setup-update-restart" : failureFor(state)?.update ? "setup-update-retry" : "setup-connection-retry");
$("releases").onclick = () => call("setup-open-releases");
$("channel").onchange = e => call("setup-update-channel", {channel:e.target.value});

const strip = document.createElement("div");
strip.className = "native-drag-strip";
strip.hidden = true;
strip.setAttribute("aria-hidden", "true");
document.body.append(strip);
window.host.onChromeDrag?.(s => {
  strip.style.left = s.left + "px";
  strip.hidden = !s.visible;
});
void window.host.call("setup-loading-ready");
render(state);
let receivedState = false;
window.host.onUpdate?.(s => { receivedState = true; update(s); });
window.host.call("setup-update-state").then(s => {
  if (!receivedState) update(s);
}).catch(e => {
  if (!receivedState) update({status:"error",error:e.message});
});
