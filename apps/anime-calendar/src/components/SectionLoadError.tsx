"use client";

import { ClientApiError } from "@/lib/client";
import { Button, EmptyState } from "./ui";

export function SectionLoadError({ error, title, retry, busy }: { error: unknown; title: string; retry: () => void; busy?: boolean }) {
  const apiError = error instanceof ClientApiError ? error : null;
  const disabled = apiError?.code === "feature_disabled";
  const missing = apiError?.status === 404;
  return (
    <div role="status">
      <EmptyState title={disabled ? "Модуль отключён" : missing ? "Запись не найдена" : apiError?.source ? "Источник недоступен" : title}>
        <div className="space-y-3">
          <p>{disabled ? "Администратор отключил эту функцию." : error instanceof Error ? error.message : "Проверьте подключение и повторите попытку."}</p>
          {!disabled && !missing && <Button size="sm" onClick={retry} disabled={busy}>Повторить</Button>}
        </div>
      </EmptyState>
    </div>
  );
}
