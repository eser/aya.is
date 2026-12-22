// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { serveStoryPdf } from "./story-pdf";
import { cleanThemeLink, currentSiteTheme, siteThemeResponse } from "./site-theme";
import process from "node:process";
import { isValidLocale } from "@/config";
import { needsStoryList, renderWebsite } from "@/lib/website";
import { backend } from "@/modules/backend/backend";

export async function websiteResponse(request: Request, domain: string, slug: string, locale: string, parts: string[]) {
  const { method } = request;
  const preference = siteThemeResponse(request);
  if (preference !== null) return preference;
  if (
    (method !== "GET" && method !== "HEAD") ||
    !isValidLocale(locale) ||
    parts.length > 2 ||
    (parts.length === 2 && parts[0] !== "stories") ||
    parts.some((part) => !/^[-a-zA-Z0-9_]+$/.test(part)) ||
    ["settings", "auth", "edit", "new", "mailbox"].includes(parts[0])
  )
    return null;
  const base = (process.env.BACKEND_URI ?? process.env.PUBLIC_BACKEND_URI ?? "https://api.aya.is") + "/" + locale;
  try {
    const files = await backend.publishedSite(base, domain, slug);
    if (files === null || Object.keys(files).length === 0) return null;
    const clean = cleanThemeLink(request);
    if (clean !== null) return clean;
    const pdf = parts.length > 0 ? new URL(request.url).searchParams.get("aya-pdf") : null;
    const data = await backend.siteData(base, locale, slug, parts, pdf === null && needsStoryList(files, parts));
    if (data === null) return null;
    const source = data.story ?? data.page;
    if (pdf !== null && source !== undefined) return serveStoryPdf(source.content ?? "", pdf);
    const result = await renderWebsite(files, { ...data, domain, siteTheme: currentSiteTheme(request) });
    return new Response(method === "HEAD" ? null : result.html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": result.sandbox + "frame-ancestors 'none'; " + result.policy,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Cross-Origin-Opener-Policy": "same-origin",
      },
    });
  } catch {
    // Keep the standard AYA route available on invalid templates or unavailable data.
    return null;
  }
}
