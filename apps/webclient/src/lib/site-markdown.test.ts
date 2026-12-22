// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { describe, expect, it } from "vitest";
import { renderStoryMarkdown } from "./site-markdown";
import { youtubeVideoId } from "../components/userland/embeds/story-material";

describe("custom story Markdown", () => {
  it("shares heading offsets, anchors, GFM and dual-theme syntax highlighting", async () => {
    const html = await renderStoryMarkdown(
      [
        "# Heading",
        "",
        "~~gone~~ **bold**",
        "",
        "|Name|Count|",
        "|---|---|",
        "|test|2|",
        "",
        "```javascript",
        "const value = 3",
        "```",
      ].join("\n"),
    );
    expect(html).toContain('<h2 id="heading"><a href="#heading">Heading</a></h2>');
    expect(html).toContain("<del>gone</del>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<table>");
    expect(html).toContain("github-light github-dark");
  });

  it("loads language aliases on demand and keeps unknown code readable", async () => {
    const html = await renderStoryMarkdown(
      ["```ts", "const count: number = 1", "```", "", "```unknown-example", "<unsafe />", "```"].join("\n"),
    );
    expect(html).toContain("--shiki-dark:");
    expect(html).toContain("&lt;unsafe /&gt;");
    expect(html).not.toContain("<unsafe />");
  });

  it("leaves expressions inert and rejects raw HTML and unsafe links", async () => {
    const html = await renderStoryMarkdown(
      '{2 + 3}\n\n<script>bad()</script>\n\n<iframe src="https://example.org"></iframe>\n\n[bad](javascript:bad)',
    );
    expect(html).toContain("{2 + 3}");
    expect(html).not.toMatch(/<script|<iframe|javascript:/i);
  });

  it("keeps PDF links and literal embed examples in code blocks", async () => {
    const html = await renderStoryMarkdown(
      '<PDF src="https://example.org/doc.pdf" />\n\n```plain\n%[https://youtu.be/abcdefghijk]\n```',
    );
    expect(html).toContain('href="https://example.org/doc.pdf"');
    expect(html).not.toContain("<iframe");
  });

  it.each([
    "https://youtu.be/abcdefghijk?t=2",
    "https://www.youtube.com/watch?v=abcdefghijk",
    "https://youtube.com/embed/abcdefghijk",
  ])("recognizes %s", (url) => {
    expect(youtubeVideoId(url)).toBe("abcdefghijk");
  });
  it.each(["https://notyoutube.com/embed/abcdefghijk", "https://youtube.com/embed/too-short", "javascript:bad"])(
    "rejects %s",
    (url) => {
      expect(youtubeVideoId(url)).toBeNull();
    },
  );
});
