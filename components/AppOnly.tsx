"use client";

import { usePathname } from "next/navigation";

/** Renders its children only on in-app pages (not on sign-in or invitation pages). */
export function AppOnly({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (
    pathname === "/login" ||
    pathname === "/forgot" ||
    ["/invite/", "/reset/", "/verify/"].some((p) => pathname.startsWith(p))
  )
    return null;
  return <>{children}</>;
}
