// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { it, expect } from "vitest";
import { publicRoute, publicCookies } from "./public-domain";
it.each([
  "/",
  "/en",
  "/tr/cv",
  "/tr/links",
  "/tr/stories",
  "/en/stories/hello",
  "/tr/stories/hello.md",
  "/tr.md",
  "/tr/members",
  "/tr/qa",
  "/aya-site-theme/dark",
])("retains public route %s", (path) => {
  expect(publicRoute(path, "GET")).toBe(true);
  expect(publicRoute(path, "POST")).toBe(false);
});
it.each([
  "/api/auth/session",
  "/_serverFn/abc",
  "/auth/callback",
  "/mailbox",
  "/tr/settings",
  "/en/%73ettings",
  "/en/mailbox",
  "/en/connect-cli",
  "/tr/stories/new",
  "/tr/cv/edit",
  "/tr/settings%2Ffiles",
  "/en/members/candidates",
])("excludes app route %s", (path) => expect(publicRoute(path, "GET")).toBe(false));
it("passes only display preferences into public rendering", () => {
  expect(publicCookies("aya_session=fixture; SITE_LOCALE=tr; site_theme=dark; other=private")).toBe(
    "SITE_LOCALE=tr; site_theme=dark",
  );
});
