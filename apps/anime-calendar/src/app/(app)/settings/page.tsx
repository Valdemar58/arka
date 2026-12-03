import { Suspense } from "react";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/session";
import { SettingsView } from "@/components/SettingsView";
import { Spinner } from "@/components/ui";

export const metadata = { title: "Настройки" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const server = (await searchParams).scope === "server";
  if (server && !(await currentUser())?.is_admin) redirect("/settings");
  return (
    <Suspense fallback={<Spinner />}>
      <SettingsView server={server} />
    </Suspense>
  );
}
