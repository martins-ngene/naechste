import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import { leaveRequestsSpec } from "./fixtures/leave-requests.js";
import { specToFiles } from "./render/index.js";
import { parseAppSpec } from "./spec.js";
import { checkInfoXml, checkSpec, writeFiles } from "./validate.js";

const tmp = mkdtempSync(join(tmpdir(), "naechste-validate-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const hasXmllint = (() => {
  try {
    execFileSync("xmllint", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe("checkSpec", () => {
  it("accepts the fixture", () => {
    expect(checkSpec(parseAppSpec(leaveRequestsSpec))).toEqual([]);
  });

  it("flags unreachable entities", () => {
    const spec = parseAppSpec(leaveRequestsSpec);
    spec.entities[0]!.views = ["detail"];
    expect(checkSpec(spec)).toEqual([
      "entity LeaveRequest needs a list or a form view to be reachable",
    ]);
  });
});

describe("writeFiles", () => {
  it("writes the tree and refuses paths outside the target", () => {
    const dir = join(tmp, "write");
    writeFiles([{ path: "a/b.txt", contents: "hi" }], dir);
    expect(readFileSync(join(dir, "a/b.txt"), "utf8")).toBe("hi");
    expect(() => writeFiles([{ path: "../escape.txt", contents: "x" }], dir)).toThrow("outside");
  });
});

describe.skipIf(!hasXmllint)("checkInfoXml", () => {
  it("passes for generated info.xml and fails for a broken one", async () => {
    const dir = join(tmp, "app");
    writeFiles(specToFiles(leaveRequestsSpec), dir);
    expect((await checkInfoXml(dir)).status).toBe("passed");

    const info = join(dir, "appinfo", "info.xml");
    writeFileSync(info, readFileSync(info, "utf8").replace("<category>organization</category>", "<category>nope</category>"));
    const result = await checkInfoXml(dir);
    expect(result.status).toBe("failed");
    expect(result.details).toContain("category");
  });
});
