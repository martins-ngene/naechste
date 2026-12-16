import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { readCookie, seal, serializeCookie, unseal } = await import("./cookies");

describe("seal / unseal", () => {
  it("round-trips a value", () => {
    const token = seal({ login: "ada", token: "gho_x" }, "secret");
    expect(unseal(token, "secret")).toEqual({ login: "ada", token: "gho_x" });
  });

  it("rejects another secret or a tampered token", () => {
    const token = seal({ a: 1 }, "secret");
    expect(unseal(token, "other")).toBeNull();
    const flipped = Buffer.from(token, "base64url");
    flipped[14] = flipped[14]! ^ 1;
    expect(unseal(flipped.toString("base64url"), "secret")).toBeNull();
    expect(unseal("nope", "secret")).toBeNull();
    expect(unseal(undefined, "secret")).toBeNull();
  });
});

describe("cookies", () => {
  it("reads one cookie", () => {
    const request = new Request("https://x.test", { headers: { cookie: "a=1; gh_session=abc%3D; b=2" } });
    expect(readCookie(request, "gh_session")).toBe("abc=");
    expect(readCookie(request, "missing")).toBeUndefined();
  });

  it("serializes HttpOnly, SameSite=Lax cookies", () => {
    expect(serializeCookie("s", "v", { maxAge: 60, secure: true })).toBe("s=v; Path=/; Max-Age=60; HttpOnly; SameSite=Lax; Secure");
  });
});
