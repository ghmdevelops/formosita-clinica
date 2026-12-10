"use client";

import { useSyncExternalStore } from "react";

/** `true` quando a media query bate (ex.: "(max-width: 767px)"). No servidor e na primeira pintura e `false`. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
