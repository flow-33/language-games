import { DashboardClient } from "./DashboardClient";
import { DashboardStats } from "@/components/DashboardStats";

export default function Page() {
  return (
    <DashboardClient>
      <DashboardStats />
    </DashboardClient>
  );
}
