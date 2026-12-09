import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPublicPortfolio, serverApiBase } from "@/lib/server-api";

afterEach(() => vi.unstubAllGlobals());

describe("serverApiBase", () => {
  it("prefers the configured URL and never uses the live backend outside production", () => {
    expect(serverApiBase({ NEXT_PUBLIC_API_URL: "https://api.example/api", NODE_ENV: "production" })).toBe("https://api.example/api");
    expect(serverApiBase({ NODE_ENV: "development" })).toBe("http://localhost:5000/api");
    expect(serverApiBase({ NODE_ENV: "test" })).toBe("http://localhost:5000/api");
    expect(serverApiBase({ NODE_ENV: "production" })).toContain("onrender.com");
  });
});

describe("fetchPublicPortfolio", () => {
  it("unwraps data and encodes the slug", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { title: "T" } }) });
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchPublicPortfolio("a/../b")).toEqual({ title: "T" });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/portfolios/public/a%2F..%2Fb");
  });

  it("returns null for a missing portfolio", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    expect(await fetchPublicPortfolio("x")).toBeNull();
  });

  it("gives up on a backend that does not answer", async () => {
    vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    })));
    expect(await fetchPublicPortfolio("slow", 50)).toBeNull();
  });
});
