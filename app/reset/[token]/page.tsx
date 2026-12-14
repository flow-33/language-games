import Link from "next/link";
import { peekAccountToken } from "@/lib/account-tokens";
import { ResetForm } from "./ResetForm";

export const dynamic = "force-dynamic";

export default async function ResetPage({ params }: { params: { token: string } }) {
  const valid = await peekAccountToken(params.token, "reset");
  return (
    <div className="mx-auto max-w-md pt-8">
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Choose a new password</h1>
        {valid ? (
          <ResetForm token={params.token} />
        ) : (
          <>
            <p className="text-sm text-slate-600">This link has expired or was already used. Reset links work for 1 hour.</p>
            <Link href="/forgot" className="text-sm font-medium text-blue-600">Get a new link</Link>
          </>
        )}
      </div>
    </div>
  );
}
