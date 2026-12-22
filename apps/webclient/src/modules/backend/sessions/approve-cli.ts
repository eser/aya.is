// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { fetcher } from "../fetcher";

export function decideCLI(locale: string, code: string, action: "approve" | "reject") {
  return fetcher<boolean>(locale, "/auth/cli/" + action, { method: "POST", body: JSON.stringify({ code }) });
}
