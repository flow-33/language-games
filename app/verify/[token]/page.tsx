import Link from "next/link";
import { prisma } from "@/lib/db";
import { consumeAccountToken } from "@/lib/account-tokens";

export const dynamic = "force-dynamic";

export default async function VerifyPage({ params }: { params: { token: string } }) {
  const userId = await consumeAccountToken(params.token, "verify");
  if (userId) {
    await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
  }
  return (
    <div className="mx-auto max-w-md pt-8">
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-3">
        <h1 className="text-xl font-bold text-slate-900">{userId ? "Email confirmed" : "This link no longer works"}</h1>
        <p className="text-sm text-slate-600">
          {userId
            ? "Thanks! Your email address is confirmed."
            : "It may have expired (links work for 7 days) or been used already. You can send a new one from the banner in the app."}
        </p>
        <Link href="/" className="text-sm font-medium text-blue-600">Go to Language Games</Link>
      </div>
    </div>
  );
}
