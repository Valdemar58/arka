import { Suspense } from "react";
import { SharedListView } from "@/components/SharedListView";
import { RoomPageLoading } from "@/components/RoomLoading";

export const metadata = { title: "Группа" };

export default async function SharedListPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string | string[]; session?: string | string[] }>;
}) {
  const [{ id }, { view, session }] = await Promise.all([params, searchParams]);
  return <Suspense fallback={<RoomPageLoading view={typeof view==="string"?view:null} editing={!!Number(session)}/>}>
    <SharedListView id={Number(id)} />
  </Suspense>;
}
