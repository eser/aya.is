import { isSpeakerDeckPdf } from "../lib/speaker-deck.ts";
// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
const limit = 32 * 1024 * 1024;

// Speaker Deck serves public slides without CORS. Only relay a file named in this public story.
export async function serveStoryPdf(content: string, url: string) {
  if (!isSpeakerDeckPdf(url) || !content.includes(url)) return new Response(null, { status: 404 });
  try {
    const response = await fetch(url, { redirect: "error", credentials: "omit", signal: AbortSignal.timeout(15000) });
    if (
      !response.ok ||
      response.body === null ||
      response.headers.get("content-type")?.split(";")[0] !== "application/pdf" ||
      Number(response.headers.get("content-length")) > limit
    ) {
      await response.body?.cancel();
      return new Response(null, { status: 502 });
    }
    let size = 0;
    const stream = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          size += chunk.byteLength;
          if (size > limit) controller.error(new Error("PDF size limit"));
          else controller.enqueue(chunk);
        },
      }),
    );
    return new Response(stream, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename=slides.pdf",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "Cache-Control": "private, max-age=600",
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
