// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import rehypeShiki from "@shikijs/rehype";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";

import type { Options } from "react-markdown";

export function markdownPlugins(): NonNullable<Options["rehypePlugins"]> {
  return [
    [
      rehypeShiki,
      {
        // The default eagerly compiles every grammar on the first Markdown request.
        langs: [],
        lazy: true,
        fallbackLanguage: "text",
        themes: {
          light: "github-light",
          dark: "github-dark",
        },
        defaultColor: false,
      },
    ],
    rehypeSlug,
    [rehypeAutolinkHeadings, { behavior: "wrap" }],
  ];
}
