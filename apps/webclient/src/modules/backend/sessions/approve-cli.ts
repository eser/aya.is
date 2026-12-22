// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { fetcher } from "../fetcher";

export function approveCLI(locale: string, code: string) {
  return fetcher<boolean>(locale, "/auth/cli/approve", { method: "POST", body: JSON.stringify({ code }) });
}
