import { ProfilePrototypes } from "@/components/ProfilePrototypes";

export const metadata = { title: "Профиль — прототипы" };

export default async function ProfilePreviewPage({ searchParams }: { searchParams: Promise<{ user?: string }> }) {
  const { user } = await searchParams;
  const id = Number(user);
  return <ProfilePrototypes userId={Number.isSafeInteger(id) && id > 0 ? id : undefined} />;
}
