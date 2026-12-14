// Optional email sending (password reset, email verification, invitations) through Resend.
// Needs RESEND_API_KEY and EMAIL_FROM. Without them, invitations fall back to "copy link" and
// "open in my email app", and password reset / verification are not offered.

function emailFrom(): string | undefined {
  return process.env.EMAIL_FROM || process.env.INVITE_FROM_EMAIL || undefined;
}

export function canSendEmail(): boolean {
  return Boolean(process.env.RESEND_API_KEY && emailFrom());
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!canSendEmail()) return { ok: false, error: "Email sending is not configured" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: emailFrom(),
        to: [opts.to],
        subject: opts.subject,
        text: opts.text,
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, error: `Email provider error ${res.status}: ${body.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Email failed" };
  }
}
