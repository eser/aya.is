// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { isUtf8 } from "node:buffer";

const maxBytes = 8 << 20;
const maxEntries = 256;
export type Tree = Record<string, { content: string; binary: boolean }>;

export function encodeFile(name: string, bytes: Buffer) {
  const binary = !/\.(html|css|js|md|json|txt)$/i.test(name) || !isUtf8(bytes);
  return { binary, content: bytes.toString(binary ? "base64" : "utf8") };
}

export async function readSite(directory: string, credentials: string) {
  const site: Tree = {};
  const session = await lstat(credentials);
  let size = 0;
  async function visit(local: string, path: string) {
    const meta = await lstat(local);
    if (meta.isSymbolicLink() || (!meta.isDirectory() && !meta.isFile()))
      throw new Error("Unsupported link or special file " + JSON.stringify(path));
    const key = meta.isDirectory() ? path + "/" : path;
    if (Buffer.byteLength(key) > 240 || /[\\\r\n]/.test(key))
      throw new Error("Invalid site path " + JSON.stringify(key));
    if (meta.isDirectory()) {
      const children = await readdir(local, { encoding: "buffer" });
      if (children.length === 0) site[key] = { content: "", binary: false };
      for (const child of children) {
        if (!isUtf8(child)) throw new Error("Expected UTF-8 filenames");
        const name = child.toString();
        if (/^(\.git|\.env(?:\..*)?|\.ssh|\.npmrc|\.aws|id_rsa|id_ed25519|.*\.(pem|key|p12))$/i.test(name))
          throw new Error("Remove sensitive files from the export before syncing " + JSON.stringify(key + name));
        await visit(join(local, name), key + name);
      }
    } else {
      if (meta.dev === session.dev && meta.ino === session.ino) throw new Error("Refusing to upload CLI credentials");
      size += meta.size;
      if (size > maxBytes) throw new Error("Site exceeds 8 MiB");
      site[key] = encodeFile(key, await readFile(local));
    }
    if (Object.keys(site).length > maxEntries) throw new Error("Too many site entries (256 maximum)");
  }
  if (!(await lstat(directory)).isDirectory()) throw new Error("Expected a local directory, not a link or file");
  await visit(directory, "_site");
  if (Object.hasOwn(site, "_site/")) throw new Error("Refusing to sync an empty site");
  return site;
}

export function planSite(current: Tree, site: Tree, mirror: boolean) {
  const files = { ...current };
  const removed = mirror
    ? Object.keys(current).filter((path) => path.startsWith("_site/") && !Object.hasOwn(site, path))
    : [];
  for (const path of removed) delete files[path];
  const updated = Object.keys(site).filter(
    (path) => site[path].content !== current[path]?.content || site[path].binary !== current[path]?.binary,
  );
  Object.assign(files, site);
  const paths = Object.keys(files);
  for (const path of paths) {
    const parts = path.split("/");
    parts.pop();
    while (parts.length > 0) {
      if (Object.hasOwn(files, parts.join("/")))
        throw new Error("File and folder conflict at " + JSON.stringify(parts.join("/")));
      parts.pop();
    }
  }
  const encoded = JSON.stringify(files).replace(/[<>&\u2028\u2029]/g, "xxxxxx");
  if (paths.length > maxEntries || Buffer.byteLength(encoded) > maxBytes)
    throw new Error("Profile storage exceeds 256 entries or 8 MiB encoded");
  return { files, updated, removed };
}
