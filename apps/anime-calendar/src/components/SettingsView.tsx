"use client";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, useMe } from "@/lib/client";
import { formatDateTime } from "@/lib/time";
import { WatchHistorySettings } from "./WatchHistorySettings";
import { SystemModulesCard } from "./SystemModulesCard";
import { AnilibCard } from "./AnilibCard";
import { AnimegoImportView } from "./AnimegoImportView";
import { DesktopUpdatesCard } from "./DesktopUpdatesCard";
import { CurrentDesktopDevice } from "./CurrentDesktopDevice";
import { Devices } from "./Devices";
import { LlmCard } from "./LlmCard";
import { BridgesCard } from "./books/BridgesCard";
import { ProvidersCard } from "./books/ProvidersCard";
import { Badge, Button, ErrorBox, Skel, SkelText } from "./ui";
import { SectionLoadError } from "./SectionLoadError";

type SyncStats = { pushed: number; pulled: number; imported: number; removed: number; skipped: number };

function Card({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="min-w-0 scroll-mt-32 rounded-xl bg-gray-800/60 p-4 sm:p-6 ring-1 ring-gray-700">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const appSections = [
  ["updates", "Обновления"], ["integrations", "Интеграции"], ["devices", "Устройства"],
  ["history", "Прогресс и история"], ["time", "Время"],
];
const serverSections = [
  ["components", "Компоненты"], ["providers", "Провайдеры глав"], ["bridges", "Мосты"],
  ["ai", "ИИ"], ["seerr", "Seerr"],
];

function SettingsLayout({ server, admin, children }: { server: boolean; admin: boolean; children: React.ReactNode }) {
  return (
    <div className="page-settings space-y-5">
      <h1 className="text-2xl font-bold sm:text-3xl">Настройки</h1>
      {admin && (
        <nav aria-label="Область настроек" className="flex flex-wrap gap-1">
          {[{ href: "/settings", label: "Приложение", active: !server },
            { href: "/settings?scope=server", label: "Сервер", active: server }].map(({ href, label, active }) => (
            <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm ${active ? "bg-accent-500/15 text-accent-200" : "text-gray-400 hover:bg-gray-800 hover:text-gray-100"}`}>{label}</Link>
          ))}
        </nav>
      )}
      <div className="grid min-w-0 gap-4 md:grid-cols-[10rem_minmax(0,1fr)] md:gap-6">
        <nav aria-label="Категории настроек" className="flex flex-wrap self-start gap-1 md:sticky md:top-32 md:flex-col">
          {(server ? serverSections : appSections).map(([id, name]) =>
            <a key={id} href={`#${id}`} className="rounded-lg px-3 py-2 text-sm text-gray-400 hover:bg-gray-800 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-accent-300">{name}</a>
          )}
        </nav>
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
    </div>
  );
}

export function SettingsView({ server = false }: { server?: boolean }) {
  const { data: me, error: accountError, isFetching, refetch } = useMe();
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);

  const settingsReady = Boolean(me);
  useEffect(() => {
    if (!settingsReady || !location.hash) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [settingsReady, server]);

  if (!me) return (
    <SettingsLayout server={false} admin={false}>
      {accountError ? <SectionLoadError title="Не удалось загрузить настройки" error={accountError} retry={() => void refetch()} busy={isFetching} /> : (
        <div aria-busy="true" aria-label="Загружаем настройки" className="space-y-4">
          <Card title="Обновления"><SkelText lines={2} className="max-w-sm" /></Card>
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Интеграции</h2>
            <Card title="Shikimori"><SkelText lines={2} /><Skel className="mt-4 h-9 w-40" /></Card>
            <Card title="Устройства"><SkelText lines={2} className="max-w-sm" /></Card>
          </div>
        </div>
      )}
    </SettingsLayout>
  );
  const s = me.shikimori;

  const run = async (name: string, fn: () => Promise<string>) => {
    setBusy(name);
    setError(null);
    setMessage(null);
    try {
      setMessage(await fn());
      await qc.invalidateQueries({ queryKey: ["me"] });
      await qc.invalidateQueries({ queryKey: ["list"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };
  const describe = (st: SyncStats) =>
    `Импортировано: ${st.imported}, отправлено: ${st.pushed}, обновлено: ${st.pulled}, удалено: ${st.removed}` +
    (st.skipped ? `, пропущено (нет на AniList): ${st.skipped}` : "");

  const authorize = () =>
    run("authorize", async () => {
      const { url, oob } = await api<{ url: string; oob: boolean }>("/api/shikimori/authorize");
      if (oob) {
        window.open(url, "_blank", "noopener");
        return "Разреши доступ на Shikimori, скопируй код и вставь его ниже";
      }
      window.location.href = url;
      return "";
    });

  if (server && me.isAdmin) return (
    <SettingsLayout server admin>
      <Card id="components" title="Компоненты сервера"><SystemModulesCard /></Card>
      <Card id="providers" title="Провайдеры глав"><ProvidersCard /></Card>
      <Card id="bridges" title="Мосты к расширениям"><BridgesCard /></Card>
      <Card id="ai" title="ИИ"><LlmCard /></Card>
      <Card id="seerr" title="Seerr">
        {me.seerr.configured
          ? <a className="break-all text-sm text-indigo-300 underline" href={me.seerr.url} target="_blank" rel="noreferrer">{me.seerr.url}</a>
          : <p className="text-sm text-gray-400">Seerr отключён. Для подключения задайте <code>SEERR_API_KEY</code>.</p>}
      </Card>
    </SettingsLayout>
  );

  return (
    <SettingsLayout server={false} admin={me.isAdmin}>
      <Card id="updates" title="Обновления"><DesktopUpdatesCard /></Card>
      <div id="integrations" className="scroll-mt-32 space-y-4">
        <h2 className="text-lg font-semibold">Интеграции</h2>
        {error ? <ErrorBox error={error} /> : null}
        {message && <div className="rounded-lg border border-green-500/40 bg-green-500/10 px-4 py-3 text-sm text-green-200">{message}</div>}

        <Card title="Shikimori">
          {!s.configured ? (
            <div className="space-y-2 text-sm text-gray-300">
              <p>Синхронизация Shikimori сейчас недоступна на этом сервере.</p>
              {me.isAdmin && <ol className="list-decimal space-y-1 pl-5 text-gray-400">
                <li>Создать приложение на <a className="text-indigo-300 underline" href={`${s.url}/oauth/applications`} target="_blank" rel="noreferrer">{s.url}/oauth/applications</a> (Redirect URI — две строки: <code>https://&lt;домен&gt;/api/shikimori/callback</code> и <code>urn:ietf:wg:oauth:2.0:oob</code>, права: user_rates).</li>
                <li>Вписать <code>SHIKIMORI_CLIENT_ID</code>, <code>SHIKIMORI_CLIENT_SECRET</code> и <code>SHIKIMORI_APP_NAME</code> в .env.</li>
                <li>Перезапустить: <code>docker compose up -d anime-calendar</code>.</li>
              </ol>}
            </div>
          ) : s.linked ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone="positive">Привязан</Badge>
                <a href={`${s.url}/${s.nickname}`} target="_blank" rel="noreferrer" className="font-medium hover:text-indigo-300">{s.nickname}</a>
                {s.syncedAt && <span className="text-sm text-gray-400">синхронизировано {formatDateTime(s.syncedAt)}</span>}
              </div>
              {s.error && <ErrorBox error={s.error} />}
              <p className="text-sm text-gray-400">
                Изменения отправляются в Shikimori сразу, а изменения с Shikimori подтягиваются каждые 15 минут.
                Статус «Жду выхода» хранится только здесь; в Shikimori он виден как «Запланировано».
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" disabled={Boolean(busy)}
                  onClick={() => run("sync", async () => describe(await api<SyncStats>("/api/shikimori/sync", { method: "POST" })))}>
                  {busy === "sync" ? "Синхронизация…" : "Синхронизировать сейчас"}
                </Button>
                <Button variant="danger" disabled={Boolean(busy)}
                  onClick={() => run("unlink", async () => {
                    await api("/api/shikimori/sync", { method: "DELETE" });
                    return "Shikimori отвязан. Локальные списки остались.";
                  })}>
                  Отвязать
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-gray-300">
                Привяжи аккаунт, чтобы импортировать свои списки с Shikimori и держать их в синхронизации.
              </p>
              <Button variant="primary" onClick={authorize} disabled={Boolean(busy)}>Привязать Shikimori</Button>
              {s.oob && (
                <form className="flex flex-wrap gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run("code", async () => {
                      const res = await api<{ nickname: string; stats: SyncStats }>("/api/shikimori/callback", { method: "POST", json: { code } });
                      setCode("");
                      return `Привязан аккаунт ${res.nickname}. ${describe(res.stats)}`;
                    });
                  }}>
                  <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Код авторизации"
                    className="form-field w-full min-w-0 flex-1 sm:min-w-64 rounded-md px-3 py-2 text-sm" />
                  <Button type="submit" disabled={!code.trim() || Boolean(busy)}>{busy === "code" ? "Импорт…" : "Подтвердить"}</Button>
                </form>
              )}
            </div>
          )}
        </Card>

        <Card title="AniLib">
          <AnilibCard />
        </Card>

        {me.isAdmin && (
          <Card id="animego" title="AnimeGo">
            <details>
              <summary className="cursor-pointer rounded text-sm text-accent-200 focus-visible:outline-2 focus-visible:outline-accent-300">Проверить и импортировать список</summary>
              <div className="mt-4"><AnimegoImportView /></div>
            </details>
          </Card>
        )}
      </div>
      <Card id="devices" title="Устройства">
        <CurrentDesktopDevice />
        <Devices />
      </Card>
      <div id="history" className="scroll-mt-32"><WatchHistorySettings /></div>
      <TimeCard />
    </SettingsLayout>
  );
}

function TimeCard() {
  return (
    <Card id="time" title="Время">
      <p className="text-sm text-gray-300">
        Даты выхода показываются в часовом поясе браузера: <b>{Intl.DateTimeFormat().resolvedOptions().timeZone}</b>.
      </p>
    </Card>
  );
}
