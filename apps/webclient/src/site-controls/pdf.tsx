// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import "./media";
import { isSpeakerDeckPdf } from "../lib/speaker-deck";
import { createRoot } from "react-dom/client";
import PDFViewerInner from "../components/userland/embeds/pdf-viewer-inner";

for (const link of document.querySelectorAll<HTMLAnchorElement>(".aya-material a[data-aya-pdf]")) {
  if (!isSpeakerDeckPdf(link.href)) continue;
  const mount = document.createElement("div");
  mount.className = "aya-pdf";
  link.before(mount);
  createRoot(mount).render(<PDFViewerInner src={"?aya-pdf=" + encodeURIComponent(link.href)} />);
}
