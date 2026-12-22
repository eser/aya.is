// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { isValidLocale } from "../lib/locale-utils.ts";
import { siteTheme, themePath } from "../lib/site-theme.ts";

const cookieName = "__Host-aya-site-theme";

export function currentSiteTheme(request: Request) {
  const entry = request.headers
    .get("cookie")
    ?.split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(cookieName + "="));
  return siteTheme(entry?.slice(cookieName.length + 1));
}

// The sandbox cannot write cookies. A top-level redirect lets the server set just this host's preference.
export function siteThemeRedirect(request: Request) {
  if (request.method !== "GET") return null;
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith(themePath)) return null;
  const [mode, ...parts] = path.slice(themePath.length).split("/");
  const destination = "/" + parts.join("/");
  const valid =
    destination === "/" || (isValidLocale(parts[0]) && /^\/[\w-]+(?:\/(?:stories\/)?[\w-]+)?\/?$/.test(destination));
  if (!valid || !["light", "dark", "system"].includes(mode)) return new Response(null, { status: 400 });
  url.searchParams.delete("theme");
  const age = mode === "system" ? 0 : 31536000;
  return new Response(null, {
    status: 303,
    headers: {
      Location: destination + url.search,
      "Cache-Control": "private, no-store",
      "Set-Cookie": cookieName + "=" + mode + "; Max-Age=" + age + "; Path=/; Secure; HttpOnly; SameSite=Lax",
    },
  });
}

export function cleanThemeLink(request: Request) {
  const url = new URL(request.url);
  if (!url.searchParams.has("theme")) return null;
  url.searchParams.delete("theme");
  return new Response(null, {
    status: 302,
    headers: {
      Location: "/" + url.pathname.replace(/^\/+/, "") + url.search,
      "Cache-Control": "private, no-store",
    },
  });
}
