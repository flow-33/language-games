"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { withBasePath } from "@/lib/basePath";

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(withBasePath("/api/auth/reset"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Something went wrong");
      router.push("/");
      router.refresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <label className="grid gap-1 text-sm font-medium text-slate-700">
        New password (at least 8 characters)
        <input type="password" required minLength={8} autoComplete="new-password" className="rounded-lg border-slate-300" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">
        Type it again
        <input type="password" required minLength={8} autoComplete="new-password" className="rounded-lg border-slate-300" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button className="rounded-lg bg-slate-900 text-white px-4 py-3 text-sm font-medium disabled:opacity-50" disabled={busy}>
        {busy ? "Saving…" : "Save and sign in"}
      </button>
      <p className="text-xs text-slate-500">This signs you out on every other device.</p>
    </form>
  );
}
