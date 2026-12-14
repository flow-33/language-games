"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { withBasePath } from "@/lib/basePath";

export function AcceptInvite({
  token,
  signedInAs,
  invitedEmail,
}: {
  token: string;
  signedInAs: string;
  invitedEmail: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function answer(action: "accept" | "decline") {
    setBusy(action);
    setError(null);
    try {
      const res = await fetch(withBasePath("/api/connections"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Something went wrong");
      if (action === "accept") {
        router.push("/classes");
        router.refresh();
      } else {
        setDone("Invitation declined.");
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  if (done) return <p className="text-sm text-slate-600">{done}</p>;

  return (
    <div className="grid gap-3">
      <p className="text-sm text-slate-600">
        Signed in as <strong>{signedInAs}</strong>.
        {signedInAs.toLowerCase() !== invitedEmail.toLowerCase() && (
          <> The invitation was sent to {invitedEmail}; you can still accept it with this account.</>
        )}
      </p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button
          className="flex-1 rounded-lg bg-slate-900 text-white px-4 py-3 text-sm font-medium disabled:opacity-50"
          disabled={busy !== null}
          onClick={() => answer("accept")}
        >
          {busy === "accept" ? "Accepting…" : "Accept"}
        </button>
        <button
          className="flex-1 rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium disabled:opacity-50"
          disabled={busy !== null}
          onClick={() => answer("decline")}
        >
          Decline
        </button>
      </div>
    </div>
  );
}
