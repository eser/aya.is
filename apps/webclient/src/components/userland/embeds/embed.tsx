// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { ExternalLink } from "@/components/external-link";
import { StoryMaterial } from "./story-material";
import { PDF as PdfPlayer, type PDFEmbedProps } from "./pdf-embed";
import { YouTubeEmbed as YoutubePlayer, type YouTubeEmbedProps } from "./youtube-embed";
import { TwitterEmbed } from "./twitter-embed";

export type EmbedProps = { url: string };

function LinkCard(props: EmbedProps) {
  return (
    <div className="my-4 p-4 border rounded-lg bg-muted">
      <ExternalLink href={props.url} className="text-primary hover:underline">
        {props.url}
      </ExternalLink>
    </div>
  );
}

const players = { youtube: YoutubePlayer, pdf: PdfPlayer, twitter: TwitterEmbed, link: LinkCard };

export function Embed(props: EmbedProps) {
  return <StoryMaterial source={{ kind: "url", url: props.url }} players={players} />;
}

export function PDF(props: PDFEmbedProps) {
  return <StoryMaterial source={{ kind: "pdf", src: props.src }} players={players} />;
}

export function YouTubeEmbed(props: YouTubeEmbedProps) {
  return <StoryMaterial source={{ kind: "youtube", videoId: props.videoId, title: props.title }} players={players} />;
}
