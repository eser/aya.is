// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";

// Exercise the actual installed handler, even when the app middleware is absent.
// Resolve through React Start so the tests follow the same pnpm dependency graph.
const start = createRequire(import.meta.resolve("@tanstack/react-start/package.json"));
const core = start.resolve("@tanstack/start-server-core/package.json");
const esm = join(dirname(core), "dist/esm");
const fromCore = createRequire(core);
const storage = dirname(fromCore.resolve("@tanstack/start-storage-context/package.json"));
const { runWithStartContext } = (await import(join(storage, "dist/esm/index.js"))) as {
  runWithStartContext: (context: object, fn: () => Promise<unknown>) => Promise<unknown>;
};
const { toJSON } = fromCore("seroval") as { toJSON: (value: unknown) => unknown };
// Exercise the same runtime modules as Vite without loading the application plugins.
vi.doMock("@tanstack/router-core", () => import("speedy-router-core"));
vi.doMock("@tanstack/router-core/ssr/server", () => import("speedy-router-core/ssr/server"));
vi.doMock("@tanstack/router-core/ssr/client", () => import("speedy-router-core/ssr/client"));
vi.doMock("@tanstack/history", () => import("./speedy-history"));
const action = vi.fn<(input: unknown) => unknown>();
vi.doMock(join(esm, "getServerFnById.js"), () => ({ getServerFnById: () => action }));

type Handler = (request: Request) => unknown;
const { requestHandler } = (await import(join(esm, "request-response.js"))) as {
  requestHandler: (handler: Handler) => (request: Request) => Promise<Response> | Response;
};
const { handleServerAction } = (await import(join(esm, "server-functions-handler.js"))) as {
  handleServerAction: (options: { request: Request; context: object; serverFnId: string }) => Promise<unknown>;
};
const endpoint = "https://example.org/_serverFn/test";
const serve = requestHandler((request) =>
  runWithStartContext({ startOptions: {} }, () =>
    handleServerAction({ request, context: { source: "server" }, serverFnId: "test" }),
  ),
);

describe("TanStack Start server functions (CVE-2026-102989)", () => {
  it("uses the registered method and public fields for a deserialized function", async () => {
    const { ServerFunctionSerializationAdapter } = (await import(
      join(esm, "serializer/ServerFunctionSerializationAdapter.js")
    )) as {
      ServerFunctionSerializationAdapter: {
        fromSerializable: (ref: { functionId: string }) => (input: object) => Promise<unknown>;
      };
    };
    const call = ServerFunctionSerializationAdapter.fromSerializable({ functionId: "test" });
    action.mockResolvedValueOnce({ result: "ok" });
    expect(await call({ data: "hello", context: {}, extra: "ignored", method: "POST" })).toBe("ok");
    expect(action).toHaveBeenLastCalledWith({ data: "hello", context: {}, method: "GET" }, undefined);
    const error = new Error("failed");
    action.mockResolvedValueOnce({ error, result: "unused" });
    await expect(call({})).rejects.toBe(error);
  });

  it.each(["GET", "POST"])("passes only public input fields to the %s action", async (method) => {
    const payload = JSON.stringify(toJSON({ data: "hello", context: { locale: "tr" }, extra: "ignored" }));
    const url = new URL(endpoint);
    if (method === "GET") {
      url.searchParams.set("payload", payload);
    }
    action.mockReturnValueOnce({ result: new Response("ok") });
    const response = await serve(
      new Request(url, {
        method,
        headers: { "content-type": "application/json", "x-tsr-serverFn": "true" },
        body: method === "POST" ? payload : undefined,
      }),
    );
    expect(await response.text()).toBe("ok");
    expect(action).toHaveBeenLastCalledWith({ data: "hello", context: { locale: "tr", source: "server" }, method });
  });

  it("serializes object results without the RPC header", async () => {
    action.mockReturnValueOnce({ result: { message: "ok" } });
    const response = await serve(new Request(endpoint));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
  });

  it("prefers the action error when both response fields are set", async () => {
    action.mockReturnValueOnce({ result: new Response("unused"), error: new Response(null, { status: 409 }) });
    expect((await serve(new Request(endpoint))).status).toBe(409);
  });

  it("forces JSON for not-found responses", async () => {
    action.mockRejectedValueOnce({ isNotFound: true, headers: { "Content-Type": "text/plain" } });
    const response = await serve(new Request(endpoint));
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe("application/json");
  });

  it.each([
    { name: "returned value", handler: () => "invalid" },
    { name: "async value", handler: () => Promise.resolve({ message: "invalid" }) },
    { name: "rejected value", handler: () => Promise.reject("invalid") },
  ])("rejects a non-Response $name", async ({ handler }) => {
    const response = await requestHandler(handler)(new Request(endpoint));
    expect(response.status).toBe(500);
    expect(await response.text()).toBe("Internal Server Error");
  });

  it("preserves a valid response", async () => {
    const response = await requestHandler(() => new Response("created", { status: 201 }))(new Request(endpoint));
    expect(response.status).toBe(201);
    expect(await response.text()).toBe("created");
  });
});
