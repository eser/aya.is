// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import "./menus";
import { createRoot } from "react-dom/client";
import { YouTubeEmbed } from "../components/userland/embeds/youtube-embed";
import { youtubeVideoId } from "../components/userland/embeds/story-material";
import "./media.css";

for (const link of document.querySelectorAll<HTMLAnchorElement>(".aya-material a[data-aya-youtube]")) {
  const videoId = youtubeVideoId(link.href);
  if (videoId === null) continue;
  const mount = document.createElement("div");
  mount.className = "aya-video";
  link.before(mount);
  createRoot(mount).render(<YouTubeEmbed videoId={videoId} title={document.title} />);
  link.querySelector("img")?.remove();
  link.removeAttribute("data-aya-youtube");
}
