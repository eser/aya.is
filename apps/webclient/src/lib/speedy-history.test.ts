// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { expect, it } from "vitest";
import { createServerHistory } from "./speedy-history";

it("isolates Start request locations and keeps the full href", () => {
  const first = createServerHistory("/tr/articles?page=2#latest");
  const second = createServerHistory("/en");
  expect(first.location).toMatchObject({ pathname: "/tr/articles", search: "?page=2", hash: "#latest" });
  expect(second.location.href).toBe("/en");
});
