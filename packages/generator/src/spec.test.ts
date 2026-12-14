import { describe, expect, it } from "vitest";
import { leaveRequestsSpec } from "./fixtures/leave-requests.js";
import {
  SpecError,
  appSpecSchema,
  listFieldsFor,
  navigationFor,
  parseAppSpec,
  type AppSpecInput,
} from "./spec.js";

const clone = (): AppSpecInput => structuredClone(leaveRequestsSpec);

function issuesOf(input: unknown): string[] {
  try {
    parseAppSpec(input);
  } catch (error) {
    if (error instanceof SpecError) return error.issues;
    throw error;
  }
  return [];
}

describe("appSpecSchema", () => {
  it("accepts a valid spec and applies defaults", () => {
    const spec = parseAppSpec(leaveRequestsSpec);
    expect(spec.appId).toBe("leave_desk");
    const entity = spec.entities[0]!;
    expect(entity.views).toEqual(["list", "form", "detail"]);
    expect(entity.fields.find((f) => f.name === "note")?.required).toBe(false);
  });

  it("defaults the category", () => {
    const input = clone();
    delete input.category;
    expect(parseAppSpec(input).category).toBe("organization");
  });

  it.each([
    ["Leave", "uppercase"],
    ["leave-desk", "dash"],
    ["le", "too short"],
    ["a".repeat(33), "too long"],
    ["leave_", "trailing underscore"],
    ["1leave", "leading digit"],
  ])("rejects app id %s (%s)", (appId) => {
    const input = clone();
    input.appId = appId;
    expect(issuesOf(input).some((i) => i.startsWith("appId"))).toBe(true);
  });

  it("rejects reserved app ids", () => {
    const input = clone();
    input.appId = "calendar";
    expect(issuesOf(input)).toContain(
      'appId: "calendar" is used by Nextcloud itself',
    );
  });

  it("rejects enum fields without enough options", () => {
    const input = clone();
    input.entities[0]!.fields[2]!.options = ["vacation"];
    expect(issuesOf(input)).toContain(
      "entities.0.fields.2.options: enum fields need at least two options",
    );
  });

  it("rejects options on non-enum fields", () => {
    const input = clone();
    input.entities[0]!.fields[0]!.options = ["a", "b"];
    expect(issuesOf(input)).toContain(
      "entities.0.fields.0.options: only enum fields can have options",
    );
  });

  it("rejects duplicate enum options", () => {
    const input = clone();
    input.entities[0]!.fields[2]!.options = ["sick", "sick"];
    expect(issuesOf(input)).toContain(
      "entities.0.fields.2.options: enum options must be unique",
    );
  });

  it("rejects reserved and badly cased field names", () => {
    const input = clone();
    input.entities[0]!.fields[0]!.name = "userId";
    input.entities[0]!.fields[1]!.name = "EndDate";
    const issues = issuesOf(input);
    expect(issues).toContain('entities.0.fields.0.name: "userId" is reserved');
    expect(issues.some((i) => i.startsWith("entities.0.fields.1.name"))).toBe(
      true,
    );
  });

  it("rejects duplicate fields", () => {
    const input = clone();
    input.entities[0]!.fields[1]!.name = "startDate";
    expect(issuesOf(input)).toContain(
      'entities.0.fields.1.name: duplicate field "startDate"',
    );
  });

  it("rejects unknown titleField and listFields", () => {
    const input = clone();
    input.entities[0]!.titleField = "nope";
    input.entities[0]!.listFields = ["type", "missing"];
    const issues = issuesOf(input);
    expect(issues).toContain('entities.0.titleField: unknown field "nope"');
    expect(issues).toContain('entities.0.listFields.1: unknown field "missing"');
  });

  it("rejects unknown field types", () => {
    const input = clone() as unknown as {
      entities: Array<{ fields: Array<{ type: string }> }>;
    };
    input.entities[0]!.fields[0]!.type = "file";
    expect(issuesOf(input).some((i) => i.startsWith("entities.0.fields.0.type"))).toBe(true);
  });

  it("rejects duplicate entities and dangling references", () => {
    const input = clone();
    input.entities.push(structuredClone(input.entities[0]!));
    input.navigation = [{ entity: "Ghost", label: "Ghosts" }];
    input.dashboardWidget = { entity: "Ghost", title: "Ghosts" };
    const issues = issuesOf(input);
    expect(issues).toContain('entities.1.name: duplicate entity "LeaveRequest"');
    expect(issues).toContain('navigation.0.entity: unknown entity "Ghost"');
    expect(issues).toContain('dashboardWidget.entity: unknown entity "Ghost"');
  });

  it("requires at least one entity and one field", () => {
    const input = clone();
    input.entities = [];
    expect(appSpecSchema.safeParse(input).success).toBe(false);
    const input2 = clone();
    input2.entities[0]!.fields = [];
    expect(appSpecSchema.safeParse(input2).success).toBe(false);
  });
});

describe("spec helpers", () => {
  it("falls back to one navigation entry per entity", () => {
    const spec = parseAppSpec(leaveRequestsSpec);
    expect(navigationFor(spec)).toEqual([
      { entity: "LeaveRequest", label: "Leave requests" },
    ]);
  });

  it("falls back to the first three fields for list columns", () => {
    const input = clone();
    delete input.entities[0]!.listFields;
    const spec = parseAppSpec(input);
    expect(listFieldsFor(spec.entities[0]!)).toEqual([
      "startDate",
      "endDate",
      "type",
    ]);
  });
});
