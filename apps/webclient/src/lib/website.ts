// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import type { Profile, ProfilePage, StoryEx } from "@/modules/backend/types";

export type FileTree = Record<string, { content: string; binary: boolean }>;
export type SiteData = {
  domain?: string;
  siteTheme?: import("./site-theme.ts").SiteTheme;
  locale: string;
  profile: Pick<Profile, "title" | "description" | "slug" | "profile_picture_uri">;
  stories: StoryEx[];
  story?: StoryEx;
  page?: ProfilePage;
};
// Keep article bodies, arbitrary properties and other profile fields out of the list payload.
export function storyListItem(story: StoryEx) {
  const author = story.author_profile;
  const props = story.properties;
  return {
    slug: story.slug,
    title: story.title,
    summary: story.summary,
    story_picture_uri: story.story_picture_uri,
    locale_code: story.locale_code?.trim(),
    kind: story.kind,
    published_at: story.published_at,
    created_at: story.created_at,
    author_profile:
      author === null || author === undefined
        ? null
        : {
            slug: author.slug,
            title: author.title,
            profile_picture_uri: author.profile_picture_uri,
          },
    properties:
      story.kind !== "activity"
        ? null
        : {
            activity_kind: props?.activity_kind,
            date_mode: props?.date_mode,
            activity_time_start: props?.activity_time_start,
            activity_time_end: props?.activity_time_end,
          },
  };
}

export const templates: Record<string, string> = {
  "index.html": "<main>{% for story in stories %}{{ story-card }}{% endfor %}</main>",
  "story.html":
    '<main><article><h1>{{ story.title }}</h1><div class="content">{{ story.content }}</div></article></main>',
  "page.html": '<main><h1>{{ page.title }}</h1><div class="content">{{ page.content }}</div></main>',
  "partials/header.html":
    '<header><a href="/{{ locale }}">{{ profile.title }}</a><p>{{ profile.description }}</p></header>',
  "partials/story-card.html":
    '<article><h2><a href="{{ story.url }}">{{ story.title }}</a></h2><p>{{ story.summary }}</p></article>',
  "partials/footer.html": "<footer>© {{ profile.title }}</footer>",
  "layout.html":
    '<!doctype html><html lang="{{ locale }}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{{ title }}</title></head><body>{{ header }}{{ content }}{{ footer }}</body></html>',
  "style.css":
    "body { max-width: 48rem; margin: auto; padding: 5vw; font: 1.1rem/1.65 system-ui; color: #182531; }\na { color: #065b63; }\nheader, footer { padding-block: 2rem; }\nheader a { font-size: 2rem; font-weight: bold; }\n.content { white-space: pre-wrap; }\nimg { max-width: 100%; }",
  "script.js": "",
};

function escapeText(value: string | null | undefined) {
  return (value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function asset(files: FileTree, name: string) {
  const file = files[name];
  const types: Record<string, string> = {
    png: "png",
    jpg: "jpeg",
    jpeg: "jpeg",
    gif: "gif",
    webp: "webp",
    avif: "avif",
  };
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  if (file?.binary !== true || !Object.hasOwn(types, extension) || /[^A-Za-z0-9+/=]/.test(file.content)) return "";
  return "data:image/" + types[extension] + ";base64," + file.content;
}

export function publishedFiles(tree: FileTree): FileTree {
  return Object.fromEntries(
    Object.entries(tree)
      .filter(([name]) => name.startsWith("_site/") && !name.endsWith("/"))
      .map(([name, file]) => [name.slice(6), file]),
  );
}

// Expand a fixed vocabulary, never evaluate expressions or parse interpolated data as templates.
export async function renderWebsite(
  files: FileTree,
  data: SiteData,
  loadControls: (stories: boolean | "media" | "pdf") => Promise<{ js: string; css: string }> = async (stories) =>
    stories === "media"
      ? (await import("virtual:aya-site-media")).default
      : stories === "pdf"
        ? (await import("virtual:aya-site-pdf")).default
        : stories
          ? (await import("virtual:aya-site-stories")).default
          : (await import("virtual:aya-site-controls")).default,
) {
  let media: "media" | "pdf" | undefined;
  let rendered: string | undefined;
  // Only a fixed AYA document can use the real origin. Never expand custom HTML in that document.
  if (
    typeof window === "undefined" &&
    data.story !== undefined &&
    files["story.html"]?.binary === false &&
    /{{\s*story-reader\s*}}/.test(files["story.html"].content)
  ) {
    const { storyDocument } = await import("./site-markdown.ts");
    const document = await storyDocument(data.story.content ?? "");
    rendered = document.html;
    media = document.media;
  }
  const markdownSlots: number[] = [];
  let needsControls = false;
  let list: string | undefined;
  const read = (name: string) => (files[name]?.binary === false ? files[name].content : (templates[name] ?? ""));
  const name = data.story !== undefined ? "story.html" : data.page !== undefined ? "page.html" : "index.html";
  const full = /^\s*(?:<!doctype\s+html|<html\b)/i.test(read(name));
  const source =
    media === undefined
      ? full
        ? read(name)
        : read("layout.html")
      : `<!doctype html><html lang="{{ locale }}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{{ story.title }} · {{ site.domain }}</title></head><body>
  <header><a class="brand" href="/{{ locale }}">{{ site.domain }}</a><nav><div class="preferences">{{ theme-menu }}{{ language-menu }}</div></nav></header>
  <main class="reader"><a class="back" href="/{{ locale }}#archive">← {{ profile.title }}</a><time datetime="{{ story.date }}">{{ story.day }}</time><h1>{{ story.title }}</h1><article class="prose aya-markdown">{{ story-markdown }}</article><a class="source" href="https://aya.is/{{ locale }}/{{ profile.slug }}/stories/{{ story.slug }}">AYA ↗</a></main>
  <footer><a class="author" href="https://aya.is/{{ locale }}/{{ profile.slug }}">{{ profile.title }}</a><a href="https://aya.is/{{ locale }}">AYA ↗</a></footer></body></html>`;
  const profile = data.profile;
  let remaining = 12 * 1024 * 1024;
  let operations = 20000;
  const chunks: string[] = [];
  function append(text: string) {
    remaining -= text.length;
    if (remaining < 0 || --operations < 0) throw new Error("Site output limit");
    chunks.push(text);
  }
  function expand(input: string, story: StoryEx | undefined, depth: number) {
    if (depth > 5 || input.length > remaining) throw new Error("Site template limit");
    let offset = 0;
    const tokens = /\{\{\s*([a-z.-]+|asset "[^"\n]+")\s*\}\}|\{%\s*for story in stories\s*%\}/g;
    for (let match = tokens.exec(input); match !== null; match = tokens.exec(input)) {
      append(input.slice(offset, match.index));
      const key = match[1];
      if (key === undefined) {
        const end = /\{%\s*endfor\s*%\}/g;
        end.lastIndex = tokens.lastIndex;
        const closing = end.exec(input);
        if (closing === null) throw new Error("Missing endfor");
        const body = input.slice(tokens.lastIndex, closing.index);
        for (const item of data.stories.slice(0, 50)) expand(body, item, depth + 1);
        tokens.lastIndex = end.lastIndex;
      } else if (key === "header" || key === "footer" || key === "story-card" || key === "content") {
        expand(read(key === "content" ? name : "partials/" + key + ".html"), story, depth + 1);
      } else if (
        (key === "story-markdown" || key === "story-reader") &&
        data.story !== undefined &&
        story === data.story
      ) {
        markdownSlots.push(chunks.length);
        append("");
      } else if (key === "story-list") {
        needsControls = true;
        if (list === undefined) {
          const items = data.stories.map(storyListItem);
          const fallback = items
            .map(
              (item) =>
                '<a href="/' +
                encodeURIComponent(data.locale) +
                "/stories/" +
                encodeURIComponent(item.slug ?? "") +
                '">' +
                escapeText(item.title) +
                "</a>",
            )
            .join("<br>");
          list = '<div data-aya-stories="' + escapeText(JSON.stringify(items)) + '">' + fallback + "</div>";
        }
        append(list);
      } else if (key === "language-menu" || key === "theme-menu") {
        needsControls = true;
        append(
          key === "language-menu" ? '<span data-aya-menu="language"></span>' : '<span data-aya-menu="theme"></span>',
        );
      } else if (key.startsWith('asset "')) {
        append(asset(files, key.slice(7, -1)));
      } else {
        const fields: Record<string, string | null | undefined> = {
          locale: data.locale,
          title: data.story?.title ?? data.page?.title ?? profile.title,
          "profile.title": profile.title,
          "profile.description": profile.description,
          "profile.slug": profile.slug,
          "profile.picture": profile.profile_picture_uri,
          "story.title": story?.title,
          "story.slug": story?.slug,
          "story.summary": story?.summary,
          "story.content": story?.content,
          "story.image": story?.story_picture_uri,
          "site.domain": data.domain ?? profile.slug,
          "story.day": story?.published_at?.slice(0, 10),
          "story.date": story?.published_at,
          "story.url": "/" + encodeURIComponent(data.locale) + "/stories/" + encodeURIComponent(story?.slug ?? ""),
          "page.title": data.page?.title,
          "page.slug": data.page?.slug,
          "page.summary": data.page?.summary,
          "page.content": data.page?.content,
        };
        append(Object.hasOwn(fields, key) ? escapeText(fields[key]) : "");
      }
      offset = tokens.lastIndex;
    }
    append(input.slice(offset));
  }
  expand(source, data.story, 0);
  if (markdownSlots.length > 0 && data.story !== undefined) {
    const { renderStoryMarkdown } = await import("./site-markdown.ts");
    const body = rendered ?? (await renderStoryMarkdown(data.story.content ?? ""));
    remaining -= body.length * markdownSlots.length;
    if (remaining < 0) throw new Error("Site output limit");
    for (const slot of markdownSlots) chunks[slot] = body;
  }
  const controls = needsControls ? await loadControls(media ?? list !== undefined) : null;
  const markup = chunks.join("");
  const html =
    data.siteTheme === undefined
      ? markup
      : markup.replace(/<html(?=[\s>])/i, () => '<html data-aya-persist-theme data-theme="' + data.siteTheme + '"');
  chunks.length = 0;
  // CSS supports assets, never dynamic profile data.
  let last = 0;
  const css = full && !Object.hasOwn(files, "style.css") ? "" : read("style.css");
  for (const match of css.matchAll(/\{\{\s*asset "([^"\n]+)"\s*\}\}/g)) {
    append(css.slice(last, match.index));
    append(asset(files, match[1]));
    last = match.index + match[0].length;
  }
  append(css.slice(last));
  const style = "<style>" + ((controls?.css ?? "") + chunks.join("")).replaceAll("<", "\\3c ") + "</style>";
  const js = ((controls === null ? "" : controls.js + "\n;") + (media === undefined ? read("script.js") : ""))
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .replaceAll(/<\/script/gi, (token) => "<\\/" + token.slice(2));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(js));
  const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
  const policy =
    "default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; script-src 'sha256-" +
    hash +
    "'";
  const script = js.length === 0 ? "" : "<script>" + js + "</script>";
  const styled = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => style + "</head>") : style + html;
  return {
    html: /<\/body>/i.test(styled) ? styled.replace(/<\/body>/i, () => script + "</body>") : styled + script,
    sandbox: media === undefined ? "sandbox allow-scripts; " : "sandbox allow-scripts allow-same-origin; ",
    policy:
      policy +
      (media === undefined ? "" : "; frame-src https://www.youtube.com/embed/") +
      (media === "pdf" ? "; worker-src data:; connect-src 'self'" : ""),
  };
}
