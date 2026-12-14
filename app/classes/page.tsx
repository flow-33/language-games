import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ClassesClient } from "./ClassesClient";

export const dynamic = "force-dynamic";

export default async function ClassesPage({
  searchParams,
}: {
  searchParams?: { lang?: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/classes");
  return <ClassesClient lang={searchParams?.lang || "es"} me={{ name: user.name, email: user.email }} />;
}
