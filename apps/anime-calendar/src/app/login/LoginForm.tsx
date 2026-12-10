"use client";
import Link from "next/link";
import { ArkaLogo } from "@/components/ArkaLogo";
import { useEffect, useState } from "react";
import { Button, ErrorBox } from "@/components/ui";
import { api } from "@/lib/client";
import { safeNext } from "@/lib/accounts";
type TokenInfo = {
  purpose: "invite" | "claim" | "reset";
  name: string | null;
  login: string | null;
  expiresAt: number;
};
const field =
  "form-field mt-1.5 min-h-11 w-full px-3 text-sm text-gray-100";
export function LoginForm({
  mode = "login",
  next = null,
}: {
  mode?: "login" | "register" | "setup";
  next?: string | null;
}) {
  const [login, setLogin] = useState(""),
    [name, setName] = useState(""),
    [password, setPassword] = useState(""),
    [repeat, setRepeat] = useState("");
  const [showRecovery, setShowRecovery] = useState(false);
  const [token, setToken] = useState(""),
    [info, setInfo] = useState<TokenInfo | null>(null),
    [loading, setLoading] = useState(mode === "setup"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (mode !== "setup") return;
    const value =
      new URLSearchParams(location.hash.slice(1)).get("token") || "";
    setToken(value);
    history.replaceState(null, "", location.pathname);
    if (!value) {
      setError(
        new Error("Откройте полную ссылку, которую выдал администратор"),
      );
      setLoading(false);
      return;
    }
    api<TokenInfo>("/api/auth/setup", {
      method: "POST",
      json: { action: "info", token: value },
    })
      .then((v) => {
        setInfo(v);
        setLogin(v.login || "");
        setName(v.name || "");
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [mode]);
  const registration = mode === "register" || info?.purpose === "invite",
    claim = info?.purpose === "claim";
  const setting = registration || claim || info?.purpose === "reset";
  const title =
    mode === "login"
      ? "Вход"
      : registration
        ? "Регистрация"
        : claim
          ? "Настройка аккаунта"
          : info?.purpose === "reset"
            ? "Новый пароль"
            : loading ? "Проверяем ссылку" : "Не удалось открыть ссылку";
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (setting && password !== repeat) {
      setError(new Error("Пароли не совпадают"));
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ pending?: boolean }>(
        registration
          ? "/api/auth/register"
          : mode === "setup"
            ? "/api/auth/setup"
            : "/api/auth/login",
        {
          method: "POST",
          json: { login, name, password, token: token || undefined },
        },
      );
      location.href = result.pending ? "/access" : safeNext(next);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }
  return (
    <main className="min-h-dvh bg-gray-900 px-4 pb-10 pt-[clamp(2rem,10vh,6rem)]">
      <div className="mx-auto w-full max-w-md">
        <Link
          href="/login"
          className="mx-auto mb-7 flex w-fit focus-visible:outline-2 focus-visible:outline-accent-300"
        >
          <ArkaLogo className="h-9 w-auto" />
        </Link>
        <h1 className={mode === "login" ? "sr-only" : "text-2xl font-semibold text-gray-100"}>{title}</h1>
        {loading ? (
          <p role="status" className="py-6 text-sm text-gray-300">
            Проверяем срок действия ссылки…
          </p>
        ) : mode === "setup" && !info ? (
          <><ErrorBox error={error} /><p className="mt-3 text-sm text-gray-300">Попросите администратора прислать новую ссылку.</p></>
        ) : (
          <form onSubmit={submit} className={mode === "login" ? "space-y-4 pt-12" : "space-y-4 pt-4"} aria-label={title}>
            {info?.purpose !== "reset" && (
              <label className="block text-sm text-gray-200">
                Логин
                <input
                  className={field}
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  minLength={3}
                  maxLength={40}
                  pattern={setting ? String.raw`[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,39}` : undefined}
                  title={setting ? "От 3 до 40 символов. Латинские буквы, цифры, точка, дефис или подчёркивание." : undefined}
                />

              </label>
            )}
            <div className="relative">
            {mode === "login" && <button type="button" className="absolute right-0 top-0 text-sm text-accent-200" aria-expanded={showRecovery} onClick={() => setShowRecovery(!showRecovery)}>Забыли пароль?</button>}
            <label className="block text-sm text-gray-200">
              {info?.purpose === "reset" ? "Новый пароль" : "Пароль"}
              <input
                className={field}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={setting ? "new-password" : "current-password"}
                required
                minLength={setting ? 12 : 1}
                maxLength={256}
              />
              {setting && (
                <span className="mt-1.5 block text-xs text-gray-400">
                  Не менее 12 символов
                </span>
              )}
            </label>
            {showRecovery && <p className="mt-2 text-sm text-gray-300">Попросите администратора прислать ссылку для восстановления пароля.</p>}
            </div>
            {setting && (
              <label className="block text-sm text-gray-200">
                Повторите пароль
                <input
                  className={field}
                  type="password"
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={12}
                />
              </label>
            )}
            {(registration || claim) && (
              <label className="block text-sm text-gray-200">
                Отображаемое имя
                <input
                  className={field}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="nickname"
                  required
                  maxLength={60}
                />
              </label>
            )}
            {claim && <p className="text-sm text-gray-400">Ваши списки, история, комнаты и устройства сохранятся.</p>}
            {mode === "register" && <p className="text-sm text-gray-400">Для доступа потребуется одобрение администратора.</p>}
            {error ? (
              <div role="alert">
                <ErrorBox error={error} />
              </div>
            ) : null}
            <Button
              type="submit"
              variant="primary"
              className="min-h-11 w-full"
              disabled={busy}
            >
              {busy
                ? "Сохраняем…"
                : mode === "login"
                  ? "Войти"
                  : registration
                    ? "Создать аккаунт"
                    : "Сохранить и войти"}
            </Button>
          </form>
        )}
        <div className="mt-5 text-center text-sm text-gray-300">
          {mode === "login" ? (
            <>
              <p>
                <Link
                  className="text-accent-200 underline-offset-4 hover:underline"
                  href="/register"
                >
                  Зарегистрироваться
                </Link>
              </p>

            </>
          ) : (
            <Link className="text-accent-200 hover:underline" href="/login">
              Вернуться ко входу
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
