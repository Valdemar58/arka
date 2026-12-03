import { FriendsView } from "@/components/FriendsView";

export const metadata = { title: "Друзья" };

export default async function FriendsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return <FriendsView initialTab={(await searchParams).tab} />;
}
