"use client";

import { useEffect } from "react";

import {
  applyTierAttributes,
  detectTier,
  setTier,
  type TierEnvironment,
} from "@/lib/presentation/tier";

type ConnectionLike = {
  addEventListener?: (type: "change", listener: () => void) => void;
  removeEventListener?: (type: "change", listener: () => void) => void;
};

/**
 * Probes the browser once, mirrors the result onto <html> for the stylesheet, and re-probes when
 * the connection changes. Renders nothing. The signals read here stay in the browser: see the
 * privacy note in `@/lib/presentation/tier`.
 */
export function TierProbe() {
  useEffect(() => {
    const probe = (): void => {
      const env: TierEnvironment = {
        navigator: navigator as unknown as TierEnvironment["navigator"],
        matchMedia: (query) => window.matchMedia(query),
      };
      const decision = detectTier(env);
      applyTierAttributes(document.documentElement, decision);
      setTier(decision);
    };
    probe();
    const connection = (navigator as unknown as { connection?: ConnectionLike }).connection;
    connection?.addEventListener?.("change", probe);
    return () => connection?.removeEventListener?.("change", probe);
  }, []);
  return null;
}
