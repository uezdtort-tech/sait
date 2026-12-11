"use client";

import { useEffect } from "react";
import { useAppStore } from "@/lib/store";

/**
 * Zustand persist must not read localStorage during the browser's first render:
 * the server cannot see that state, so doing so makes SSR markup differ from
 * the tree React hydrates. Rehydrate only after the initial tree is attached.
 */
export function StoreHydrator() {
  useEffect(() => {
    void useAppStore.persist.rehydrate();
  }, []);

  return null;
}
