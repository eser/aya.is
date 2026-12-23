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
  it("includes all public cards without exposing bodies or evaluating titles as markup", async () => {
    const stories = Array.from({ length: 51 }, (_, i) => ({
      ...story,
      slug: "post-" + i,
      title: '<em>"{{ theme-menu }}"</em>',
      locale_code: "tr  ",
      properties: { privateField: "omitted" },
    }));
    const { html } = await renderWebsite(
      { "index.html": text("{{ story-list }}") },
      { ...data, stories },
      (withStories) => {
        expect(withStories).toBe(true);
        return Promise.resolve({ js: "cards()", css: "" });
      },
    );
    expect(html).toContain('href="/tr/stories/post-50"');
    expect(html).toContain("&quot;locale_code&quot;:&quot;tr&quot;");
    expect(html).toContain("&lt;em&gt;");
    expect(html).not.toMatch(/<em>|bad\(\)|privateField|data-aya-menu/);
  });

  it("only loads AYA controls for explicit menu tokens and hashes them independently of the author script", async () => {
    let builds = 0;
    const load = () => {
      builds += 1;
      return Promise.resolve({ js: "initMenus()", css: ".aya-popup{}" });
    };
    const plain = await renderWebsite(
      { "index.html": text("{{ profile.title }}") },
      { ...data, profile: { ...data.profile, title: "{{ language-menu }}" } },
      load,
    );
    expect(plain.html).not.toContain("data-aya-menu");
    expect(builds).toBe(0);
    const result = await renderWebsite(
      {
        "partials/header.html": text("{{ language-menu }}{{ theme-menu }}"),
        "script.js": text("initPage()"),
        "style.css": text("nav{}"),
      },
      data,
      load,
    );
    expect(builds).toBe(1);
    expect(result.html).toContain('<span data-aya-menu="language"></span><span data-aya-menu="theme"></span>');
    expect(result.html).toContain("<style>.aya-popup{}nav{}</style>");
    expect(result.html).toContain("<script>initMenus()</script><script>initPage()</script>");
    for (const code of ["initMenus()", "initPage()"]) {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
      expect(result.policy).toContain("'sha256-" + btoa(String.fromCharCode(...new Uint8Array(digest))) + "'");
    }
  });
  it("rejects recursive partials and missing loop terminators", async () => {
    await expect(renderWebsite({ "partials/footer.html": text("{{ footer }}") }, data)).rejects.toThrow();
    await expect(renderWebsite({ "index.html": text("{% for story in stories %}") }, data)).rejects.toThrow();
  });
});

describe("AYA story reader", () => {
  const files = {
    "story.html": text("custom {{ story-reader }}"),
    "style.css": text("body{color:blue}</style><script>bad()</script>"),
    "script.js": text("customCode()"),
    "partials/header.html": text("customHeader"),
  };
  const controls = (mode: boolean | string) =>
    Promise.resolve({ js: "trusted(" + JSON.stringify(mode) + ")", css: "" });
  const page = {
    id: "cv",
    title: "CV",
    slug: "cv",
    summary: "",
    sort_order: 0,
    visibility: "public",
    can_remove: false,
    content: "### Engineer *(Jan 2020 - Present)*\n\n**Role**\n\n<script>bad()</script>",
  } as const;
  it.each([
    ["%[https://youtu.be/abcdefghijk]", "media"],
    ['<PDF src="https://files.speakerdeck.com/presentations/ba782cd27ff947bfab6d9b825ef20f57/test.pdf" />', "pdf"],
  ])("keeps custom scripts and templates with %s", async (content, mode) => {
    const result = await renderWebsite(
      files,
      { ...data, domain: "profile.example", story: { ...story, content } },
      controls,
    );
    const pageResult = await renderWebsite(
      { ...files, "page.html": text("{{ page-reader }}") },
      { ...data, domain: "profile.example", page: { ...page, content } },
      controls,
    );
    expect(pageResult.html).toContain('trusted("' + mode + '")');
    expect(pageResult.html).toContain("customCode()");
    expect(pageResult.policy.includes("worker-src")).toBe(mode === "pdf");
    expect(result.sandbox).toBe("");
    expect(result.html).toContain("body{color:blue}");
    expect(result.html).toContain('trusted("' + mode + '")');
    expect(result.html).toContain("customHeader");
    expect(result.html).toContain("customCode()");
    expect(result.html.indexOf("localStorage.removeItem")).toBeLessThan(result.html.indexOf("customCode()"));
    expect(result.html).not.toContain("<script>bad");
    expect(result.policy.includes("worker-src")).toBe(mode === "pdf");
  });
  it.each(["{{ page-reader }}", "<aya-page-content></aya-page-content>", "{{ page-markdown }}"])(
    "shares the story renderer with profile pages via %s",
    async (template) => {
      const result = await renderWebsite({ ...files, "page.html": text(template) }, { ...data, page }, controls);
      const storyResult = await renderWebsite(files, { ...data, story: { ...story, content: page.content } }, controls);
      const heading = storyResult.html.match(/<h4.*?<\/h4>/)?.[0];
      expect(heading).toContain("<em>(Jan 2020 - Present)</em>");
      expect(result.html).toContain(heading);
      expect(result.html).toContain("<strong>Role</strong>");
      expect(result.html).not.toContain("<script>bad");
    },
  );
  it("keeps raw page content escaped and ignores story slots on pages", async () => {
    const result = await renderWebsite(
      { ...files, "page.html": text("{{ page.content }}{{ story-reader }}") },
      { ...data, page },
      controls,
    );
    expect(result.html).toContain("&lt;script&gt;");
    expect(result.html).not.toContain("<strong>Role</strong>");
  });
  it("combines menu, story, feed and standalone media tags", async () => {
    const template =
      '<aya-theme-menu></aya-theme-menu><aya-language-menu></aya-language-menu><aya-story-content></aya-story-content><aya-story-list></aya-story-list><aya-youtube video-id="abcdefghijk"></aya-youtube><aya-pdf src="https://example.org/test.pdf"></aya-pdf>';
    const result = await renderWebsite(
      { ...files, "story.html": text(template) },
      { ...data, domain: "profile.example", story: { ...story, content: "**hello**" } },
      controls,
    );
    expect(result.html).toContain('trusted("stories-pdf")');
    expect(result.html).toContain("data-aya-menu");
    expect(result.html).toContain("data-aya-stories");
    expect(result.html).toContain("<strong>hello</strong>");
    expect(result.html).toContain("customCode()");
    expect(result.policy).toContain("frame-src https://www.youtube.com/embed/");
  });
  it.each([
    ["{{ story-reader }}", "hello"],
    ["{{ story-markdown }}", "%[https://youtu.be/abcdefghijk]"],
  ])("keeps the ordinary sandbox and custom code for %s", async (template, content) => {
    const result = await renderWebsite(
      { ...files, "story.html": text(template) },
      { ...data, story: { ...story, content } },
      controls,
    );
    expect(result.sandbox).toBe("sandbox allow-scripts; ");
    expect(result.html).toContain("customCode()");
    expect(result.html).toContain("customHeader");
    expect(result.policy).not.toContain("frame-src");
  });
});

describe("public profile fields", () => {
  it("uses the first safe public URL and escapes all profile values exactly once", async () => {
    const profile: SiteData["profile"] = {
      slug: "alice",
      title: "A & B | Developer",
      links: [
        { kind: "github", visibility: "members", uri: "https://private.example" },
        { kind: "github", visibility: "public", uri: "javascript:alert(1)" },
        { kind: "github", visibility: "public", uri: "https://example.org/?a=1&b=2" },
        { kind: "github", visibility: "public", uri: "https://second.example" },
        { kind: "x", visibility: "public", uri: "https://user:pass@example.org" },
      ],
      pages: [
        { slug: "cv", title: "<CV> {{ header }}", visibility: "public" },
        { slug: "draft", title: "secret", visibility: "private" },
        { slug: "secret", title: "hidden", visibility: "unlisted" },
        { slug: "../escape", title: "unsafe", visibility: "public" },
      ],
      default_locale: "tr  ",
      locale_code: "tr",
      translation_locales: ["en", "tr", "unexpected", "pt-PT "],
    };
    const { html, sandbox } = await renderWebsite(
      {
        "index.html": text(
          '<html>{{ profile.name }} {{ profile.locales }} <nav>{{ profile.pages }}</nav><a href="{{ profile.link.github }}">{{ profile.link.x }}{{ profile.link.linkedin }}</a>{{ site.domain }}</html>',
        ),
      },
      { ...data, profile, previewDomain: "alice.example" },
    );
    expect(html).toContain(
      'A &amp; B tr en pt-PT <nav><a href="/tr/cv">&lt;CV&gt; {{ header }}</a></nav><a href="https://example.org/?a=1&amp;b=2"></a>alice.example',
    );
    expect(sandbox).toContain("sandbox");
  });

  it("supports older profiles, padded fallback locales and absent links", async () => {
    const { html } = await renderWebsite(
      {
        "index.html": text(
          "<html>{{ profile.name }}:{{ profile.locales }}:{{ profile.pages }}:{{ profile.link.youtube }}:{{ site.domain }}</html>",
        ),
      },
      {
        ...data,
        profile: { ...data.profile, locale_code: "en  " },
        domain: "site.example",
        previewDomain: "ignored.example",
      },
    );
    expect(html).toContain("Eser:en:::site.example");
  });
});
