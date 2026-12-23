// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { chmod, copyFile, mkdir, readFile } from "node:fs/promises";
import { isBuiltin } from "node:module";
import { resolve } from "node:path";
import { build } from "vite";
import { siteControlsPlugin } from "./site-controls.ts";

// Bundle the same public components as the web server, without its app config or .env.
const root = resolve(import.meta.dirname, "../cli");
const skill = resolve(root, "skills/aya-site.md");
await build({
  root,
  configFile: false,
  envFile: false,
  publicDir: false,
  plugins: [siteControlsPlugin()],
  define: {
    __AYA_SITE_SKILL__: JSON.stringify(await readFile(skill, "utf8")),
    __AYA_BUNDLED__: "true",
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
  ssr: { noExternal: true },
  build: {
    target: "node24",
    ssr: resolve(root, "aya.ts"),
    minify: true,
    rollupOptions: {
      external: isBuiltin,
      output: {
        format: "es",
        inlineDynamicImports: true,
        entryFileNames: "aya.mjs",
      },
    },
  },
});
await chmod(resolve(root, "dist/aya.mjs"), 0o755);
await copyFile(resolve(root, "../../LICENSE"), resolve(root, "dist/LICENSE"));
const skillDir = resolve(root, "dist/skills/aya-site");
await mkdir(skillDir, { recursive: true });
await copyFile(skill, resolve(skillDir, "SKILL.md"));
