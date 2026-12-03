import { redirect } from "next/navigation";

export default function AccountsPage() {
  redirect("/friends?tab=search");
}
