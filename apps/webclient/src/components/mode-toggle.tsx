// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { useRef } from "react";
import { transitionTheme } from "@/lib/theme-transition";
import { Monitor, Moon, SunMedium } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/components/theme-provider";

type Theme = "dark" | "light" | "system";

export function ModeToggle() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const triggerRef = useRef<HTMLButtonElement>(null);

  const animatedSetTheme = (newTheme: Theme) => {
    transitionTheme(triggerRef.current, () => {
      setTheme(newTheme);
      // Apply theme class synchronously — useEffect won't fire within flushSync
      const root = document.documentElement;
      root.classList.remove("light", "dark");
      const resolved =
        newTheme === "system"
          ? globalThis.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : newTheme;
      root.classList.add(resolved);
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button ref={triggerRef} aria-label={t("Search.Themes")} variant="outline" size="icon">
            <SunMedium className="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={theme} onValueChange={animatedSetTheme} aria-label={t("Search.Themes")}>
          <DropdownMenuRadioItem value="light" closeOnClick>
            <SunMedium className="size-4" />
            {t("Layout.Light")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark" closeOnClick>
            <Moon className="size-4" />
            {t("Layout.Midnight")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system" closeOnClick>
            <Monitor className="size-4" />
            {t("Layout.System")}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
