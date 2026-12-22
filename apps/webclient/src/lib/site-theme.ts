// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
export const themePath = "/aya-site-theme/";
export type SiteTheme = "light" | "dark" | "system";

export function siteTheme(value: string | undefined): SiteTheme {
  return value === "light" || value === "dark" ? value : "system";
}
