"use client";

import { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, User, Settings } from "lucide-react";
import { withBasePath } from "@/lib/basePath";
import { setTtsPreference } from "@/lib/speak";
import {
  ProfileSettingsModal,
  SafeUserProfile,
} from "@/components/ProfileSettingsModal";

export function UserMenu() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SafeUserProfile | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    if (pathname === "/login") {
      setUser(null);
      return;
    }
    let cancelled = false;
    fetch(withBasePath("/api/auth/me"), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((data) => {
        if (cancelled) return;
        const u: SafeUserProfile | null = data?.user ?? null;
        setUser(u);
        if (u?.ttsPreference) {
          setTtsPreference(u.ttsPreference);
          window.dispatchEvent(new Event("lg-tts-pref-changed"));
        }
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  if (pathname === "/login" || !user) return null;

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch(withBasePath("/api/auth/logout"), { method: "POST" });
      setUser(null);
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 max-w-[180px] truncate transition-colors"
          title={`Profile & Speech Settings (${user.email})`}
          aria-label="Profile and speech settings"
        >
          <User className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
          <span className="hidden xl:inline truncate">
            {user.name || user.email}
          </span>
          <Settings className="w-3 h-3 text-slate-400 flex-shrink-0" />
        </button>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors disabled:opacity-50"
          title={`Sign out (${user.email})`}
          aria-label="Sign out"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden xl:inline whitespace-nowrap">Sign out</span>
        </button>
      </div>

      <ProfileSettingsModal
        open={settingsOpen}
        initialUser={user}
        onClose={() => setSettingsOpen(false)}
        onSaved={(updated) => setUser(updated)}
      />
    </>
  );
}
