"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { MailCheck, X } from "lucide-react";
import { withBasePath } from "@/lib/basePath";

/** Asks signed-in people to confirm their email, when the server can send email. */
export function VerifyEmailBanner() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sessionStorage.getItem("lg-verify-dismissed")) return;
    fetch(withBasePath("/api/auth/me"), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const u = d?.user;
        if (u && u.emailEnabled && !u.emailVerified) {
          setEmail(u.email);
          setShow(true);
        }
      })
      .catch(() => {});
  }, [pathname]);

  if (!show) return null;

  async function resend() {
    setState("sending");
    const res = await fetch(withBasePath("/api/auth/verify"), { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setState("sent");
    else {
      setState("error");
      setError(data?.error || "Couldn't send the email");
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 pt-3">
      <div className="flex items-start gap-3 rounded-xl bg-amber-50 ring-1 ring-amber-200 px-3 py-2.5 text-sm text-amber-900">
        <MailCheck className="w-4 h-4 mt-0.5 shrink-0" />
        <div className="flex-1">
          {state === "sent"
            ? `Sent. Open the link we emailed to ${email}.`
            : state === "error"
            ? error
            : `Please confirm your email (${email}) so you can reset your password if you forget it.`}{" "}
          {state === "idle" && (
            <button className="font-semibold underline underline-offset-2" onClick={resend}>Send the link again</button>
          )}
        </div>
        <button
          aria-label="Hide for now"
          onClick={() => {
            sessionStorage.setItem("lg-verify-dismissed", "1");
            setShow(false);
          }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
