// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { expect, test } from "vitest";
import { getRouterI18n } from "./i18n.ts";

test("concurrent server routers retain their own language through rendering", async () => {
  const locales = ["tr", "en", "de", "fr"];
  const routers = await Promise.all(
    locales.map(async (locale) => {
      const instance = await getRouterI18n();
      await instance.changeLanguage(locale);
      return instance;
    }),
  );

  expect(routers.map((instance) => instance.language)).toEqual(locales);
  expect(routers.map((instance) => instance.t("Layout.Activities"))).toEqual([
    "Etkinlikler",
    "Events",
    "Veranstaltungen",
    "Événements",
  ]);
});
