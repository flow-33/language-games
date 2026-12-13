"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const icons: Record<string, React.ReactNode> = {
  "/": (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M2 8L8 2L14 8M4 8V13.3333H6.66667V10C6.66667 9.26362 7.26362 8.66667 8 8.66667C8.73638 8.66667 9.33333 9.26362 9.33333 10V13.3333H12V8M2 8H14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  ),
  "/cards": (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M2.66667 4H13.3333M2.66667 4C1.93029 4 1.33333 4.59695 1.33333 5.33333V12C1.33333 12.7364 1.93029 13.3333 2.66667 13.3333H13.3333C14.0697 13.3333 14.6667 12.7364 14.6667 12V5.33333C14.6667 4.59695 14.0697 4 13.3333 4M2.66667 4V2.66667C2.66667 1.93029 3.26362 1.33333 4 1.33333H5.33333C6.06971 1.33333 6.66667 1.93029 6.66667 2.66667V4M13.3333 4V2.66667C13.3333 1.93029 12.7364 1.33333 12 1.33333H10.6667C9.93029 1.33333 9.33333 1.93029 9.33333 2.66667V4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  ),
  "/learn": (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M8 4C6.8 2.9 4.8 2.5 2 2.7V12.7C4.8 12.5 6.8 12.9 8 14M8 4C9.2 2.9 11.2 2.5 14 2.7V12.7C11.2 12.5 9.2 12.9 8 14M8 4V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  ),
  "/practice": (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M8 1.33333V14.6667M8 1.33333C6.52724 1.33333 5.33333 2.52724 5.33333 4V6.66667C5.33333 7.40305 4.73638 8 4 8H1.33333M8 1.33333C9.47276 1.33333 10.6667 2.52724 10.6667 4V6.66667C10.6667 7.40305 11.2636 8 12 8H14.6667M8 14.6667C6.52724 14.6667 5.33333 13.4728 5.33333 12V9.33333C5.33333 8.59695 4.73638 8 4 8H1.33333M8 14.6667C9.47276 14.6667 10.6667 13.4728 10.6667 12V9.33333C10.6667 8.59695 11.2636 8 12 8H14.6667" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  ),
  "/test": (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M8 1.33333L10.6667 5.33333L14.6667 6L11.3333 9.33333L11.7333 13.3333L8 11.3333L4.26667 13.3333L4.66667 9.33333L1.33333 6L5.33333 5.33333L8 1.33333Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  ),
};

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const isActive = pathname === href;
  const qs = search.toString();
  const hrefWithQuery = qs ? `${href}?${qs}` : href;
  const icon = icons[href] || null;
  
  return (
    <Link
      href={hrefWithQuery}
      className={
        "rounded px-2 py-1 text-sm transition-colors flex items-center gap-1.5 " +
        (isActive
          ? "text-slate-900 font-medium underline underline-offset-8 decoration-2"
          : "text-slate-600 hover:text-slate-900 hover:bg-slate-100")
      }
    >
      {icon}
      {children}
    </Link>
  );
}


