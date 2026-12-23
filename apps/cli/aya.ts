#!/usr/bin/env node
// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { text } from "node:stream/consumers";

import { askProfile, initSite, instructions, project, saveProject } from "./project.ts";
import metadata from "./package.json" with { type: "json" };
import { encodeFile, planSite, readSite } from "./site-sync.ts";

declare const __AYA_BUNDLED__: boolean;
const usage = `aya --version                  Show the installed version
aya login [--no-open]          Approve full account access in your browser
aya status | logout            Check identity or revoke this terminal session
aya token                      Write the bearer token to a pipe for an MCP client
aya api METHOD /tr/path [JSON] Call any AYA API endpoint. Use - for stdin
aya mcp list                   Discover server tools and argument schemas
aya mcp call NAME [JSON]       Call any MCP tool. Use - for stdin
aya file list|read|edit|remove [JSON]
aya file upload PROFILE REVISION PATH LOCAL_FILE
aya file download PROFILE PATH LOCAL_FILE
aya skill aya-site             Start here to build a personal website. Read the bundled skill offline
aya agent instructions         Alias for aya skill aya-site
aya site init [PROFILE] [DIRECTORY]   Create a local project, defaulting to your personal profile
aya site dev [/stories/slug]   Preview local src, refresh to see edits
aya domain list PROFILE        Show verified names and pending DNS records
aya domain add|verify PROFILE HOST   Request records or verify ownership and routing
aya site sync [PROFILE DIRECTORY] [--dry-run] [--delete]   Update the draft. --delete prunes remote-only _site/ entries
aya site publish               Publish matching project draft to the verified domain in aya.json
aya site preview [PROFILE] [/stories/slug]   Serve a private preview on loopback
aya site help                  Read template fields, profile links, pages, locales and publication guidance
aya site create|edit-file|publish|unpublish [JSON]

aya file list '{"profile":"eser"}'
aya site create '{"profile":"eser","revision":0}'
aya site edit-file '{"profile":"eser","revision":1,"path":"index.html","content":"<h1>{{ profile.title }}</h1>"}'
aya site publish '{"profile":"eser","revision":2,"domain":"eser.dev"}'

Use the latest revision from file list. Publish shares all _site/ files.
AYA_API_URL and AYA_WEB_URL select trusted HTTPS origins (HTTP for loopback).
AYA_LOCALE defaults to en. Credentials are kept in AYA_CONFIG_DIR or ~/.config/aya.`;

function origin(value: string) {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.href !== url.origin + "/")
    throw new Error("Expected an HTTPS origin or loopback URL");
  return url.origin;
}
const dir = process.env.AYA_CONFIG_DIR ?? join(homedir(), ".config", "aya");
const file = join(dir, "session.json");
const locale = process.env.AYA_LOCALE ?? "en";
const api = origin(process.env.AYA_API_URL ?? "https://api.aya.is");
const web = origin(process.env.AYA_WEB_URL ?? "https://aya.is");
const authPath = "/" + encodeURIComponent(locale) + "/auth/cli";
type Session = { token: string; expires_at: number; api: string };
async function session() {
  const meta = await stat(file).catch(() => null);
  if (meta === null) return null;
  if (!meta.isFile() || (process.platform !== "win32" && (meta.mode & 0o077) !== 0))
    throw new Error("Expected a private credential file (0600)");
  const stored = JSON.parse(await readFile(file, "utf8")) as Session;
  if (stored.api !== api) throw new Error("Saved login belongs to another API origin");
  return stored;
}

async function request(path: string, method: string, token?: string, body?: unknown) {
  const url = new URL(path, api);
  if (!path.startsWith("/") || url.origin !== api) throw new Error("Expected a relative AYA API path");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: path === "/mcp" ? "application/json, text/event-stream" : "application/json",
    "User-Agent": "AYA CLI",
  };
  if (token !== undefined) headers.Authorization = "Bearer " + token;
  const response = await fetch(url, {
    headers,
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (response.status === 410 && path === authPath + "/token") throw new Error("aya: Login rejected or expired.");
  if (response.status === 409 && method === "PUT" && path.startsWith("/" + locale + "/files?"))
    throw new Error("Draft unavailable or changed. Review with --dry-run and retry.");
  if (!response.ok) throw new Error("AYA returned HTTP " + response.status + " for " + url.pathname);
  const raw = await response.text();
  if (response.headers.get("content-type")?.includes("text/event-stream") === true) {
    const result = raw
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => JSON.parse(line.slice(5)))
      .find((packet) => packet.id === 1);
    if (result === undefined) throw new Error("Missing MCP response");
    return result;
  }
  if (raw.length === 0) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function openBrowser(url: string) {
  const program = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer.exe" : "xdg-open";
  const child = spawn(program, [url], { stdio: "ignore", detached: true });
  child.on("error", () => console.error("Open the printed address in your browser."));
  child.unref();
}

async function login(open: boolean) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const pair = (await request(authPath + "/start", "POST", undefined, {})).data;
  if (!/^[0-9A-F]{12}$/.test(pair.code)) throw new Error("Invalid pairing code");
  const code = pair.code.match(/.{4}/g).join("-");
  const url = web + authPath + "#code=" + code;
  console.log(
    "Confirm full account access to " +
      api +
      " in your browser and check that it shows this code:\n\n    " +
      code +
      "\n\nIf no browser opened, open this address on any device:\n    " +
      url +
      "\n\nWaiting for confirmation (10 minutes)…",
  );
  if (open) openBrowser(url);
  const end = Date.now() + 600000;
  while (Date.now() < end) {
    await sleep(5000);
    const grant = (await request(authPath + "/token", "POST", undefined, { device: pair.device })).data;
    if (grant === null) continue;
    try {
      await writeFile(file, JSON.stringify({ api, token: grant.token, expires_at: grant.expires_at }), {
        mode: 0o600,
        flag: "wx",
      });
    } catch (error) {
      await request("/" + locale + "/auth/logout", "POST", grant.token, {});
      throw error;
    }
    console.log("Signed in. Run aya status to verify your account.");
    return;
  }
  throw new Error("Approval timed out");
}

async function payload(value?: string) {
  if (value === undefined) return undefined;
  return JSON.parse(value === "-" ? await text(process.stdin) : value);
}

async function rpc(token: string | undefined, method: string, params: unknown) {
  const reply = await request("/mcp", "POST", token, { jsonrpc: "2.0", id: 1, method, params });
  if (reply.error !== undefined) throw new Error(reply.error.message);
  if (reply.result.isError === true) throw new Error(reply.result.content[0]?.text ?? "Tool failed");
  return reply.result;
}

function filesPath(profile: string) {
  return "/" + locale + "/files?slug=" + encodeURIComponent(profile);
}
async function currentSession(token: string) {
  return (await request("/" + locale + "/sessions/_current", "GET", token)).data;
}

async function identity(token: string) {
  const data = await currentSession(token);
  if (data.authenticated !== true) throw new Error("Session ended. Run aya logout then aya login.");
  const selected = data.selected_profile;
  const profile =
    selected?.kind === "individual" &&
    typeof selected.slug === "string" &&
    /^[a-zA-Z0-9_-]+$/.test(selected.slug) &&
    selected.id === data.user.individual_profile_id &&
    typeof selected.id === "string" &&
    selected.id.length > 0
      ? selected.slug
      : null;
  return { name: data.user.name, profile };
}

async function workspace(profile: string, token: string) {
  return (await request(filesPath(profile), "GET", token)).data;
}
async function preview(token: string, profile: string, route: string, local = false, domain: string | null = null) {
  const { publishedFiles, renderWebsite } = await import("../webclient/src/lib/website.ts");
  const { siteData } = await import("../webclient/src/lib/site-data.ts");
  const parts = route.split("/").filter(Boolean);
  if (
    parts.length > 2 ||
    (parts.length === 2 && parts[0] !== "stories") ||
    parts.some((part) => !/^[-a-zA-Z0-9_]+$/.test(part))
  )
    throw new Error("Expected /, /page or /stories/slug");
  const snapshot = await workspace(profile, token);
  const data = await siteData(api + "/" + locale, locale, profile, parts);
  if (data === null) throw new Error("Public content unavailable");
  // The bundled CLI resolves the renderer’s virtual modules at build time.
  const controls =
    typeof __AYA_BUNDLED__ === "undefined"
      ? (await import("../webclient/site-controls.ts")).buildSiteControls
      : undefined;
  // Only domain controls isolation. Preview branding must never change the sandbox.
  const published = Object.keys(snapshot.domains ?? {}).filter((host) => snapshot.domains[host] === true);
  const previewDomain = domain ?? (published.length === 1 ? published[0] : undefined);
  const render = async () =>
    renderWebsite(
      publishedFiles(local ? await readSite("src", file) : snapshot.files),
      { ...data, previewDomain },
      controls,
    );
  const initial = await render();
  const path = "/" + randomUUID();
  const { serveStoryPdf } = await import("../webclient/src/server/story-pdf.ts");
  const server = createServer(async (req, res) => {
    if (req.method !== "GET" || req.url?.split("?")[0] !== path || req.headers.host !== "127.0.0.1:" + port) {
      res.writeHead(404).end();
      return;
    }
    const pdf = new URLSearchParams(req.url.split("?")[1]).get("aya-pdf");
    const source = data.story ?? data.page;
    if (pdf !== null && source !== undefined) {
      try {
        const response = await serveStoryPdf(source.content ?? "", pdf);
        const bytes = await response.arrayBuffer();
        res.writeHead(response.status, Object.fromEntries(response.headers)).end(Buffer.from(bytes));
      } catch {
        res.writeHead(502).end();
      }
      return;
    }
    const result = local ? await render().catch(() => null) : initial;
    if (result === null) {
      res.writeHead(500).end("Unable to render src. Check files and refresh.");
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": result.sandbox + "frame-ancestors 'none'; " + result.policy,
    });
    res.end(result.html);
  });
  let port = 0;
  server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    if (typeof address !== "object" || address === null) return;
    port = address.port;
    console.log("Local preview (Ctrl+C to stop): http://127.0.0.1:" + port + path);
  });
}

async function transfer(token: string, action: string, params: string[]) {
  const [profile, revOrPath, remoteOrLocal, source] = params;
  if (!profile || !revOrPath || !remoteOrLocal) throw new Error(usage);
  if (action === "download") {
    const reply = await rpc(token, "tools/call", { name: "file_read", arguments: { profile, path: revOrPath } });
    const entry = reply.structuredContent.file;
    await writeFile(remoteOrLocal, Buffer.from(entry.content, entry.binary ? "base64" : "utf8"), {
      flag: "wx",
      mode: 0o600,
    });
    return;
  }
  if (!source || !/^\d+$/.test(revOrPath)) throw new Error(usage);
  const bytes = await readFile(source);
  const args = { profile, revision: Number(revOrPath), path: remoteOrLocal, ...encodeFile(remoteOrLocal, bytes) };
  return (await rpc(token, "tools/call", { name: "file_edit", arguments: args })).structuredContent;
}

async function main() {
  const [command, action, arg, input] = process.argv.slice(2);
  if (command === "--version" || command === "-v") return metadata.version;
  if (command === undefined || ["--help", "help", "-h"].includes(command)) return usage;
  if (command === "agent" && action === "instructions") return instructions();
  if (command === "skill") {
    if (action === undefined || action === "list") return "aya-site  Build a personal website with aya skill aya-site";
    if (action === "aya-site" && arg === undefined) return instructions();
    throw new Error("Available skill: aya skill aya-site");
  }
  const saved = await session();
  if (command === "login") {
    if (saved !== null) throw new Error("Already signed in. Use aya logout first.");
    if ((action !== undefined && action !== "--no-open") || arg !== undefined) throw new Error(usage);
    process.once("SIGINT", () => {
      console.error("\naya: Cancelled.");
      process.exit(130);
    });
    return login(action !== "--no-open");
  }
  if (command === "domain") {
    if (!saved) throw new Error("Run aya login first.");
    if (
      !arg ||
      !["add", "list", "verify"].includes(action) ||
      (action === "list" ? input !== undefined : !input) ||
      process.argv.length > 6
    )
      throw new Error(usage);
    const result = await rpc(saved.token, "tools/call", {
      name: "domain_" + action,
      arguments: { profile: arg, domain: input },
    });
    return result.structuredContent;
  }
  if (command === "site" && action === "init") {
    if (!saved) throw new Error("Run aya login first.");
    const profile = arg ?? (await identity(saved.token)).profile ?? (await askProfile());
    if (!/^[a-zA-Z0-9_-]+$/.test(profile) || process.argv.length > 6) throw new Error(usage);
    const space = await workspace(profile, saved.token);
    return initSite(profile, input ?? profile + "-site", space);
  }
  if (command === "site" && action === "dev") {
    if (!saved) throw new Error("Run aya login first.");
    const config = await project();
    return preview(saved.token, config.profile, arg ?? "/", true, config.domain);
  }
  if (command === "site" && action === "publish" && arg === undefined) {
    if (!saved) throw new Error("Run aya login first.");
    const config = await project();
    const current = await workspace(config.profile, saved.token);
    if (!config.domain || !Object.hasOwn(current.domains, config.domain))
      throw new Error("Set a verified domain in aya.json first.");
    const diff = planSite(current.files, await readSite("src", file), true);
    if (config.revision !== current.revision || diff.updated.length || diff.removed.length)
      throw new Error("Draft differs from this project. Review aya site sync --dry-run --delete before publishing.");
    const published = await rpc(saved.token, "tools/call", { name: "site_publish", arguments: config });
    await saveProject({ ...config, revision: published.structuredContent.revision });
    return published.structuredContent;
  }
  if (command === "site" && action === "sync") {
    if (saved === null) throw new Error("Run aya login first.");
    const config = arg === undefined || arg.startsWith("--") ? await project() : null;
    const flags = process.argv.slice(config === null ? 6 : 4);
    const profile = config?.profile ?? arg;
    const directory = config === null ? input : "src";
    if (
      !profile ||
      !directory ||
      directory.startsWith("--") ||
      flags.some((flag) => !["--dry-run", "--delete"].includes(flag))
    )
      throw new Error(usage);
    const site = await readSite(directory, file);
    const current = await workspace(profile, saved.token);
    const { files, updated, removed } = planSite(current.files, site, flags.includes("--delete"));
    const dryRun = flags.includes("--dry-run");
    let revision = current.revision;
    if (!dryRun && updated.length + removed.length > 0) {
      if (config !== null && config.revision !== revision)
        throw new Error("Draft changed. Reconcile with a fresh aya site init before syncing.");
      revision = (await request(filesPath(profile), "PUT", saved.token, { files, revision, action: "save" })).data;
    }
    if (config !== null && !dryRun && revision !== config.revision) await saveProject({ ...config, revision });
    return { profile, dryRun, revision, updated, removed };
  }
  if (command === "site" && action === "preview") {
    if (saved === null) throw new Error("Run aya login first.");
    if (arg === undefined || arg.startsWith("/")) {
      const config = await project();
      return preview(saved.token, config.profile, arg ?? "/", false, config.domain);
    }
    return preview(saved.token, arg, input ?? "/");
  }
  if (command === "file" && (action === "upload" || action === "download")) {
    if (saved === null) throw new Error("Run aya login first.");
    return transfer(saved.token, action, process.argv.slice(4));
  }
  if (command === "mcp" && action === "list") {
    const tools = [];
    let cursor: string | undefined;
    do {
      const page = await rpc(saved?.token, "tools/list", { cursor });
      tools.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor !== undefined && cursor !== "");
    return tools;
  }
  if (command === "site" || command === "file" || (command === "mcp" && action === "call")) {
    const name = command === "mcp" ? arg : command + "_" + action?.replaceAll("-", "_");
    if (name === undefined || action === undefined) throw new Error(usage);
    const args = (await payload(command === "mcp" ? input : arg)) ?? {};
    const result = await rpc(saved?.token, "tools/call", { name, arguments: args });
    return result.structuredContent?.manual ?? result.structuredContent ?? result.content;
  }
  if (saved === null) throw new Error("Run aya login first.");

  if (command === "logout") {
    await request("/" + locale + "/auth/logout", "POST", saved.token, {});
    if ((await currentSession(saved.token)).authenticated === true) throw new Error("Session still active");
    await unlink(file);
    return "Signed out.";
  }
  if (command === "status") {
    return { api, ...(await identity(saved.token)), expires: new Date(saved.expires_at * 1000).toISOString() };
  }
  if (command === "token") {
    if (process.stdout.isTTY === true) throw new Error("Pipe the token directly to a trusted client.");
    return saved.token;
  }
  if (command === "api" && arg !== undefined)
    return request(arg, action.toUpperCase(), saved.token, await payload(input));
  throw new Error(usage);
}

try {
  const output = await main();
  if (output !== undefined) console.log(typeof output === "string" ? output : JSON.stringify(output, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : "CLI request failed");
  process.exitCode = 1;
}
