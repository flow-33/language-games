import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { DashboardClient } from "./DashboardClient";
import { DashboardStats } from "@/components/DashboardStats";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <DashboardClient>
      <DashboardStats />
    </DashboardClient>
  );
}
