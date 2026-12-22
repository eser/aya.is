// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { flushSync } from "react-dom";

// Both the app and sandboxed sites use the same reveal, with their own theme state.
export function transitionTheme(triggerEl: HTMLElement | null, apply: () => void) {
  // Graceful fallback: instant switch when API is unavailable or motion is reduced
  if (
    triggerEl === null ||
    typeof document.startViewTransition !== "function" ||
    globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    apply();
    return;
  }

  // Calculate circle origin from toggle button center
  const { top, left, width, height } = triggerEl.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  const endRadius = Math.hypot(Math.max(x, globalThis.innerWidth - x), Math.max(y, globalThis.innerHeight - y));

  const transition = document.startViewTransition(() => flushSync(apply));

  void transition.ready.then(
    () => {
      document.documentElement.animate(
        {
          clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`],
        },
        {
          duration: 500,
          easing: "ease-in-out",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    },
    () => {
      /* A newer transition can interrupt the reveal. */
    },
  );
}
