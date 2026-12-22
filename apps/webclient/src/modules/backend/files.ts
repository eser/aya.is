// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { fetcher } from "./fetcher";
import type { FileTree, SiteData } from "@/lib/website";
import type { Profile, ProfilePage, StoryEx } from "./types";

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

// Never forward the viewer's session to content used by custom scripts, even during preview.
async function anonymous<T>(base: string, path: string): Promise<T | null> {
  const response = await fetch(base + path, {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return null;
  const result = (await response.json()) as { data: T | null };
  return result.data;
}
export function publishedSite(base: string, domain: string, slug: string) {
  return anonymous<FileTree>(base, "/site/website?" + new URLSearchParams({ domain, slug }).toString());
}
export async function siteData(base: string, locale: string, slug: string, parts: string[]): Promise<SiteData | null> {
  const path = "/profiles/" + encodeURIComponent(slug);
  const [profile, list, story, page] = await Promise.all([
    anonymous<Profile>(base, path),
    anonymous<StoryEx[]>(base, path + "/stories"),
    parts.length === 2 ? anonymous<StoryEx>(base, "/stories/" + encodeURIComponent(parts[1])) : undefined,
    parts.length === 1 ? anonymous<ProfilePage>(base, path + "/pages/" + encodeURIComponent(parts[0])) : undefined,
  ]);
  if (profile === null || profile.slug !== slug || story === null || page === null) return null;
  if (page !== undefined && page.visibility !== "public") return null;
  if (
    story !== undefined &&
    (story.visibility !== "public" ||
      (story.author_profile?.slug !== slug && !(story.publications ?? []).some((p) => p.slug === slug)))
  )
    return null;
  return {
    profile,
    locale,
    stories: (list ?? []).filter((item) => item.visibility === "public" && item.slug !== null),
    story,
    page,
  };
}
