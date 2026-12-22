// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { formatMonthYear, parseDateFromSlug } from "./date.ts";

export const ITEMS_PER_PAGE = 12;

type DatedStory = { slug: string | null; published_at: string | null; created_at: string };

function storyDate(story: DatedStory) {
  const date = parseDateFromSlug(story.slug) ?? new Date(story.published_at ?? story.created_at);
  return Number.isNaN(date.getTime()) || date.getFullYear() < 1900 ? new Date() : date;
}

// Sort before slicing so a month spanning two pages gets a heading on each page.
export function groupStoryPage<T extends DatedStory>(stories: readonly T[], locale: string, offset: number) {
  const page = stories
    .map((story) => ({ story, date: storyDate(story) }))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(offset, offset + ITEMS_PER_PAGE);
  const groups = new Map<string, T[]>();
  for (const { story, date } of page) {
    const month = formatMonthYear(date, locale);
    const group = groups.get(month);
    if (group === undefined) groups.set(month, [story]);
    else group.push(story);
  }
  return Array.from(groups, ([monthYear, stories]) => ({ monthYear, stories }));
}
