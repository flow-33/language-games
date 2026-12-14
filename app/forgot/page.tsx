"use client";

import { useState } from "react";
import Link from "next/link";
import { withBasePath } from "@/lib/basePath";

export default function ForgotPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(withBasePath("/api/auth/forgot"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Something went wrong");
      setSent(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md pt-8">
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Reset your password</h1>
        {sent ? (
          <p className="text-sm text-slate-600" role="status">
            If an account exists for <strong>{email}</strong>, we&apos;ve emailed a link to choose a new password.
            It works for 1 hour. Check your spam folder if it doesn&apos;t arrive.
          </p>
        ) : (
          <form onSubmit={submit} className="grid gap-3">
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Your account email
              <input
                type="email"
                required
                autoComplete="email"
                className="rounded-lg border-slate-300"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button className="rounded-lg bg-slate-900 text-white px-4 py-3 text-sm font-medium disabled:opacity-50" disabled={busy}>
              {busy ? "Sending…" : "Email me a reset link"}
            </button>
          </form>
        )}
        <Link href="/login" className="text-sm text-blue-600">Back to sign in</Link>
      </div>
    </div>
  );
}
