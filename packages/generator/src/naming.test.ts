import { describe, expect, it } from "vitest";
import {
  apiSegment,
  camelCase,
  kebabCase,
  pascalCase,
  phpComment,
  phpString,
  snakeCase,
  tableName,
  xmlEscape,
} from "./naming.js";
import { parseAppSpec } from "./spec.js";
import { leaveRequestsSpec } from "./fixtures/leave-requests.js";

describe("naming", () => {
  it("converts between cases", () => {
    expect(snakeCase("startDate")).toBe("start_date");
    expect(snakeCase("HTTPServerName")).toBe("http_server_name");
    expect(kebabCase("LeaveRequest")).toBe("leave-request");
    expect(pascalCase("leave_desk")).toBe("LeaveDesk");
    expect(camelCase("leave_desk")).toBe("leaveDesk");
  });

  it("derives table names within the length limit", () => {
    const spec = parseAppSpec(leaveRequestsSpec);
    expect(tableName(spec, spec.entities[0]!)).toBe("leave_desk_leave_request");
    const long = parseAppSpec({ ...leaveRequestsSpec, appId: "a_very_long_application_name_xy" });
    const entity = { ...long.entities[0]!, name: "ExtremelyLongEntityNameHere" };
    const name = tableName(long, entity);
    expect(name.length).toBeLessThanOrEqual(40);
    expect(name).toMatch(/^[a-z][a-z0-9_]*[a-z0-9]$/);
    expect(apiSegment(entity)).toBe("extremely-long-entity-name-here");
  });

  it("escapes PHP and XML text", () => {
    expect(phpString("it's a \\ test")).toBe("'it\\'s a \\\\ test'");
    expect(xmlEscape(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&apos;");
    expect(phpComment("end */ here\nnext")).toBe("end * / here next");
  });
});
