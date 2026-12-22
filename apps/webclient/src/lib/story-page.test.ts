// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { expect, it } from "vitest";
import { groupStoryPage } from "./story-page";

const dates = { published_at: null, created_at: "2025-10-12T12:00:00Z" };

it("sorts by slug date first and uses the locale of the reader for month headings", () => {
  const first = { ...dates, slug: "20260615-new" };
  const second = { ...dates, slug: "other", published_at: "2026-04-12T12:00:00Z" };
  const third = { ...dates, slug: "undated" };
  const stories = [third, first, second];
  expect(groupStoryPage(stories, "en", 0)).toEqual([
    { monthYear: "June 2026", stories: [first] },
    { monthYear: "April 2026", stories: [second] },
    { monthYear: "October 2025", stories: [third] },
  ]);
  expect(groupStoryPage(stories, "tr", 0)[0].monthYear).toBe("Haziran 2026");
  expect(stories[0]).toBe(third);
});

it("repeats a month heading when a month spans multiple pages", () => {
  const stories = Array.from({ length: 13 }, (_, i) => ({ ...dates, slug: "post-" + i }));
  expect(groupStoryPage(stories, "en", 0)[0].stories).toHaveLength(12);
  expect(groupStoryPage(stories, "en", 12)).toEqual([{ monthYear: "October 2025", stories: [stories[12]] }]);
});
