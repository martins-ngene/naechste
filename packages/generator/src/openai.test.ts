import { describe, expect, it, vi } from "vitest";
import { leaveRequestsSpec } from "./fixtures/leave-requests.js";
import { EDIT_SYSTEM_PROMPT, editSpec, promptToSpec, stripNulls } from "./openai.js";
import { parseAppSpec } from "./spec.js";
import { SpecError } from "./spec.js";

function completion(content: unknown, tokens = [100, 50]) {
  return new Response(
    JSON.stringify({
      model: "gpt-4.1-2025-04-14",
      choices: [
        {
          finish_reason: "stop",
          message: { content: JSON.stringify(content), refusal: null },
        },
      ],
      usage: {
        prompt_tokens: tokens[0],
        completion_tokens: tokens[1],
        total_tokens: tokens[0]! + tokens[1]!,
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("stripNulls", () => {
  it("removes null values deeply", () => {
    expect(stripNulls({ a: null, b: [{ c: null, d: 1 }] })).toEqual({
      b: [{ d: 1 }],
    });
  });
});

describe("promptToSpec", () => {
  it("sends a strict json_schema request and returns the spec and usage", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      completion({ ...leaveRequestsSpec, navigation: null }),
    );
    const { spec, usage } = await promptToSpec("A leave request app", {
      apiKey: "test",
      model: "gpt-4.1",
      maxTokens: 1234,
      fetch: fetchMock,
    });
    expect(spec.appId).toBe("leave_desk");
    expect(usage).toEqual({
      model: "gpt-4.1-2025-04-14",
      promptTokens: 100,
      completionTokens: 50,
      totalTokens: 150,
    });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.model).toBe("gpt-4.1");
    expect(body.max_completion_tokens).toBe(1234);
    expect(body.response_format.json_schema.strict).toBe(true);
  });

  it("asks the model to repair an invalid spec once", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(completion({ ...leaveRequestsSpec, appId: "Bad Id" }))
      .mockResolvedValueOnce(completion(leaveRequestsSpec, [200, 60]));
    const { spec, usage } = await promptToSpec("A leave request app", {
      apiKey: "test",
      fetch: fetchMock,
    });
    expect(spec.appId).toBe("leave_desk");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(usage.totalTokens).toBe(410);
    const second = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(second.messages.at(-1).content).toContain("appId");
  });

  it("gives up after the repair attempts", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () =>
        completion({ ...leaveRequestsSpec, appId: "Bad Id" }),
      );
    await expect(
      promptToSpec("x", { apiKey: "t", fetch: fetchMock, repairAttempts: 1 }),
    ).rejects.toBeInstanceOf(SpecError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects empty and oversized prompts without calling the API", async () => {
    const fetchMock = vi.fn();
    await expect(promptToSpec("  ", { apiKey: "t", fetch: fetchMock })).rejects.toThrow("empty");
    await expect(
      promptToSpec("x".repeat(2001), { apiKey: "t", fetch: fetchMock }),
    ).rejects.toThrow("longer");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces HTTP errors", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("quota exceeded", { status: 429 }));
    await expect(promptToSpec("x", { apiKey: "t", fetch: fetchMock })).rejects.toThrow("429");
  });
});

describe("editSpec", () => {
  const current = parseAppSpec(leaveRequestsSpec);
  const withDueDate = {
    ...leaveRequestsSpec,
    entities: [
      {
        ...leaveRequestsSpec.entities[0]!,
        fields: [
          ...leaveRequestsSpec.entities[0]!.fields,
          { name: "dueDate", label: "Due date", type: "date", required: false },
        ],
      },
    ],
  };

  it("sends the current spec and the change, and returns the updated spec", async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion(withDueDate));
    const { spec } = await editSpec(current, "  add a due date field ", {
      apiKey: "test",
      fetch: fetchMock,
    });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.messages[0]).toEqual({ role: "system", content: EDIT_SYSTEM_PROMPT });
    expect(body.messages[1].content).toContain(JSON.stringify(current));
    expect(body.messages[1].content).toContain("Change request: add a due date field");
    expect(spec.entities[0]!.fields.map((f) => f.name)).toContain("dueDate");
  });

  it("keeps the app id even if the model changes it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion({ ...withDueDate, appId: "leave_tracker" }));
    const { spec } = await editSpec(current, "add a due date field", { apiKey: "test", fetch: fetchMock });
    expect(spec.appId).toBe("leave_desk");
  });

  it("repairs an invalid answer once", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(completion({ ...withDueDate, entities: [] }))
      .mockResolvedValueOnce(completion(withDueDate));
    const { spec, usage } = await editSpec(current, "add a due date field", { apiKey: "test", fetch: fetchMock });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(spec.appId).toBe("leave_desk");
    expect(usage.totalTokens).toBe(300);
  });

  it("rejects an empty or overlong change request without calling the model", async () => {
    const fetchMock = vi.fn();
    await expect(editSpec(current, "   ", { apiKey: "test", fetch: fetchMock })).rejects.toThrow("empty");
    await expect(editSpec(current, "x".repeat(501), { apiKey: "test", fetch: fetchMock })).rejects.toThrow("500");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid current spec", async () => {
    const fetchMock = vi.fn();
    await expect(
      editSpec({ ...current, appId: "Bad Id" }, "add a field", { apiKey: "test", fetch: fetchMock }),
    ).rejects.toBeInstanceOf(SpecError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
