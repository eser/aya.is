// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { createRoot } from "react-dom/client";
import { ChevronDown, Sun, Moon, Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { supportedLocales, isValidLocale, type SupportedLocaleCode } from "@/lib/locale-utils";
import "./menus.css";

const themes = { light: Sun, dark: Moon, system: Monitor };
type Theme = keyof typeof themes;
declare const __SITE_LABELS__: Record<SupportedLocaleCode, Record<Theme | "language" | "theme", string>>;
const root = document.documentElement;
const locale = isValidLocale(root.lang) ? root.lang : "en";
const labels = __SITE_LABELS__[locale];
const initial = new URLSearchParams(location.search).get("theme");

function applyTheme(mode: Theme) {
  root.dataset.theme = mode;
  // Custom sites have opaque origins. Carry the selection only on same-site links.
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const href = link.getAttribute("href");
    if (href === null || href.startsWith("#")) continue;
    const url = URL.parse(href, location.href);
    if (url === null || url.origin !== location.origin) continue;
    if (mode === "system") url.searchParams.delete("theme");
    else url.searchParams.set("theme", mode);
    link.href = url.href;
  }
}
function MenuControl(props: {
  kind: "language" | "theme";
  locales: SupportedLocaleCode[];
  theme: Theme;
  setTheme: (theme: Theme) => void;
}) {
  const language = props.kind === "language";
  const Icon = themes[props.theme];
  const label = labels[props.kind];
  const current = language ? locale : props.theme;
  const choose = (value: string) => {
    if (language && isValidLocale(value) && value !== locale) {
      const url = new URL(location.href);
      const parts = url.pathname.split("/");
      if (isValidLocale(parts[1])) parts[1] = value;
      else parts.splice(1, 0, value);
      url.pathname = parts.join("/");
      if (props.theme === "system") url.searchParams.delete("theme");
      else url.searchParams.set("theme", props.theme);
      location.assign(url.href);
    } else if (!language && (value === "light" || value === "dark" || value === "system")) props.setTheme(value);
  };
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <Button
            className="aya-trigger"
            variant="ghost"
            size="sm"
            aria-label={label + " · " + (language ? supportedLocales[locale].name : labels[props.theme])}
          />
        }
      >
        {language ? locale.toUpperCase() : <Icon aria-hidden="true" size={18} />}
        <ChevronDown aria-hidden="true" size={13} />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="aya-popup" align="end" sideOffset={8}>
        <DropdownMenuRadioGroup value={current} onValueChange={choose} aria-label={label}>
          {language
            ? props.locales.map((code) => (
                <DropdownMenuRadioItem key={code} value={code} closeOnClick>
                  <span lang={code} dir="auto">
                    {supportedLocales[code].name}
                  </span>
                </DropdownMenuRadioItem>
              ))
            : (Object.keys(themes) as Theme[]).map((key) => {
                const SymbolIcon = themes[key];
                return (
                  <DropdownMenuRadioItem key={key} value={key} closeOnClick>
                    <SymbolIcon aria-hidden="true" size={16} />
                    {labels[key]}
                  </DropdownMenuRadioItem>
                );
              })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const startTheme = initial === "light" || initial === "dark" ? initial : "system";
if (document.querySelector('[data-aya-menu="theme"]') !== null) applyTheme(startTheme);
const mounts = Array.from(document.querySelectorAll<HTMLElement>("[data-aya-menu]"));
function render(theme: Theme) {
  for (const menu of menus)
    menu.view.render(<MenuControl kind={menu.kind} locales={menu.locales} theme={theme} setTheme={changeTheme} />);
}
function changeTheme(theme: Theme) {
  applyTheme(theme);
  render(theme);
}
const menus = mounts.map((node) => {
  const subset = node.closest<HTMLElement>("[data-locales]")?.dataset.locales?.split(/\s+/).filter(isValidLocale);
  const locales =
    subset === undefined || subset.length === 0
      ? Object.values(supportedLocales)
          .map((item) => item.code)
          .filter(isValidLocale)
      : [...new Set([...subset, locale])];
  return {
    view: createRoot(node),
    kind: node.dataset.ayaMenu === "theme" ? ("theme" as const) : ("language" as const),
    locales,
  };
});
render(startTheme);
