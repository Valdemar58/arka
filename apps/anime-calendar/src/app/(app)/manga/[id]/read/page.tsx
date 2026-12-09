import { Suspense } from "react";
import { Reader, ReaderLoading } from "@/components/books/Reader";

export const metadata = { title: "Чтение" };

export default async function ReadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kind?: string }> }) {
  const { id } = await params;
  const { kind } = await searchParams;
  return <Suspense fallback={<ReaderLoading prose={kind === "novel"} />}><Reader id={Number(id)} /></Suspense>;
}
