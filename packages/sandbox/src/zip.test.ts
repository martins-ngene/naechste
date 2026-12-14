import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crc32, createZip } from "./zip.js";

/** Reads entries back from the central directory. */
function readZip(zip: Buffer): Record<string, string> {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let p = zip.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLength = zip.readUInt16LE(p + 28);
    const offset = zip.readUInt32LE(p + 42);
    const name = zip.subarray(p + 46, p + 46 + nameLength).toString("utf8");
    const dataStart = offset + 30 + zip.readUInt16LE(offset + 26) + zip.readUInt16LE(offset + 28);
    const body = zip.subarray(dataStart, dataStart + size);
    out[name] = (method === 8 ? inflateRawSync(body) : body).toString("utf8");
    p += 46 + nameLength + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
  }
  return out;
}

describe("createZip", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });

  it("round-trips files, compressed and stored", () => {
    const files = [
      { path: "leave_desk/appinfo/info.xml", contents: "<info>" + "x".repeat(500) + "</info>" },
      { path: "leave_desk/img/a.svg", contents: "<svg/>" },
      { path: "leave_desk/README.md", contents: "Nächste ✓" },
    ];
    expect(readZip(createZip(files))).toEqual(Object.fromEntries(files.map((f) => [f.path, f.contents])));
  });

  it("refuses unsafe paths", () => {
    expect(() => createZip([{ path: "../evil", contents: "" }])).toThrow("unsafe path");
    expect(() => createZip([{ path: "/etc/passwd", contents: "" }])).toThrow("unsafe path");
  });

  it("is readable by unzip when it is installed", () => {
    let hasUnzip = true;
    try {
      execFileSync("unzip", ["-v"], { stdio: "ignore" });
    } catch {
      hasUnzip = false;
    }
    if (!hasUnzip) return;
    const dir = mkdtempSync(join(tmpdir(), "zip-"));
    writeFileSync(join(dir, "a.zip"), createZip([{ path: "app/lib/A.php", contents: "<?php\n" }]));
    execFileSync("unzip", ["-q", "a.zip"], { cwd: dir });
    expect(readFileSync(join(dir, "app/lib/A.php"), "utf8")).toBe("<?php\n");
  });
});
