// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import process from "node:process";
import { createMiddleware, createStart } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import type { RequestContext } from "@/request-context";
import { publicCookies, publicRoute } from "./lib/public-domain";
import { isMainDomain } from "./shared";
import { predefinedSlugs } from "@/config";
import { DEFAULT_SERVER_FN_BASE, isBlockedServerFunctionRequest } from "@/lib/server-function-guard";
import { getDomainConfiguration } from "./server/domain-configurations";
import { markdownMiddleware } from "./server/markdown-middleware";
import { registerAllMarkdownHandlers } from "./server/markdown-handlers";

// Register all markdown handlers at startup
registerAllMarkdownHandlers();

// Refuses server-function requests that did not come from the Start client (reflected XSS, see the guard's doc).
const serverFunctionGuardMiddleware = createMiddleware().server(({ request, next }) => {
  const url = new URL(request.url);

  if (
    isBlockedServerFunctionRequest(
      url.pathname,
      request.headers,
      process.env.TSS_SERVER_FN_BASE ?? DEFAULT_SERVER_FN_BASE,
    )
  ) {
    return new Response("Forbidden", {
      status: 403,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  }

  return next();
});

const customDomainMiddleware = createMiddleware().server(async ({ request, next }) => {
  const url = new URL(request.url);

  const hostHeader = (getRequestHeader("host") ?? url.host).split(":")[0].toLowerCase();
  const forwardedHost = getRequestHeader("x-forwarded-host")?.split(",")[0].trim().split(":")[0].toLowerCase();
  const hostname = process.env.CUSTOM_DOMAIN ?? hostHeader;
  if (process.env.CUSTOM_DOMAIN === undefined && forwardedHost !== undefined && forwardedHost !== hostHeader)
    return new Response(null, { status: 421 });
  const main = isMainDomain(hostname);
  if (
    main &&
    (url.pathname.startsWith("/_") ||
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/assets/") ||
      (url.pathname.includes(".") && !url.pathname.endsWith(".md") && !url.pathname.endsWith(".txt")))
  )
    return next();
  if (!main && !publicRoute(url.pathname, request.method)) return new Response(null, { status: 404 });
  // Get domain configuration (static or from backend)
  const domainConfiguration = await getDomainConfiguration(hostname);

  if (domainConfiguration.type === "not-configured") return new Response(null, { status: 404 });
  const originalPathParts = url.pathname.split("/").filter(Boolean);
  const pathParts = [...originalPathParts];
  if (domainConfiguration.type === "custom-domain") {
    if (
      !isMainDomain(hostHeader) &&
      hostHeader !== "aya.is" &&
      !hostHeader.endsWith(".aya.is") &&
      hostHeader === hostname
    ) {
      const { websiteResponse } = await import("./server/website");
      const response = await websiteResponse(
        request,
        hostname,
        domainConfiguration.profileSlug,
        pathParts[0] ?? domainConfiguration.defaultCulture,
        pathParts.slice(1),
      );
      if (response !== null) return response;
    }
    // Handle the case where the path is just /{locale}.md (e.g., /tr.md)
    // In this case, we need to transform it to /{locale}/{profileSlug}.md
    if (pathParts.length === 1 && pathParts[0] !== undefined && pathParts[0].endsWith(".md")) {
      const localeWithMd = pathParts[0];
      const locale = localeWithMd.slice(0, -3); // Remove .md suffix
      pathParts[0] = locale;
      pathParts.push(`${domainConfiguration.profileSlug}.md`);
    } else if (predefinedSlugs.includes(pathParts[0])) {
      // System route (e.g., /auth/callback) — no profile slug injection
    } else {
      // Standard case: insert profile slug after locale
      pathParts.splice(1, 0, domainConfiguration.profileSlug);
    }
  }

  // Parse site_theme cookie for SSR theme rendering
  const cookies = request.headers.get("cookie") ?? undefined;
  const cookieHeader = main ? cookies : publicCookies(cookies);
  let ssrTheme: string | undefined;
  if (cookieHeader !== undefined) {
    const themeMatch = cookieHeader.match(/(?:^|;\s*)site_theme=([^;]+)/);
    if (themeMatch !== null && themeMatch[1] !== undefined) {
      ssrTheme = themeMatch[1];
    }
  }

  const acceptLanguageHeader = getRequestHeader("accept-language") ?? undefined;

  const requestContext: RequestContext = {
    domainConfiguration: domainConfiguration,
    path: pathParts,
    originalPath: originalPathParts,
    cookieHeader,
    acceptLanguageHeader,
    ssrTheme,
  };

  const { requestContextBinder } = await import("./server/request-context-binder");
  return requestContextBinder.run(requestContext, () => {
    return next({ context: { requestContext } });
  });
});

export const startInstance = createStart(() => {
  return {
    // Custom domain middleware runs first to set up request context with rewritten paths
    // Markdown middleware then uses the rewritten path for custom domains
    requestMiddleware: [serverFunctionGuardMiddleware, customDomainMiddleware, markdownMiddleware],
  };
});
