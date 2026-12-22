// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { describe, expect, it } from "vitest";
import { cleanThemeLink, currentSiteTheme, siteThemeRedirect } from "./site-theme";
import { renderWebsite } from "../lib/website";

function visit(path: string, cookie = "") {
  return new Request("https://example.test" + path, { headers: { cookie } });
}

describe("custom site theme", () => {
  it.each(["light", "dark"])("sets a persistent host-only %s preference and returns to a clean path", async (mode) => {
    const result = siteThemeRedirect(visit("/aya-site-theme/" + mode + "/tr/stories/test?ref=a"));
    expect(result?.status).toBe(303);
    expect(result?.headers.get("location")).toBe("/tr/stories/test?ref=a");
    const cookie = result?.headers.get("set-cookie") ?? "";
    expect(cookie).toBe("__Host-aya-site-theme=" + mode + "; Max-Age=31536000; Path=/; Secure; HttpOnly; SameSite=Lax");
    const theme = currentSiteTheme(visit("/en/cv", "other=1; " + cookie.split(";")[0]));
    expect(theme).toBe(mode);
    const { html } = await renderWebsite(
      {},
      { locale: "en", profile: { title: "Test", slug: "test" }, stories: [], siteTheme: theme },
    );
    expect(html).toContain('data-aya-persist-theme data-theme="' + mode + '"');
    expect(html).not.toContain("?theme=");
  });
  it("clears the cookie on system and ignores unknown values", () => {
    const result = siteThemeRedirect(visit("/aya-site-theme/system/"));
    expect(result?.headers.get("location")).toBe("/");
    expect(result?.headers.get("set-cookie")).toContain("Max-Age=0;");
    expect(currentSiteTheme(visit("/"))).toBe("system");
    expect(currentSiteTheme(visit("/", "__Host-aya-site-theme=untrusted"))).toBe("system");
  });
  it("strips legacy parameters without changing the saved preference", () => {
    const result = cleanThemeLink(visit("/tr/cv?ref=b&theme=dark&theme=light"));
    expect(result?.headers.get("location")).toBe("/tr/cv?ref=b");
    expect(result?.headers.has("set-cookie")).toBe(false);
    expect(cleanThemeLink(visit("/en"))).toBeNull();
  });
  it.each(["dark//outside.example", "blue/en", "dark/tr/%2F%2Foutside", "dark/tr/settings/edit"])(
    "rejects invalid selection or location %s",
    (value) => {
      const result = siteThemeRedirect(visit("/aya-site-theme/" + value));
      expect(result?.status).toBe(400);
      expect(result?.headers.has("set-cookie")).toBe(false);
    },
  );
});
