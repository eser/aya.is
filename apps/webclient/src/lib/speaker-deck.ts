// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
export function isSpeakerDeckPdf(url: string) {
  return /^https:\/\/files\.speakerdeck\.com\/presentations\/[a-f0-9]{32}\/[\w.%+-]+\.pdf$/i.test(url);
}
