import { Suspense } from "react";
import "./globals.css";
import Image from "next/image";
import Link from "next/link";
import { NavLink } from "@/components/NavLink";
import { LangSwitcher } from "@/components/LangSwitcher";
import { UserMenu } from "@/components/UserMenu";
import { withBasePath } from "@/lib/basePath";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">
        <header className="relative border-b border-slate-200/80 bg-white/80 backdrop-blur supports-[backdrop-filter]:bg-white/70 sticky top-0 z-30 shadow-sm">
          <div className="mx-auto max-w-5xl px-6 py-3.5 flex items-center justify-between gap-4">
            {/* Brand Logo & Title */}
            <Link href="/" className="flex items-center gap-3 group focus:outline-none">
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
              <span className="font-bold text-slate-900 tracking-tight text-base hidden sm:inline-block group-hover:text-blue-600 transition-colors">
                Language Games
              </span>
            </Link>

            {/* Navigation */}
            <Suspense fallback={null}>
              <nav className="flex items-center gap-1 sm:gap-2">
                <NavLink href="/">Dashboard</NavLink>
                <NavLink href="/cards">Cards</NavLink>
                <NavLink href="/learn">Learn</NavLink>
                <NavLink href="/practice">Practice</NavLink>
                <NavLink href="/test">Test</NavLink>
              </nav>
            </Suspense>

            {/* Language Switcher & User */}
            <div className="flex items-center gap-2">
              <Suspense fallback={null}>
                <LangSwitcher />
              </Suspense>
              <UserMenu />
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-6 py-6">
          {children}
        </main>
      </body>
    </html>
  );
}
