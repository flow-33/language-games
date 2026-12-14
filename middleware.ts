import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "lg_session";
const LANG_COOKIE = "lg_lang";
const LANG_CODES = ["es", "ar", "hi", "zh", "fr"];
const DEFAULT_LANG = "es";

const PUBLIC_PATHS = new Set(["/login", "/forgot", "/favicon.ico", "/logo.svg", "/icon.svg"]);
const PUBLIC_PREFIXES = ["/invite/", "/reset/", "/verify/"];
// Pages that are not filtered by language, so they never get a ?lang= added.
const LANG_NEUTRAL_PREFIXES = ["/login", "/forgot", "/invite", "/reset", "/verify"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.has(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    isPublic(pathname)
  ) {
    return NextResponse.next();
  }

  const hasSession = Boolean(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!hasSession) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    const nextPath = pathname + search;
    if (nextPath && nextPath !== "/") {
      loginUrl.searchParams.set("next", nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Every page shows content for exactly one language: the one in ?lang=.
  // When a link leaves it out, use the last language the person picked (cookie),
  // so the switcher, the cards and the stats can never disagree.
  const isLangNeutral = LANG_NEUTRAL_PREFIXES.some((p) => pathname.startsWith(p));
  const isPageRequest = !/\.[a-z0-9]+$/i.test(pathname);
  if (isPageRequest && !isLangNeutral) {
    const urlLang = req.nextUrl.searchParams.get("lang");
    if (!urlLang || !LANG_CODES.includes(urlLang)) {
      const cookieLang = req.cookies.get(LANG_COOKIE)?.value;
      const lang = cookieLang && LANG_CODES.includes(cookieLang) ? cookieLang : DEFAULT_LANG;
      const url = req.nextUrl.clone();
      url.searchParams.set("lang", lang);
      return NextResponse.redirect(url);
    }
    const res = NextResponse.next();
    if (req.cookies.get(LANG_COOKIE)?.value !== urlLang) {
      res.cookies.set(LANG_COOKIE, urlLang, {
        path: req.nextUrl.basePath || "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
    }
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/((?!_next/static|_next/image|favicon.ico).*)"],
};
