import { redirect } from "next/navigation";

export default async function DevicesPage({ searchParams }: { searchParams: Promise<{ pair?: string }> }) {
  const { pair } = await searchParams;
  redirect(`/settings${pair ? "?pair=" + encodeURIComponent(pair) : ""}#devices`);
}
