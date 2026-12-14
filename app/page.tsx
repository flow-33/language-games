import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { DashboardClient } from "./DashboardClient";
import { DashboardStats } from "@/components/DashboardStats";
import { GettingStarted } from "@/components/GettingStarted";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams?: { lang?: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <DashboardClient>
      <GettingStarted lang={searchParams?.lang || "es"} />
      <DashboardStats />
    </DashboardClient>
  );
}
