import { FriendsView } from "@/components/FriendsView";

export const metadata = { title: "Друзья и пользователи" };

export default async function FriendsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return <FriendsView initialTab={(await searchParams).tab} />;
}
