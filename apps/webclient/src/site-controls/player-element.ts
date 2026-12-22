// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { createRoot, type Root } from "react-dom/client";
import type { ReactNode } from "react";

export function registerPlayer(name: string, attribute: string, player: (source: string) => ReactNode) {
  customElements.define(
    name,
    class extends HTMLElement {
      static observedAttributes = [attribute];
      private view?: Root;
      connectedCallback() {
        this.view ??= createRoot(this);
        this.attributeChangedCallback();
      }
      attributeChangedCallback() {
        this.view?.render(player(this.getAttribute(attribute) ?? ""));
      }
      disconnectedCallback() {
        this.view?.unmount();
        this.view = undefined;
      }
    },
  );
}
