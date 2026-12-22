// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { afterEach, expect, it, vi } from "vitest";
import { siteData, publishedSite } from "./site-data";
import { needsStoryList } from "./website";

afterEach(() => vi.unstubAllGlobals());

it("loads a public story independently of the full archive", async () => {
  const request = vi.fn((url: string) => {
    if (url.endsWith("/profiles/test/stories")) throw new Error("Archive unavailable");
    const data = url.endsWith("/stories/item")
      ? { visibility: "public", author_profile: { slug: "test" }, title: "Item" }
      : { slug: "test" };
    return Promise.resolve(Response.json({ data }));
  });
  vi.stubGlobal("fetch", request);
  const page = await siteData("https://api.example/en", "en", "test", ["stories", "item"], false);
  expect(page?.story?.title).toBe("Item");
  expect(request).toHaveBeenCalledTimes(2);
});
it.each(["{{ story-list }}", "<aya-story-list></aya-story-list>", "{% for story in stories %}x{% endfor %}"])(
  "keeps archives embedded in partials via %s",
  (content) => {
    const files = { "index.html": { binary: false, content: "{{ story-list }}" } };
    expect(needsStoryList(files, ["stories", "item"])).toBe(false);
    expect(needsStoryList({ ...files, "partials/header.html": { binary: false, content } }, ["stories", "item"])).toBe(
      true,
    );
    expect(needsStoryList({}, [])).toBe(true);
  },
);

it.each([502, 503, 504, "timeout"])("retries transient public reads after %s", async (failure) => {
  const request = vi.fn();
  if (typeof failure === "string") request.mockRejectedValueOnce(new DOMException("Timeout", "TimeoutError"));
  else request.mockResolvedValueOnce(new Response(null, { status: failure }));
  request.mockResolvedValueOnce(Response.json({ data: {} }));
  vi.stubGlobal("fetch", request);
  expect(await publishedSite("https://api.example/en", "profile.example", "test")).toEqual({});
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith(
    expect.any(String),
    expect.objectContaining({ credentials: "omit", redirect: "error" }),
  );
});
it.each([403, 404, 429])("respects %s without retrying", async (status) => {
  const request = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal("fetch", request);
  expect(await publishedSite("https://api.example/en", "profile.example", "test")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});
