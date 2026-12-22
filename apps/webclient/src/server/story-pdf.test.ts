// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { afterEach, expect, it, vi } from "vitest";
import { serveStoryPdf } from "./story-pdf";
const url = "https://files.speakerdeck.com/presentations/ba782cd27ff947bfab6d9b825ef20f57/slides.pdf";
afterEach(() => vi.unstubAllGlobals());
it("only fetches public Speaker Deck slides listed in the story", async () => {
  const request = vi.fn().mockResolvedValue(new Response("slides", { headers: { "Content-Type": "application/pdf" } }));
  vi.stubGlobal("fetch", request);
  expect((await serveStoryPdf("", url)).status).toBe(404);
  const other = url.replace(".com/", ".com.example/");
  expect((await serveStoryPdf(other, other)).status).toBe(404);
  expect(request).not.toHaveBeenCalled();
  expect(await (await serveStoryPdf(url, url)).text()).toBe("slides");
  expect(request).toHaveBeenCalledWith(url, expect.objectContaining({ credentials: "omit", redirect: "error" }));
});
it("rejects HTML and oversized slides", async () => {
  for (const headers of [
    { "Content-Type": "text/html", "Content-Length": "1" },
    { "Content-Type": "application/pdf", "Content-Length": "999999999" },
  ]) {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("x", { headers })));
    expect((await serveStoryPdf(url, url)).status).toBe(502);
  }
});
