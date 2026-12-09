import { Suspense } from "react";
import { SharedListsLoading, SharedListsView } from "@/components/SharedListsView";

export const metadata = { title: "Группы" };

export default function SharedListsPage() {
  return <Suspense fallback={<SharedListsLoading />}><SharedListsView /></Suspense>;
}
