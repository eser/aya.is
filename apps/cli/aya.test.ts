// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdir, symlink, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import test from "node:test";
import { promisify } from "node:util";

const cli = process.env.AYA_TEST_BINARY ?? process.execPath;
const prefix =
  process.env.AYA_TEST_BINARY === undefined
    ? [fileURLToPath(new URL(process.env.AYA_TEST_BUNDLE === "1" ? "./dist/aya.mjs" : "./aya.ts", import.meta.url))]
    : [];

test("CLI routes named and generic commands through the same tools and keeps tokens on the API origin", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "aya-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const calls: string[] = [];
  const server = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, "Bearer test-only");
    const packet = JSON.parse(await text(req));
    const name = packet.params.name;
    calls.push(name);
    const output = name === "file_read" ? { file: { binary: true, content: "AP8=" } } : packet.params.arguments;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end(
      "event: message\ndata: " +
        JSON.stringify({ id: 1, jsonrpc: "2.0", result: { structuredContent: output } }) +
        "\n\n",
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const address = server.address();
  assert(address !== null && typeof address === "object");
  const api = "http://127.0.0.1:" + address.port;
  await writeFile(join(directory, "session.json"), JSON.stringify({ api, token: "test-only" }), { mode: 0o600 });
  const run = async (...args: string[]) =>
    await promisify(execFile)(cli, [...prefix, ...args], {
      env: { ...process.env, AYA_CONFIG_DIR: directory, AYA_API_URL: api, AYA_WEB_URL: api },
    });
  const input = JSON.stringify({ profile: "test", revision: 2 });
  const named = await run("site", "create", input);
  const generic = await run("mcp", "call", "site_create", input);
  assert.deepEqual(JSON.parse(named.stdout), JSON.parse(input));
  assert.equal(named.stdout, generic.stdout);
  const target = join(directory, "binary");
  await run("file", "download", "test", "notes/binary", target);
  assert.deepEqual(await readFile(target), Buffer.from([0, 255]));
  const upload = await run("file", "upload", "test", "2", "notes/binary", target);
  assert.equal(JSON.parse(upload.stdout).content, "AP8=");
  await assert.rejects(run("api", "GET", "//other.example/path"), /relative AYA API path/);
  await run("domain", "list", "test");
  for (const action of ["add", "verify"]) {
    const result = await run("domain", action, "test", "example.org");
    assert.deepEqual(JSON.parse(result.stdout), { profile: "test", domain: "example.org" });
  }
  assert.deepEqual(calls, [
    "site_create",
    "site_create",
    "file_read",
    "file_edit",
    "domain_list",
    "domain_add",
    "domain_verify",
  ]);
});

test("sync updates only the draft and mirrors only _site/ on request", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "aya-sync-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, "dist");
  await mkdir(join(dir, "assets", "empty"), { recursive: true });
  await writeFile(join(dir, "assets", "image.png"), Buffer.from([0, 255]));
  await writeFile(join(dir, "index.html"), "Merhaba");
  const secret = { content: "private", binary: false };
  const draft = {
    revision: 4,
    domains: { "example.org": false },
    files: { "private.txt": secret, "_site/old": secret, "_site2/notes": secret } as Record<string, typeof secret>,
  };
  let conflict = false;
  let writes = 0;
  const server = createServer(async (req, res) => {
    assert.equal(req.url, "/en/files?slug=eser");
    assert.equal(req.headers.authorization, "Bearer test-only");
    if (req.method === "GET") return res.end(JSON.stringify({ data: draft }));
    assert.equal(req.method, "PUT");
    writes++;
    const change = JSON.parse(await text(req));
    assert.equal(change.action, "save");
    assert.equal(change.revision, draft.revision);
    if (conflict) return res.writeHead(409).end();
    draft.files = change.files;
    res.end(JSON.stringify({ data: ++draft.revision }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const address = server.address();
  assert(address !== null && typeof address === "object");
  const api = "http://127.0.0.1:" + address.port;
  await writeFile(join(root, "session.json"), JSON.stringify({ api, token: "test-only" }), { mode: 0o600 });
  const run = (...args: string[]) =>
    promisify(execFile)(cli, [...prefix, "site", "sync", "eser", dir, ...args], {
      env: { ...process.env, AYA_LOCALE: "en", AYA_CONFIG_DIR: root, AYA_API_URL: api },
    });
  const projectDir = join(root, "project");
  const invoke = (cwd: string, ...args: string[]) =>
    promisify(execFile)(cli, [...prefix, ...args], {
      cwd,
      env: { ...process.env, AYA_LOCALE: "en", AYA_CONFIG_DIR: root, AYA_API_URL: api },
    });
  const init = () => invoke(root, "site", "init", "eser", projectDir);
  await init();
  await assert.rejects(init(), /EEXIST/);
  assert.equal(await readFile(join(projectDir, "src/old"), "utf8"), "private");
  await assert.rejects(readFile(join(projectDir, "src/private.txt")), /ENOENT/);
  assert.deepEqual(JSON.parse(await readFile(join(projectDir, "aya.json"), "utf8")), {
    profile: "eser",
    domain: "example.org",
    revision: 4,
  });
  const skill = await readFile(join(projectDir, ".agents/skills/aya-site/SKILL.md"), "utf8");
  assert.match(skill, /name: aya-site/);
  for (const field of ["profile.name", "profile.link.github", "profile.pages", "profile.locales", "site.domain"]) {
    assert(skill.includes("{{ " + field + " }}"));
  }
  assert.equal((await invoke(root, "agent", "instructions")).stdout.trim(), skill.trim());
  await invoke(projectDir, "site", "sync", "--dry-run");
  draft.files["_site/../outside"] = secret;
  await assert.rejects(invoke(root, "site", "init", "eser", "unsafe"), /Unsafe draft path/);
  delete draft.files["_site/../outside"];
  delete draft.files["_site/old"];
  await invoke(root, "site", "init", "eser", "starter");
  assert.match(await readFile(join(root, "starter/src/index.html"), "utf8"), /story-list/);
  draft.files["_site/old"] = secret;
  assert.deepEqual(JSON.parse((await run("--delete", "--dry-run")).stdout).removed, ["_site/old"]);
  assert.equal(writes, 0);
  await run();
  assert.deepEqual(draft.files["_site/assets/image.png"], { binary: true, content: "AP8=" });
  assert.equal(draft.files["_site/assets/empty/"].content, "");
  assert.equal(draft.files["_site/index.html"].content, "Merhaba");
  assert.deepEqual(draft.files["_site/old"], secret);
  await run();
  assert.equal(writes, 1);
  await run("--delete");
  assert.equal(draft.files["_site/old"], undefined);
  assert.deepEqual(draft.files["private.txt"], secret);
  assert.deepEqual(draft.files["_site2/notes"], secret);
  conflict = true;
  await writeFile(join(dir, "index.html"), "new");
  await assert.rejects(run(), /changed/);
  assert.equal(writes, 3);
  await symlink(root, join(dir, "link"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(run(), /Unsupported link/);
  await rm(join(dir, "link"));
  await writeFile(join(dir, ".env"), "private");
  await assert.rejects(run(), /sensitive files/);
  assert.equal(writes, 3);
});

test("login prints only the comparison code and handles rejection", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "aya-login-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = createServer(async (req, res) => {
    if (req.url === "/en/auth/cli/start")
      return res.end(JSON.stringify({ data: { code: "1234ABCD5678", device: "secret-device" } }));
    assert.equal(req.url, "/en/auth/cli/token");
    assert.equal(JSON.parse(await text(req)).device, "secret-device");
    res.writeHead(410).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const address = server.address();
  assert(address !== null && typeof address === "object");
  const api = "http://127.0.0.1:" + address.port;
  await assert.rejects(
    promisify(execFile)(cli, [...prefix, "login", "--no-open"], {
      env: { ...process.env, AYA_CONFIG_DIR: root, AYA_API_URL: api, AYA_WEB_URL: api, AYA_LOCALE: "en" },
    }),
    (error: Error & { stdout: string }) => {
      assert.match(error.message, /rejected or expired/);
      assert.ok(error.stdout.includes(api + "/en/auth/cli#code=1234-ABCD-5678"));
      assert.doesNotMatch(error.stdout, /secret-device/);
      return true;
    },
  );
  await assert.rejects(readFile(join(root, "session.json")), /ENOENT/);
});

test("site preview renders AYA controls and Markdown outside the checkout", { timeout: 30000 }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), "aya-preview-"));
  let preview: ReturnType<typeof execFile> | undefined;
  t.after(async () => {
    // Windows locks the working directory until the preview process exits.
    if (
      preview !== undefined &&
      preview.pid !== undefined &&
      preview.exitCode === null &&
      preview.signalCode === null
    ) {
      const closed = once(preview, "close");
      preview.kill();
      await closed;
    }
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const server = createServer((req, res) => {
    const files = {
      "_site/page.html": {
        binary: false,
        content: "{{ site.domain }} {{ profile.name }} {{ profile.locales }} {{ theme-menu }}{{ page-reader }}",
      },
    };
    const data =
      req.url === "/en/files?slug=eser"
        ? { files, domains: { "example.org": true } }
        : req.url === "/en/profiles/eser"
          ? { slug: "eser", title: "Eser | SW³", translation_locales: ["tr", "en"] }
          : req.url === "/en/profiles/eser/pages/cv"
            ? {
                visibility: "public",
                title: "CV",
                content: "## Role *(2026)*\n\n\x60\x60\x60ts\nconst x = 1\n\x60\x60\x60",
              }
            : [];
    res.end(JSON.stringify({ data }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const address = server.address();
  assert(address !== null && typeof address === "object");
  const api = "http://127.0.0.1:" + address.port;
  await writeFile(join(root, "session.json"), JSON.stringify({ api, token: "test-only" }), { mode: 0o600 });
  const child = execFile(cli, [...prefix, "site", "preview", "eser", "/cv"], {
    cwd: root,
    env: { ...process.env, AYA_LOCALE: "en", AYA_API_URL: api, AYA_CONFIG_DIR: root },
  });
  preview = child;
  const url = await new Promise<string>((resolve, reject) => {
    let error = "";
    child.stderr?.on("data", (chunk) => {
      error += chunk.toString().slice(-800);
    });
    child.once("error", reject);
    child.once("exit", () => reject(new Error(error.slice(-1000))));
    child.stdout?.on("data", (chunk) => {
      const link = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+\/[a-f0-9-]+/);
      if (link !== null) resolve(link[0]);
    });
  });
  const html = await (await fetch(url)).text();
  assert(html.includes("example.org Eser tr en"));
  assert(html.includes("<em>(2026)</em>"));
  assert(html.includes("data-aya-menu"));
  assert(html.includes("github-light github-dark"));
});

test("a personal site starts from the bundled skill and only the signed-in individual profile", async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "aya-personal-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  let selected: { id: string; kind: string; slug: string } | null = {
    id: "personal",
    kind: "individual",
    slug: "alice",
  };
  const requests: string[] = [];
  const server = createServer((req, res) => {
    assert.equal(req.method, "GET");
    assert.equal(req.headers.authorization, "Bearer test-only");
    requests.push(req.url!);
    if (req.url === "/en/sessions/_current")
      return res.end(
        JSON.stringify({
          data: {
            authenticated: true,
            user: { name: "Alice", individual_profile_id: "personal" },
            selected_profile: selected,
          },
        }),
      );
    assert.equal(req.url, "/en/files?slug=alice");
    res.end(JSON.stringify({ data: { revision: 3, files: {}, domains: {} } }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const address = server.address();
  assert(address !== null && typeof address === "object");
  const api = "http://127.0.0.1:" + address.port;
  const run = (...args: string[]) =>
    promisify(execFile)(cli, [...prefix, ...args], {
      cwd,
      env: { ...process.env, AYA_API_URL: api, AYA_CONFIG_DIR: cwd, AYA_LOCALE: "en" },
    });
  const skill = (await run("skill", "aya-site")).stdout.trim();
  assert.equal((await run("agent", "instructions")).stdout.trim(), skill);
  await assert.rejects(run("skill", "other"), /Available skill/);
  await assert.rejects(run("site", "init"), /aya login/);
  assert.deepEqual(requests, []);
  await writeFile(join(cwd, "session.json"), JSON.stringify({ api, token: "test-only", expires_at: 2000000000 }), {
    mode: 0o600,
  });
  assert.equal(JSON.parse((await run("status")).stdout).profile, "alice");
  await run("site", "init");
  const dir = join(cwd, "alice-site");
  assert.equal(JSON.parse(await readFile(join(dir, "aya.json"), "utf8")).profile, "alice");
  assert.equal((await readFile(join(dir, ".agents/skills/aya-site/SKILL.md"), "utf8")).trim(), skill);
  for (selected of [
    null,
    { id: "personal", kind: "organization", slug: "org" },
    { id: "other", kind: "individual", slug: "bob" },
  ]) {
    await assert.rejects(run("site", "init"), /Specify a profile/);
  }
  assert.deepEqual(
    requests.filter((path) => path.includes("/files")),
    ["/en/files?slug=alice"],
  );
});
