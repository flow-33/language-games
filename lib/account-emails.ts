import { prisma } from "@/lib/db";
import { createAccountToken } from "@/lib/account-tokens";
import { canSendEmail, sendEmail } from "@/lib/email";
import { accountLink } from "@/lib/invite";

export async function sendVerificationEmail(req: Request, user: { id: string; email: string; name: string | null }) {
  if (!canSendEmail()) return { ok: false as const, error: "Email sending is not set up on this server." };
  const token = await createAccountToken(user.id, "verify");
  const url = accountLink(req, `/verify/${token}`);
  return sendEmail({
    to: user.email,
    subject: "Confirm your email for Language Games",
    text: [
      `Hi${user.name ? ` ${user.name}` : ""},`,
      ``,
      `Please confirm this is your email address for Language Games:`,
      url,
      ``,
      `The link works for 7 days. If you didn't create an account, you can ignore this email.`,
    ].join("\n"),
  });
}

export async function sendResetEmail(req: Request, email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.passwordHash) return { ok: true as const }; // say nothing about unknown emails
  const token = await createAccountToken(user.id, "reset");
  const url = accountLink(req, `/reset/${token}`);
  return sendEmail({
    to: user.email,
    subject: "Reset your Language Games password",
    text: [
      `Hi${user.name ? ` ${user.name}` : ""},`,
      ``,
      `Someone asked to reset the password for this Language Games account. To choose a new password, open:`,
      url,
      ``,
      `The link works for 1 hour and only once. If it wasn't you, ignore this email: your password stays the same.`,
    ].join("\n"),
  });
}
