import { Suspense } from "react";
import type { Viewport } from "next";
import "./globals.css";
import Image from "next/image";
import Link from "next/link";
import { NavLink } from "@/components/NavLink";
import { LangSwitcher } from "@/components/LangSwitcher";
import { UserMenu } from "@/components/UserMenu";
import { withBasePath } from "@/lib/basePath";
import { AppOnly } from "@/components/AppOnly";
import { VerifyEmailBanner } from "@/components/VerifyEmailBanner";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f8fafc",
};

const NAV = [
  { href: "/", label: "Dashboard", short: "Home" },
  { href: "/cards", label: "Cards", short: "Cards" },
  { href: "/learn", label: "Learn", short: "Learn" },
  { href: "/practice", label: "Practice", short: "Practice" },
  { href: "/test", label: "Test", short: "Test" },
  { href: "/classes", label: "Classes", short: "Classes" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 overflow-x-hidden">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:shadow"
        >
          Skip to content
        </a>
        <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur supports-[backdrop-filter]:bg-white/70 sticky top-0 z-30 shadow-sm pt-[env(safe-area-inset-top)]">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between gap-3">
            {/* Brand Logo & Title */}
            <Link href="/" className="flex items-center gap-3 group focus:outline-none shrink-0">
              <div className="w-9 h-9 rounded-xl bg-slate-900 flex items-center justify-center shadow-md group-hover:bg-slate-800 transition-colors">
                <Image
                  src={withBasePath("/logo.svg")}
                  alt="Language Games"
                  width={36}
                  height={36}
                  className="w-9 h-9 rounded-xl object-cover"
                  unoptimized
                  priority
                />
              </div>
              <span className="font-bold text-slate-900 tracking-tight text-base hidden lg:inline-block group-hover:text-blue-600 transition-colors">
                Language Games
              </span>
            </Link>

            {/* Navigation (tablet & desktop) */}
            <Suspense fallback={null}>
              <AppOnly>
                <nav aria-label="Main" className="hidden md:flex items-center gap-1 lg:gap-2">
                  {NAV.map((n) => (
                    <NavLink key={n.href} href={n.href}>
                      {n.label}
                    </NavLink>
                  ))}
                </nav>
              </AppOnly>
            </Suspense>

            {/* Language Switcher & User */}
            <div className="flex items-center gap-2">
              <Suspense fallback={null}>
                <AppOnly>
                  <LangSwitcher />
                </AppOnly>
              </Suspense>
              <UserMenu />
            </div>
          </div>
        </header>

        <AppOnly>
          <VerifyEmailBanner />
        </AppOnly>

        <main id="main" className="mx-auto max-w-5xl px-4 sm:px-6 py-4 sm:py-6 pb-28 md:pb-6">
          {children}
        </main>

        {/* Bottom tab bar (phones) */}
        <Suspense fallback={null}>
          <AppOnly>
          <nav
            aria-label="Main"
            className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
          >
            <div className="flex">
              {NAV.map((n) => (
                <NavLink key={n.href} href={n.href} variant="tab">
                  {n.short}
                </NavLink>
              ))}
            </div>
          </nav>
          </AppOnly>
        </Suspense>
      </body>
    </html>
  );
}
