// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import type { Tree } from "./site-sync.ts";

declare const __AYA_SITE_SKILL__: string;
export async function instructions() {
  return typeof __AYA_SITE_SKILL__ === "undefined"
    ? readFile(new URL("./skills/aya-site.md", import.meta.url), "utf8")
    : __AYA_SITE_SKILL__;
}

type Project = { profile: string; domain: string | null; revision: number };
export async function project() {
  const config = JSON.parse(await readFile("aya.json", "utf8")) as Project;
  if (
    typeof config.profile !== "string" ||
    !/^[a-zA-Z0-9_-]+$/.test(config.profile) ||
    !Number.isSafeInteger(config.revision) ||
    (config.domain !== null && typeof config.domain !== "string")
  )
    throw new Error("Invalid aya.json");
  return { profile: config.profile, domain: config.domain, revision: config.revision };
}
export async function saveProject(config: Project, directory = ".") {
  const file = join(directory, "aya.json");
  const temp = directory === "." ? file + "." + randomUUID() : file;
  await writeFile(temp, JSON.stringify(config, null, 2) + "\n", { flag: "wx" });
  if (temp !== file) await rename(temp, file);
}
export async function askProfile() {
  if (!process.stdin.isTTY) throw new Error("Specify a profile: aya site init PROFILE [DIRECTORY]");
  const prompt = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await prompt.question("AYA profile slug: ")).trim();
  } finally {
    prompt.close();
  }
}

const starter: Record<string, string> = {
  "layout.html":
    '<!doctype html>\n<html lang="{{ locale }}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{{ title }}</title></head>\n<body>{{ header }}{{ content }}{{ footer }}</body></html>',
  "partials/header.html":
    '<header><a href="/{{ locale }}">{{ profile.name }}</a>{{ profile.pages }}{{ theme-menu }}<span data-locales="{{ profile.locales }}">{{ language-menu }}</span></header>',
  "partials/footer.html": '<footer><a href="https://aya.is/{{ locale }}/{{ profile.slug }}">AYA</a></footer>',
  "index.html": "<main><h1>{{ profile.title }}</h1><p>{{ profile.description }}</p>{{ story-list }}</main>",
  "story.html": '<main><h1>{{ story.title }}</h1><article class="aya-markdown">{{ story-reader }}</article></main>',
  "page.html": '<main><h1>{{ page.title }}</h1><article class="aya-markdown">{{ page-reader }}</article></main>',
  "style.css":
    "body { max-width: 64rem; margin: auto; padding: 1rem; font: 1rem/1.6 system-ui; overflow-wrap: anywhere; }\nheader {display:flex; align-items:center; gap:1rem} header a {margin-right:auto} img {max-width:100%;height:auto} pre {overflow:auto}\n",
  "script.js": "",
};

export async function initSite(
  profile: string,
  directory: string,
  space: { files: Tree; revision: number; domains: Record<string, boolean> },
) {
  const entries = Object.entries(space.files).filter(([key]) => key.startsWith("_site/") && key !== "_site/");
  const domains = Object.keys(space.domains);
  const domain = domains.length === 1 ? domains[0] : null;
  const files = new Map<string, Buffer | string>();
  for (const [key, entry] of entries) {
    const path = key.slice(6);
    const parts = path.replace(/\/$/, "").split("/");
    if (
      parts.some(
        (p) =>
          !p ||
          [...p].some((char) => char.charCodeAt(0) < 32) ||
          /^[. ]|[. ]$|[\\:]|^(agents\.md|claude\.md|con|nul|aux|prn|com\d|lpt\d)$/i.test(p),
      )
    )
      throw new Error("Unsafe draft path: " + JSON.stringify(path));
    files.set(path, entry.binary ? Buffer.from(entry.content, "base64") : entry.content);
  }
  if (!files.size) for (const [path, content] of Object.entries(starter)) files.set(path, content);
  const skill = await instructions();
  await mkdir(directory, { mode: 0o700 });
  for (const [path, content] of files) {
    const dest = join(directory, "src", path);
    await mkdir(path.endsWith("/") ? dest : dirname(dest), { recursive: true });
    if (!path.endsWith("/")) await writeFile(dest, content, { flag: "wx" });
  }
  await saveProject({ profile, domain, revision: space.revision }, directory);
  const skills = join(directory, ".agents", "skills", "aya-site");
  await mkdir(skills, { recursive: true });
  await writeFile(join(skills, "SKILL.md"), skill, { flag: "wx" });
  await writeFile(join(directory, "AGENTS.md"), skill.slice(skill.indexOf("# AYA profile websites")), { flag: "wx" });
  await writeFile(join(directory, "CLAUDE.md"), "@AGENTS.md\n", { flag: "wx" });
  return {
    directory,
    profile,
    domain,
    source: entries.length ? "draft" : "starter",
    next: "Run aya site dev in the project directory.",
  };
}
