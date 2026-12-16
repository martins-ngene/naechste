import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { callsModel, generateBodySchema } = await import("@/lib/generate");

describe("generateBodySchema", () => {
  const spec = { appId: "leave_desk" };

  it("keeps the instruction of a change request", () => {
    const body = generateBodySchema.parse({ spec, instruction: "  add a due date field " });
    expect(body).toEqual({ spec, instruction: "add a due date field" });
    expect(callsModel(body)).toBe(true);
  });

  it("treats a spec alone as a re-render, which doesn't call the model", () => {
    const body = generateBodySchema.parse({ spec });
    expect("instruction" in body).toBe(false);
    expect(callsModel(body)).toBe(false);
  });

  it("counts a prompt as a model call", () => {
    expect(callsModel(generateBodySchema.parse({ prompt: "A leave request tracker for the team" }))).toBe(true);
  });

  it("rejects a change request that is too short or too long", () => {
    expect(generateBodySchema.safeParse({ spec, instruction: "x" }).success).toBe(false);
    expect(generateBodySchema.safeParse({ spec, instruction: "x".repeat(501) }).success).toBe(false);
  });
});
