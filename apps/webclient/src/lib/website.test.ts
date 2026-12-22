// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { describe, expect, it } from "vitest";
import { publishedFiles, renderWebsite, type SiteData } from "./website";
import type { StoryEx } from "@/modules/backend/types";

const text = (content: string) => ({ content, binary: false });
const story = { slug: "one", title: 'A & "B"', content: "<script>bad()</script>", summary: "{{ header }}" } as StoryEx;
const data: SiteData = { locale: "tr", profile: { slug: "eser", title: "Eser" }, stories: [story] };

describe("custom website", () => {
  it("keeps unpublished paths and empty directories out of preview", () => {
    expect(publishedFiles({ secret: text("hidden"), "_site/": text(""), "_site/index.html": text("ok") })).toEqual({
      "index.html": text("ok"),
    });
  });
  it("combines partial overrides with escaped AYA stories without reparsing them", async () => {
    const { html } = await renderWebsite({ "partials/header.html": text("<h1>{{ profile.title }}</h1>") }, data);
    expect(html).toContain("<h1>Eser</h1>");
    expect(html).toContain('href="/tr/stories/one"');
    expect(html).toContain("A &amp; &quot;B&quot;");
    expect(html).toContain("{{ header }}");
  });
  it("supports full HTML, embedded uploads, stylesheet and a hashed script", async () => {
    const { html, policy } = await renderWebsite(
      {
        "story.html": text(
          "<html><head></head><body>{{ story.content }}<img src='{{ asset \"x.png\" }}'></body></html>",
        ),
        "style.css": text("p{color:red}"),
        "script.js": text("document.title='ok'"),
        "x.png": { content: "AQ==", binary: true },
      },
      { ...data, story },
    );
    expect(html).not.toContain("<header>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("data:image/png;base64,AQ==");
    expect(html).toContain("<style>p{color:red}</style>");
    expect(html).toContain("<script>document.title='ok'</script>");
    expect(policy).toMatch(/script-src 'sha256-/);
    expect(policy).toContain("default-src 'none'");
  });
  it("rejects recursive partials and missing loop terminators", async () => {
    await expect(renderWebsite({ "partials/footer.html": text("{{ footer }}") }, data)).rejects.toThrow();
    await expect(renderWebsite({ "index.html": text("{% for story in stories %}") }, data)).rejects.toThrow();
  });
});
