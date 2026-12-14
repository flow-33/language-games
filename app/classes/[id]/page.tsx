import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SharedClient } from "./SharedClient";

export const dynamic = "force-dynamic";

export default async function SharedPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/classes/${params.id}`);
  return <SharedClient connectionId={params.id} />;
}
