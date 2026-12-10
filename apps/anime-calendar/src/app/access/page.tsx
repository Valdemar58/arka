"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Button } from "@/components/ui";
import { ArkaLogo } from "@/components/ArkaLogo";
export default function Page() {
  const [state, setState] = useState<{ name: string; access: string } | null>(
    null,
  );
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    async function check() {
      if (inFlight) return;
      inFlight = true;
      try {
        const r = await api<{ name: string; access: string } | null>(
          "/api/auth/status",
        );
        if (!active) return;
        if (!r) {
          location.href = "/login";
          return;
        }
        if (r.access === "approved") {
          location.href = "/";
          return;
        }
        setState(r);
        setError(false);
      } catch {
        if (active) setError(true);
      } finally {
        inFlight = false;
      }
    }
    void check();
    const timer = setInterval(() => void check(), 10000);
    return () => {active = false; clearInterval(timer);};
  }, [retry]);
  const checking = !state && !error;
  return (
    <main className="min-h-dvh bg-gray-900 px-4 pb-10 pt-[clamp(2rem,10vh,6rem)]">
      <section className="mx-auto w-full max-w-md space-y-5">
        <ArkaLogo className="mx-auto mb-7 h-9 w-auto" />
        <h1 className="text-2xl font-semibold">Проверка доступа</h1>
        <p role="status" className="min-h-11 text-sm leading-relaxed text-gray-300">
          {checking && <span aria-hidden="true" className="mr-2 inline-block size-4 animate-spin rounded-full border-2 border-gray-600 border-t-accent-300 align-middle motion-reduce:animate-none" />}
          {error ? "Не удалось проверить доступ. Проверьте соединение и попробуйте ещё раз."
           : checking ? "Запрашиваем статус доступа у сервера…"
           : state?.access === "blocked" ? "Доступ отозван. Для восстановления обратитесь к администратору."
           : "Ожидаем одобрения администратора. После одобрения страница откроется автоматически."}
        </p>
        {error && (
          <Button onClick={() => {setError(false);setState(null);setRetry(n => n + 1);}}>Повторить</Button>
        )}
        {!checking && <Button
          variant="ghost"
          onClick={async () => {
            await api("/api/auth/logout", { method: "POST", json: {} });
            location.href = "/login";
          }}
        >
          Выйти
        </Button>}
      </section>
    </main>
  );
}
