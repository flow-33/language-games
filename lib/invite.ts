import { BASE_PATH } from "@/lib/basePath";
import { langLabel } from "@/lib/langs";

/** Public origin of the app, from APP_URL or the incoming request. */
export function appOrigin(req: Request): string {
  const fromEnv = process.env.APP_URL?.replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  const fwdHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || "https";
  if (fwdHost) return `${proto.split(",")[0]}://${fwdHost.split(",")[0]}`;
  return new URL(req.url).origin;
}

export function inviteUrl(req: Request, token: string): string {
  return `${appOrigin(req)}${BASE_PATH}/invite/${token}`;
}

export function inviteMessage(opts: {
  inviterName: string;
  invitedBy: "student" | "teacher";
  lang: string;
  url: string;
}) {
  const role = opts.invitedBy === "student" ? "teacher" : "student";
  const subject = `${opts.inviterName} invited you to Language Games`;
  const text = [
    `Hi,`,
    ``,
    `${opts.inviterName} would like to connect with you as their ${role} for ${langLabel(opts.lang)} on Language Games.`,
    opts.invitedBy === "student"
      ? `Once you accept, you will see the lesson folders they choose to share with you.`
      : `Once you accept, you can share lesson folders with each other.`,
    ``,
    `Accept the invitation here (you can create a free account with this email address):`,
    opts.url,
    ``,
    `If you were not expecting this, you can ignore this email.`,
  ].join("\n");
  return { subject, text };
}

export function accountLink(req: Request, path: string): string {
  return `${appOrigin(req)}${BASE_PATH}${path}`;
}
