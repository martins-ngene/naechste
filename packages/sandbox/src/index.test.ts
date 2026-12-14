import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createSandboxClient, createTarGz, PreviewLimitError, SandboxError, type SandboxOptions } from "./index.js";

const NOW = new Date("2026-12-14T12:00:00Z");

interface Call {
  method: string;
  url: string;
  body: any;
}

interface FakeMachine {
  id: string;
  state: string;
  checks?: { name: string; status: string }[];
  config: { metadata: Record<string, string> };
}

function preview(id: string, state = "started", expiresInMinutes = 20, checks = "passing"): FakeMachine {
  return {
    id,
    state,
    checks: [{ name: "http", status: checks }],
    config: {
      metadata: {
        naechste_preview: "1",
        naechste_app_id: "leave_requests",
        naechste_expires_at: new Date(NOW.getTime() + expiresInMinutes * 60_000).toISOString(),
      },
    },
  };
}

/** A tiny in-memory stand-in for the Fly Machines API. */
function fakeFly(machines: FakeMachine[] = []) {
  const calls: Call[] = [];
  let next = 0;
  const fetch: typeof globalThis.fetch = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url: url.pathname + url.search, body });
    expect((init.headers as Record<string, string>).Authorization).toBe("FlyV1 fm2_test");
    const json = (status: number, data: unknown) =>
      new Response(data === undefined ? "" : JSON.stringify(data), { status });
    const [, , , , resource, id] = url.pathname.split("/");
    if (resource !== "machines") return json(404, { error: "not found" });
    if (!id && method === "GET") return json(200, machines);
    if (!id && method === "POST") {
      const machine = { id: `abc${String(next++).padStart(11, "0")}`, state: "created", config: body.config };
      machines.push(machine);
      return json(200, machine);
    }
    const machine = machines.find((m) => m.id === id);
    if (!machine) return json(404, { error: "machine not found" });
    if (method === "GET") return json(200, machine);
    if (method === "DELETE") {
      machine.state = "destroyed";
      machines.splice(machines.indexOf(machine), 1);
      return json(200, { ok: true });
    }
    return json(405, {});
  }) as typeof globalThis.fetch;
  return { fetch, calls, machines };
}

function client(fly: ReturnType<typeof fakeFly>, extra: Partial<SandboxOptions> = {}) {
  return createSandboxClient({
    apiToken: "FlyV1 fm2_test",
    app: "naechste-sandbox",
    image: "registry.fly.io/naechste-sandbox:nc35",
    ttlMinutes: 30,
    fetch: fly.fetch,
    now: () => NOW,
    ...extra,
  });
}

const FILES = [
  { path: "appinfo/info.xml", contents: "<info/>" },
  { path: "lib/AppInfo/Application.php", contents: "<?php\n" },
];

/** Reads names and contents back out of a ustar archive. */
function untar(gz: Buffer): Record<string, string> {
  const tar = gunzipSync(gz);
  const files: Record<string, string> = {};
  for (let offset = 0; offset + 512 <= tar.length; ) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const field = (start: number, length: number) =>
      header.subarray(start, start + length).toString("utf8").replace(/\0.*$/s, "");
    const prefix = field(345, 155);
    const name = (prefix ? `${prefix}/` : "") + field(0, 100);
    const size = parseInt(field(124, 12), 8);
    files[name] = tar.subarray(offset + 512, offset + 512 + size).toString("utf8");
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

describe("createTarGz", () => {
  it("round-trips files, including long paths", () => {
    const long = `${"a".repeat(80)}/${"b".repeat(60)}/file.txt`;
    const files = untar(createTarGz([...FILES, { path: long, contents: "x".repeat(600) }]));
    expect(files["appinfo/info.xml"]).toBe("<info/>");
    expect(files[long]).toHaveLength(600);
  });

  it("refuses paths that escape the app folder", () => {
    expect(() => createTarGz([{ path: "../evil.php", contents: "" }])).toThrow(/unsafe path/);
    expect(() => createTarGz([{ path: "/etc/passwd", contents: "" }])).toThrow(/unsafe path/);
  });
});

describe("createPreview", () => {
  it("starts a machine with the app, a random password and a TTL", async () => {
    const fly = fakeFly();
    const created = await client(fly).createPreview({ appId: "leave_requests", files: FILES });

    expect(created).toEqual({
      previewId: "abc00000000000",
      url: "https://naechste-sandbox.fly.dev/p/abc00000000000",
      username: "admin",
      password: expect.stringMatching(/^[A-Za-z0-9_-]{24}$/),
      expiresAt: "2026-12-14T12:30:00.000Z",
    });

    const post = fly.calls.find((c) => c.method === "POST")!;
    expect(post.url).toBe("/v1/apps/naechste-sandbox/machines");
    const config = post.body.config;
    expect(post.body.region).toBe("fra");
    expect(config.image).toBe("registry.fly.io/naechste-sandbox:nc35");
    expect(config.guest).toEqual({ cpu_kind: "shared", cpus: 1, memory_mb: 1024 });
    expect(config.auto_destroy).toBe(true);
    expect(config.env).toMatchObject({
      NAECHSTE_ADMIN_PASSWORD: created.password,
      NAECHSTE_PUBLIC_HOST: "naechste-sandbox.fly.dev",
      NAECHSTE_APP_ID: "leave_requests",
      NAECHSTE_TTL_MINUTES: "30",
    });
    expect(config.metadata.naechste_expires_at).toBe(created.expiresAt);
    const archive = untar(Buffer.from(config.files[0].raw_value, "base64"));
    expect(Object.keys(archive)).toEqual(["appinfo/info.xml", "lib/AppInfo/Application.php"]);
  });

  it("gives every preview its own password", async () => {
    const fly = fakeFly();
    const sandbox = client(fly);
    const a = await sandbox.createPreview({ appId: "leave_requests", files: FILES });
    const b = await sandbox.createPreview({ appId: "leave_requests", files: FILES });
    expect(a.password).not.toBe(b.password);
  });

  it("refuses a fourth preview while three are running", async () => {
    const fly = fakeFly([preview("aaa1"), preview("aaa2"), preview("aaa3", "starting")]);
    await expect(client(fly).createPreview({ appId: "leave_requests", files: FILES })).rejects.toBeInstanceOf(
      PreviewLimitError,
    );
    expect(fly.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("cleans up expired previews before counting", async () => {
    const fly = fakeFly([preview("aaa1"), preview("aaa2", "started", -1), preview("aaa3", "stopped")]);
    const created = await client(fly).createPreview({ appId: "leave_requests", files: FILES });
    expect(created.previewId).toBeTruthy();
    const deleted = fly.calls.filter((c) => c.method === "DELETE").map((c) => c.url);
    expect(deleted).toEqual([
      "/v1/apps/naechste-sandbox/machines/aaa2?force=true",
      "/v1/apps/naechste-sandbox/machines/aaa3?force=true",
    ]);
  });

  it("rejects bad input before calling Fly", async () => {
    const fly = fakeFly();
    const sandbox = client(fly, { maxArchiveBytes: 10 });
    await expect(sandbox.createPreview({ appId: "Bad-Id", files: FILES })).rejects.toThrow(/invalid app id/);
    await expect(sandbox.createPreview({ appId: "leave_requests", files: [] })).rejects.toThrow(/no files/);
    await expect(sandbox.createPreview({ appId: "leave_requests", files: FILES })).rejects.toMatchObject({
      status: 413,
    });
    expect(fly.calls).toHaveLength(0);
  });

  it("reports Fly errors", async () => {
    const fetch = (async () => new Response("unauthorized", { status: 401 })) as unknown as typeof globalThis.fetch;
    const sandbox = createSandboxClient({ apiToken: "x", app: "a", image: "i", fetch });
    await expect(sandbox.createPreview({ appId: "leave_requests", files: FILES })).rejects.toBeInstanceOf(
      SandboxError,
    );
  });
});

describe("getPreview", () => {
  it.each([
    ["created", "warning", 20, "booting"],
    ["started", "critical", 20, "booting"],
    ["started", "passing", 20, "ready"],
    ["started", "passing", -1, "expired"],
    ["stopped", "passing", 20, "expired"],
  ])("maps a %s machine with %s checks to %s", async (state, checks, minutes, status) => {
    const fly = fakeFly([preview("abc123456789", state, minutes as number, checks)]);
    expect(await client(fly).getPreview("abc123456789")).toEqual({
      previewId: "abc123456789",
      appId: "leave_requests",
      url: "https://naechste-sandbox.fly.dev/p/abc123456789",
      status,
      expiresAt: expect.any(String),
    });
  });

  it("returns null for unknown or malformed ids and for other machines", async () => {
    const other = { id: "fff000111222", state: "started", config: { metadata: {} } };
    const fly = fakeFly([other]);
    const sandbox = client(fly);
    expect(await sandbox.getPreview("abc000000000")).toBeNull();
    expect(await sandbox.getPreview("../../etc")).toBeNull();
    expect(await sandbox.getPreview("fff000111222")).toBeNull();
  });
});

describe("destroyPreview", () => {
  it("force-destroys the machine", async () => {
    const fly = fakeFly([preview("abc123456789")]);
    expect(await client(fly).destroyPreview("abc123456789")).toBe(true);
    expect(fly.machines).toHaveLength(0);
  });

  it("returns false when it is already gone, and never touches other machines", async () => {
    const fly = fakeFly([{ id: "fff000111222", state: "started", config: { metadata: {} } }]);
    const sandbox = client(fly);
    expect(await sandbox.destroyPreview("abc123456789")).toBe(false);
    expect(await sandbox.destroyPreview("fff000111222")).toBe(false);
    fly.machines.push(preview("abc000000001", "destroyed"));
    expect(await sandbox.destroyPreview("abc000000001")).toBe(false);
    expect(fly.calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
  });
});
