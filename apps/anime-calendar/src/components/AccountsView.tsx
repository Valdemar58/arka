"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Account, AccountsView as View } from "@/lib/accounts";
import { api, useMe } from "@/lib/client";
import { Button, ErrorBox } from "./ui";
import { useConfirm } from "./Dialogs";
import { PrivateLink } from "./PrivateLink";
export function useAccountManagement() {
  const qc = useQueryClient(),
    confirm = useConfirm();
  const { data: me } = useMe();
  const { data, error, isLoading } = useQuery({
    queryKey: ["accounts"],
    queryFn: () => api<View>("/api/accounts"),
    enabled: me?.isAdmin === true,
    refetchInterval: 15000,
  });
  const [busy, setBusy] = useState<number | null>(null),
    [failure, setFailure] = useState<unknown>(null),
    [link, setLink] = useState<{ name: string; url: string } | null>(null);
  async function act(a: Account, action: string) {
    if (
      ["block", "friend", "moderator", "admin", "revoke-sessions"].includes(action) &&
      !(await confirm({
        title:
          action === "block"
            ? `Отозвать доступ ${a.name}?`
            : `Изменить доступ ${a.name}?`,
        text: "Данные, история и привязанные устройства сохранятся. Текущие входы будут завершены.",
        confirm: "Продолжить",
        danger: action === "block",
      }))
    )
      return;
    setBusy(a.id);
    setFailure(null);
    setLink(null);
    try {
      const r = await api<{ link?: string }>(`/api/accounts/${a.id}`, {
        method: "POST",
        json: { action },
      });
      if (r.link) {
        if (action === "claim" && a.id === me?.id) {
          location.href = r.link;
          return;
        }
        setLink({ name: a.name, url: new URL(r.link, location.origin).href });
      }
      if (a.id === me?.id && action === "revoke-sessions") {
        location.href = "/login";
        return;
      }
      await Promise.all([qc.invalidateQueries({ queryKey: ["accounts"] }), qc.invalidateQueries({ queryKey: ["people"] }), qc.invalidateQueries({ queryKey: ["people-search"] })]);
    } catch (e) {
      setFailure(e);
    } finally {
      setBusy(null);
    }
  }
  async function decide(id: number, approve: boolean) {
    setBusy(id);
    setFailure(null);
    try {
      await api(`/api/accounts/requests/${id}`, {
        method: "POST",
        json: { approve },
      });
      await Promise.all([qc.invalidateQueries({ queryKey: ["accounts"] }), qc.invalidateQueries({ queryKey: ["people"] }), qc.invalidateQueries({ queryKey: ["people-search"] })]);
    } catch (e) {
      setFailure(e);
    } finally {
      setBusy(null);
    }
  }
  return { data, error, isLoading, busy, failure, link, act, decide };
}

export function AccountFeedback({ failure, link }: Pick<ReturnType<typeof useAccountManagement>, "failure" | "link">) {
  return <>
    {failure ? <ErrorBox error={failure} /> : null}
    {link && (
      <section
        className="space-y-2 rounded-xl bg-gray-800 p-4"
        aria-label="Одноразовая ссылка"
      >
        <h3 className="text-sm font-semibold">Ссылка для {link.name}</h3>
        <p className="text-xs leading-relaxed text-gray-300">
          Передайте её владельцу аккаунта. Скопируйте сейчас: после обновления
          страницы ссылка не будет показана повторно. Новая ссылка отменит
          предыдущую.
        </p>
        <PrivateLink url={link.url} label="Ссылка настройки аккаунта" />
      </section>
    )}
  </>;
}

export function AccountRequests({ data, busy, decide, search }: Pick<ReturnType<typeof useAccountManagement>, "data" | "busy" | "decide"> & { search: string }) {
  const requests = data?.requests.filter(request => request.username.toLocaleLowerCase().includes(search)) ?? [];
  if (!requests.length) return null;
  return (
    <section className="space-y-3">
      <h3 className="text-base font-semibold">
        Ожидают одобрения · {requests.length}
      </h3>
      <ul className="divide-y divide-gray-700">
        {requests.map((r) => (
          <li
            key={r.authPk}
            className="flex flex-wrap items-center gap-3 py-4"
          >
            <div className="min-w-0 flex-1 break-words text-sm">
              {/* Pending accounts have no accessible profile before approval. */}
              {r.username}
            </div>
            <Button
              size="sm"
              variant="primary"
              disabled={busy !== null}
              onClick={() => void decide(r.authPk, true)}
            >
              Одобрить
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => void decide(r.authPk, false)}
            >
              Отклонить
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
