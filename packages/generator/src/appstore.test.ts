import { describe, expect, it } from "vitest";
import { checkForAppStore } from "./appstore.js";
import { leaveRequestsSpec } from "./fixtures/leave-requests.js";
import { specToFiles } from "./render/index.js";

const statusOf = (files: Parameters<typeof checkForAppStore>[0], id: string) =>
  checkForAppStore(files).checks.find((c) => c.id === id)?.status;

describe("checkForAppStore", () => {
  const files = specToFiles(leaveRequestsSpec, { date: new Date("2026-12-14T12:00:00Z") });

  it("passes a freshly generated app, with warnings for the defaults", () => {
    const report = checkForAppStore(files);
    expect(report.appId).toBe("leave_desk");
    expect(report.ready).toBe(true);
    expect(statusOf(files, "author")).toBe("warn");
    expect(statusOf(files, "bugs")).toBe("warn");
    expect(statusOf(files, "repository")).toBe("warn");
    expect(statusOf(files, "signing")).toBe("todo");
    expect(statusOf(files, "licence")).toBe("pass");
    expect(statusOf(files, "build")).toBe("pass");
  });

  it("clears the author and repository warnings once publishing details are set", () => {
    const own = specToFiles(leaveRequestsSpec, {
      author: { name: "Ada Lovelace", email: "ada@example.com" },
      bugsUrl: "https://github.com/ada/leave_desk/issues",
      repositoryUrl: "https://github.com/ada/leave_desk",
    });
    expect(statusOf(own, "author")).toBe("pass");
    expect(statusOf(own, "bugs")).toBe("pass");
    expect(statusOf(own, "repository")).toBe("pass");
  });

  it("fails on a bad version, licence or forbidden files", () => {
    const broken = files.map((f) =>
      f.path === "appinfo/info.xml"
        ? { ...f, contents: f.contents.replace("<version>1.0.0</version>", "<version>1.0</version>").replace("<licence>AGPL-3.0-or-later</licence>", "<licence>WTFPL</licence>") }
        : f,
    );
    broken.push({ path: "node_modules/x/index.js", contents: "" });
    const report = checkForAppStore(broken);
    expect(report.ready).toBe(false);
    expect(statusOf(broken, "version")).toBe("fail");
    expect(statusOf(broken, "licence")).toBe("fail");
    expect(statusOf(broken, "files")).toBe("fail");
  });

  it("fails without info.xml", () => {
    expect(checkForAppStore([{ path: "README.md", contents: "" }]).ready).toBe(false);
  });
});
