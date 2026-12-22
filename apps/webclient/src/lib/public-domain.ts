// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { isValidLocale } from "./locale-utils";
import { themePath } from "./site-theme";

export function publicRoute(path: string, method: string) {
  if (method !== "GET" && method !== "HEAD") return false;
  if (path === "/" || path === "/llms.txt" || path === "/llms-full.txt" || path.startsWith(themePath)) return true;
  if (/%(?:2f|5c|25|00)/i.test(path)) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  const parts = decoded.replace(/\.md$/, "").split("/").filter(Boolean);
  if (!isValidLocale(parts[0])) return false;
  if (parts.length === 1) return true;
  if (
    [
      "auth",
      "settings",
      "edit",
      "new",
      "admin",
      "mailbox",
      "connect-cli",
      "login",
      "logout",
      "api",
      "_serverFn",
    ].includes(parts[1])
  )
    return false;
  if (parts.length === 2) return true;
  return parts.length === 3 && parts[1] === "stories" && !["edit", "new"].includes(parts[2]);
}

export function publicCookies(cookie: string | undefined) {
  return (
    cookie
      ?.split(";")
      .map((part) => part.trim())
      .filter((part) => /^(?:SITE_LOCALE|site_theme)=[\w-]+$/.test(part))
      .join("; ") || undefined
  );
}
