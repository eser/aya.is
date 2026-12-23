// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { isValidLocale } from "./locale-utils.ts";
import type { Profile, ProfilePage, StoryEx } from "@/modules/backend/types";

export type FileTree = Record<string, { content: string; binary: boolean }>;
export type SiteData = {
  domain?: string;
  previewDomain?: string;
  siteTheme?: import("./site-theme.ts").SiteTheme;
  locale: string;
  profile: Pick<
    Profile,
    "title" | "description" | "slug" | "profile_picture_uri" | "translation_locales" | "default_locale" | "locale_code"
  > & {
    links?: Pick<NonNullable<Profile["links"]>[number], "kind" | "visibility" | "uri">[];
    pages?: Pick<ProfilePage, "title" | "slug" | "visibility">[];
  };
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

function profileFields(profile: SiteData["profile"]) {
  const locales = new Set<string>();
  for (const value of [profile.default_locale, ...(profile.translation_locales ?? []), profile.locale_code]) {
    const code = value?.trim() ?? "";
    if (isValidLocale(code)) locales.add(code);
  }
  const fields: Record<string, string> = {
    "profile.name": profile.title.split(" | ", 1)[0]?.trim() ?? profile.title,
    "profile.locales": [...locales].join(" "),
  };
  for (const link of profile.links ?? []) {
    if (link.visibility !== "public" || typeof link.uri !== "string") continue;
    const url = URL.parse(link.uri);
    if (url === null || url.protocol !== "https:" || url.username !== "" || url.password !== "") continue;
    fields["profile.link." + link.kind] ??= url.href;
  }
  return fields;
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

// A story or PDF must not depend on fetching every other article in the profile.
export function needsStoryList(files: FileTree, parts: string[]) {
  if (parts.length === 0) return true;
  const detail = parts.length === 2 ? "story.html" : "page.html";
  return Object.entries(files).some(
    ([name, file]) =>
      !file.binary &&
      (name === detail || name === "layout.html" || name.startsWith("partials/")) &&
      /{{\s*story-list\s*}}|<aya-story-list[\s>]|{%\s*for story in stories\s*%}/i.test(file.content),
  );
}

// Expand a fixed vocabulary, never evaluate expressions or parse interpolated data as templates.
export async function renderWebsite(
  files: FileTree,
  data: SiteData,
  loadControls: (stories: boolean | "media" | "pdf" | "stories-pdf") => Promise<{ js: string; css: string }> = async (
    stories,
  ) =>
    stories === "stories-pdf"
      ? (await import("virtual:aya-site-stories-pdf")).default
      : stories === "media"
        ? (await import("virtual:aya-site-media")).default
        : stories === "pdf"
          ? (await import("virtual:aya-site-pdf")).default
          : stories
            ? (await import("virtual:aya-site-stories")).default
            : (await import("virtual:aya-site-controls")).default,
) {
  let media: "media" | "pdf" | undefined;
  let reader = false;
  const publicSite = data.domain !== undefined;
  const detail = data.story ?? data.page;
  const readerKey = data.story !== undefined ? "story-reader" : "page-reader";
  const markdownKey = data.story !== undefined ? "story-markdown" : "page-markdown";
  const markdownSlots: number[] = [];
  let needsControls = false;
  let list: string | undefined;
  const read = (name: string) => (files[name]?.binary === false ? files[name].content : (templates[name] ?? ""));
  const name = data.story !== undefined ? "story.html" : data.page !== undefined ? "page.html" : "index.html";
  const full = /^\s*(?:<!doctype\s+html|<html\b)/i.test(read(name));
  const source = full ? read(name) : read("layout.html");
  const profile = data.profile;
  const profileValues = profileFields(profile);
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
    // Expand only template tags, never markup interpolated from a profile or story.
    input = input.replace(
      /<aya-(theme-menu|language-menu|story-list|story-content|page-content)\s*>\s*<\/aya-\1\s*>/gi,
      (_, key: string) => "{{ " + key.toLowerCase().replace(/-content$/, "-reader") + " }}",
    );
    let offset = 0;
    const tokens = /\{\{\s*([a-z0-9.-]+|asset "[^"\n]+")\s*\}\}|\{%\s*for story in stories\s*%\}/g;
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
      } else if ((key === markdownKey || key === readerKey) && detail !== undefined && story === data.story) {
        if (key === readerKey) reader = true;
        markdownSlots.push(chunks.length);
        append("");
      } else if (key === "profile.pages") {
        for (const page of profile.pages ?? []) {
          if (page.visibility !== "public" || !/^[a-zA-Z0-9_-]+$/.test(page.slug)) continue;
          const href = "/" + encodeURIComponent(data.locale) + "/" + page.slug;
          append(`<a href="${escapeText(href)}">${escapeText(page.title)}</a>`);
        }
      } else if (Object.hasOwn(profileValues, key)) {
        append(escapeText(profileValues[key]));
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
          "site.domain": data.domain ?? data.previewDomain ?? profile.slug,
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
  if (markdownSlots.length > 0 && detail !== undefined) {
    const { storyDocument } = await import("./site-markdown.ts");
    const { html: body, media: kind } = await storyDocument(detail.content ?? "");
    if (reader && typeof window === "undefined") media = kind;
    remaining -= body.length * markdownSlots.length;
    if (remaining < 0) throw new Error("Site output limit");
    for (const slot of markdownSlots) chunks[slot] = body;
  }
  const markup = chunks.join("");
  if (/<aya-pdf[\s>]/i.test(markup)) media = "pdf";
  else if (media === undefined && /<aya-youtube[\s>]/i.test(markup)) media = "media";
  const mode = list !== undefined ? (media === "pdf" ? "stories-pdf" : true) : (media ?? false);
  const controls = needsControls || media !== undefined ? await loadControls(mode) : null;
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
  // Separate script elements keep a syntax error in script.js from disabling AYA controls.
  const scripts = [controls?.js ?? "", read("script.js")]
    .filter((code) => code.length > 0)
    .map((code) =>
      code
        .replaceAll("\r\n", "\n")
        .replaceAll("\r", "\n")
        .replaceAll(/<\/script/gi, (token) => "<\\/" + token.slice(2)),
    );
  // Previous custom-domain logins stored bearer credentials. Run before any author markup.
  const cleanup =
    "try{for(const k of ['auth_token','auth_token_expires_at','auth_session'])localStorage.removeItem(k)}catch{}";
  const hashes = await Promise.all((publicSite ? [cleanup, ...scripts] : scripts).map(scriptHash));
  const policy =
    "default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; script-src " +
    (hashes.length === 0 ? "'none'" : hashes.map((hash) => "'sha256-" + hash + "'").join(" "));
  const script = scripts.map((code) => "<script>" + code + "</script>").join("");
  const styled = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => style + "</head>") : style + html;
  const page = /<\/body>/i.test(styled) ? styled.replace(/<\/body>/i, () => script + "</body>") : styled + script;
  return {
    html: publicSite
      ? "<!doctype html><script>" + cleanup + "</script>" + page.replace(/^\s*<!doctype\s+html>/i, "")
      : page,
    sandbox: publicSite
      ? ""
      : media === undefined
        ? "sandbox allow-scripts; "
        : "sandbox allow-scripts allow-same-origin; ",
    policy:
      policy +
      (publicSite ? "; connect-src 'self' https:" : "") +
      (media === undefined ? "" : "; frame-src https://www.youtube.com/embed/") +
      (media === "pdf" ? (publicSite ? "; worker-src data:" : "; worker-src data:; connect-src 'self' https:") : ""),
  };
}

async function scriptHash(source: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}
