// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownAsync } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Root, RootContent } from "mdast";
import { visit } from "unist-util-visit";
import { embedUrl } from "./remark-embed.ts";
import { markdownPlugins } from "./markdown-plugins.ts";

import { createElement } from "react";
import { isSpeakerDeckPdf } from "./speaker-deck.ts";
import { youtubeVideoId, StoryMaterial, type MaterialSource } from "../components/userland/embeds/story-material.ts";

// Only translate literal, known blocks. Never evaluate MDX expressions or pass through author HTML.
function remarkSiteEmbeds(materials: MaterialSource[]) {
  return (tree: Root) => {
    visit(tree, (node, index, parent) => {
      if (parent === undefined || index === undefined) return;
      let source: MaterialSource;
      if (node.type === "code" && node.lang === "plain") {
        parent.children[index] = {
          type: "paragraph",
          data: { hProperties: { "data-aya-plain": true } },
          children: [{ type: "text", value: node.value }],
        };
        return;
      }
      if (node.type === "paragraph") {
        const url = embedUrl(node);
        if (url === null) return;
        source = { kind: "url", url };
      } else if (node.type === "html") {
        const match = /^<(PDF src|Embed url|YouTubeEmbed videoId)=["']([^"']+)["']\s*\/>$/.exec(node.value.trim());
        if (match === null) return;
        if (match[1] === "PDF src") source = { kind: "pdf", src: match[2] };
        else if (match[1] === "YouTubeEmbed videoId") source = { kind: "youtube", videoId: match[2] };
        else source = { kind: "url", url: match[2] };
      } else return;
      const replacement: RootContent = {
        type: "paragraph",
        children: [],
        data: {
          hName: "div",
          hProperties: { "data-material": materials.push(source) - 1 },
        },
      };
      parent.children[index] = replacement;
    });
  };
}

export async function renderStoryMarkdown(source: string) {
  return (await storyDocument(source)).html;
}
export async function storyDocument(source: string) {
  const materials: MaterialSource[] = [];
  const content = await MarkdownAsync({
    children: source,
    skipHtml: true,
    remarkPlugins: [[remarkSiteEmbeds, materials], remarkGfm],
    rehypePlugins: markdownPlugins(),
    components: {
      div(props) {
        const index = props.node?.properties["data-material"];
        if (typeof index !== "number" || materials[index] === undefined)
          return createElement("div", null, props.children);
        return createElement(
          "div",
          { className: "aya-material" },
          createElement(StoryMaterial, { source: materials[index] }),
        );
      },
      h1: "h2",
      h2: "h3",
      h3: "h4",
      h4: "h5",
      h5: "h6",
    },
  });
  let media: "pdf" | "media" | undefined;
  for (const item of materials) {
    if (item.kind !== "youtube" && isSpeakerDeckPdf(item.kind === "url" ? item.url : item.src)) {
      media = "pdf";
      break;
    }
    if (
      item.kind !== "pdf" &&
      youtubeVideoId(item.kind === "url" ? item.url : "https://youtu.be/" + item.videoId) !== null
    )
      media = "media";
  }
  return { html: renderToStaticMarkup(content), media };
}
