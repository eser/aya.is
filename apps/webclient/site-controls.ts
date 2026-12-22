// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { build, type Plugin } from "vite";
import { SUPPORTED_LOCALES } from "./src/lib/locale-utils.ts";

// Compile only the public controls. Never pass application environment or session state into a custom site.
export async function buildSiteControls(withStories: boolean | "media" | "pdf" | "stories-pdf" = true) {
  const root = fileURLToPath(new URL(".", import.meta.url));
  const messages = Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => {
      const { Layout, Search, Common, Locales, Activities, News } = JSON.parse(
        readFileSync(root + "src/messages/" + locale + ".json", "utf8"),
      );
      return [
        locale,
        {
          stories: {
            previous: Common.Previous,
            next: Common.Next,
            empty: Layout["Content not yet available."],
            locales: Locales,
            labels: Object.fromEntries([
              ...["Meetup", "Workshop", "Conference", "Broadcast", "Meeting", "Date Undecided"].map((key) => [
                "Activities." + key,
                Activities[key],
              ]),
              ...["News item image", "No image available"].map((key) => ["News." + key, News[key]]),
            ]),
          },
          language: Layout.Language,
          theme: Search.Themes,
          light: Layout.Light,
          dark: Layout.Dark,
          system: Layout.System,
        },
      ] as const;
    }),
  );
  const output = await build({
    root,
    configFile: false,
    plugins: withStories === true || withStories === "stories-pdf" ? [tailwindcss()] : [],
    envFile: false,
    publicDir: false,
    logLevel: "error",
    mode: "production",
    resolve: { alias: { "@": root + "src" } },
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      __SITE_LABELS__: JSON.stringify(
        Object.fromEntries(Object.entries(messages).map(([locale, { stories: _, ...menu }]) => [locale, menu])),
      ),
      __STORY_LABELS__: JSON.stringify(
        Object.fromEntries(Object.entries(messages).map(([locale, values]) => [locale, values.stories])),
      ),
    },
    build: {
      write: false,
      lib: {
        entry:
          root +
          "src/site-controls/" +
          (typeof withStories === "string" ? withStories : withStories ? "stories" : "menus") +
          ".tsx",
        formats: ["iife"],
        name: "AyaSiteControls",
      },
      minify: true,
    },
  });
  const files = (Array.isArray(output) ? output : [output]).flatMap((result) =>
    "output" in result ? result.output : [],
  );
  const js = files.find((file) => file.type === "chunk" && file.isEntry);
  const css = files.find((file) => file.type === "asset" && file.fileName.endsWith(".css"));
  if (js?.type !== "chunk" || css?.type !== "asset") throw new Error("Missing site controls bundle");
  return { js: js.code, css: String(css.source) };
}
export function siteControlsPlugin(): Plugin {
  const media = new Map<string, ReturnType<typeof buildSiteControls>>();
  const id = "virtual:aya-site-controls";
  const storiesId = "virtual:aya-site-stories";
  let storiesBundle: ReturnType<typeof buildSiteControls> | undefined;
  let bundle: ReturnType<typeof buildSiteControls> | undefined;
  return {
    name: "aya-site-controls",
    resolveId(source) {
      return source === id ||
        source === storiesId ||
        source === "virtual:aya-site-media" ||
        source === "virtual:aya-site-stories-pdf" ||
        source === "virtual:aya-site-pdf"
        ? "\0" + source
        : null;
    },
    async load(source) {
      if (
        source === "\0virtual:aya-site-stories-pdf" ||
        source === "\0virtual:aya-site-media" ||
        source === "\0virtual:aya-site-pdf"
      ) {
        const pending =
          media.get(source) ??
          buildSiteControls(source.endsWith("stories-pdf") ? "stories-pdf" : source.endsWith("-pdf") ? "pdf" : "media");
        media.set(source, pending);
        return "export default " + JSON.stringify(await pending);
      }
      if (source === "\0" + storiesId) {
        storiesBundle ??= buildSiteControls(true);
        return "export default " + JSON.stringify(await storiesBundle);
      }
      if (source !== "\0" + id) return null;
      bundle ??= buildSiteControls(false);
      return "export default " + JSON.stringify(await bundle);
    },
  };
}
