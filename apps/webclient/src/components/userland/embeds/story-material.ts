// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { createElement, type ComponentType } from "react";

type Players = {
  youtube: ComponentType<{ videoId: string; title?: string }>;
  pdf: ComponentType<{ src: string }>;
  twitter: ComponentType<{ username: string; tweetId: string }>;
  link: ComponentType<{ url: string }>;
};

export type MaterialSource =
  | { kind: "url"; url: string }
  | { kind: "pdf"; src: string }
  | { kind: "youtube"; videoId: string; title?: string };

export function youtubeVideoId(value: string): string | null {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^(?:www|m)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1);
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : (/^\/(?:embed|shorts|live)\/([^/]+)$/.exec(url.pathname)?.[1] ?? null);
  }
  return id !== null && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
}

// Only AYA supplies players. The CLI and sandboxed templates use the same resolver
// without importing browser-only viewers, third-party scripts or application state.
export function StoryMaterial(props: { source: MaterialSource; players?: Players }) {
  const { source, players } = props;
  const url =
    source.kind === "url"
      ? source.url
      : source.kind === "pdf"
        ? source.src
        : "https://www.youtube.com/embed/" + source.videoId;
  if (!URL.canParse(url) || !["http:", "https:"].includes(new URL(url).protocol)) {
    // Existing AYA documents can reference locally hosted files.
    if (players !== undefined && source.kind === "pdf" && /^\/(?![/\\])/.test(url))
      return createElement(players.pdf, { src: url });
    return null;
  }
  const parsed = new URL(url);
  const videoId = youtubeVideoId(url);
  if (source.kind === "pdf" || (source.kind === "url" && /\.pdf$/i.test(parsed.pathname))) {
    return players === undefined
      ? createElement("a", { href: url, "data-aya-pdf": true }, "PDF ↗")
      : createElement(players.pdf, { src: url });
  }
  if (videoId !== null) {
    if (players !== undefined)
      return createElement(players.youtube, { videoId, title: source.kind === "youtube" ? source.title : undefined });
    return createElement(
      "a",
      { href: "https://www.youtube.com/watch?v=" + videoId, "data-aya-youtube": true },
      createElement("img", { src: "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg", alt: "", loading: "lazy" }),
      "YouTube ↗",
    );
  }
  if (players === undefined) return createElement("a", { href: url }, url);
  const tweet = /^(?:www\.)?(?:twitter\.com|x\.com)$/.test(parsed.hostname)
    ? /^\/([^/]+)\/status\/(\d+)/.exec(parsed.pathname)
    : null;
  if (tweet !== null) return createElement(players.twitter, { username: tweet[1], tweetId: tweet[2] });
  return createElement(players.link, { url });
}
