// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { createMemoryHistory } from "speedy-router-history";

export * from "speedy-router-history";

// Keep Start's previous per-request history until speedy-router-history exposes createServerHistory.
export function createServerHistory(href: string) {
  return createMemoryHistory({ initialEntries: [href] });
}
