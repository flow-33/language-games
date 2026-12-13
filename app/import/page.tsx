"use client";
import { useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";

export default function ImportRedirect() {
  const search = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    const qs = search.toString();
    router.replace(`/add${qs ? `?${qs}` : ""}`);
  }, []);
  return null;
}


