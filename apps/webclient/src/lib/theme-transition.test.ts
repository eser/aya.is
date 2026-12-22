// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { afterEach, expect, it, vi } from "vitest";
import { transitionTheme } from "./theme-transition";

afterEach(() => {
  vi.unstubAllGlobals();
});

const trigger = {
  getBoundingClientRect: () => ({ left: 20, top: 10, width: 20, height: 20 }),
} as HTMLElement;

it("reveals the new theme from the trigger center to the farthest corner", async () => {
  const animate = vi.fn();
  const apply = vi.fn();
  vi.stubGlobal("innerWidth", 60);
  vi.stubGlobal("innerHeight", 60);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("document", {
    documentElement: { animate },
    startViewTransition(update: () => void) {
      update();
      return { ready: Promise.resolve() };
    },
  });
  transitionTheme(trigger, apply);
  await Promise.resolve();
  expect(apply).toHaveBeenCalledTimes(1);
  expect(animate).toHaveBeenCalledWith(
    { clipPath: ["circle(0px at 30px 20px)", "circle(50px at 30px 20px)"] },
    expect.objectContaining({ pseudoElement: "::view-transition-new(root)", duration: 500 }),
  );
});

it("applies the theme immediately when motion is reduced or transitions are unavailable", () => {
  const startViewTransition = vi.fn();
  const apply = vi.fn();
  vi.stubGlobal("document", { startViewTransition });
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  transitionTheme(trigger, apply);
  expect(startViewTransition).not.toHaveBeenCalled();
  expect(apply).toHaveBeenCalledTimes(1);
  vi.stubGlobal("document", {});
  transitionTheme(trigger, apply);
  expect(apply).toHaveBeenCalledTimes(2);
});
