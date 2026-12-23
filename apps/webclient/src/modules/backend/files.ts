// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { fetcher } from "./fetcher";
import type { FileTree } from "@/lib/website";
export { publishedSite, siteData } from "@/lib/site-data";

export type Snapshot = { files: FileTree; revision: number; domains: Record<string, boolean> };
export const loadFiles = (locale: string, slug: string) =>
  fetcher<Snapshot>(locale, "/files?slug=" + encodeURIComponent(slug));
export const saveFiles = (
  locale: string,
  slug: string,
  domain: string,
  revision: number,
  files: FileTree,
  action: string,
) =>
  fetcher<number>(locale, "/files?slug=" + encodeURIComponent(slug), {
    method: "PUT",
    body: JSON.stringify({ domain, revision, files, action }),
  });

export type DomainResult = {
  status: "listed" | "pending" | "verified" | "txt_pending" | "routing_pending";
  domains: Record<string, boolean>;
  pending: { domain: string; txt_name: string; txt_value: string }[];
  target: { cname: string; ipv4: string; ipv6: string };
};
export const profileDomains = (locale: string, slug: string, action: "list" | "add" | "verify" = "list", domain = "") =>
  fetcher<DomainResult>(
    locale,
    "/files/domains?slug=" + encodeURIComponent(slug),
    action === "list" ? {} : { method: "POST", body: JSON.stringify({ action, domain }) },
  );
