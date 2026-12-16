import { describe, expect, it } from "vitest";
import { normaliseUrl, signRequest } from "./connector";

describe("signRequest", () => {
  it("matches the connector's PHP signature (hash_hmac)", async () => {
    // php -r 'echo hash_hmac("sha256", "1765756800\nabcdefghijklmnop\n{\"appId\":\"leave_desk\"}", "nxk_testkey");'
    expect(await signRequest("nxk_testkey", "1765756800", "abcdefghijklmnop", '{"appId":"leave_desk"}')).toBe(
      "4e6733b42f2036a17c3fb6bd5e4c07a87b55ccfefe1c238d72394e5c90c664b5",
    );
  });
});

describe("normaliseUrl", () => {
  it("cleans up pasted Nextcloud URLs", () => {
    expect(normaliseUrl("cloud.example.com/")).toBe("https://cloud.example.com");
    expect(normaliseUrl(" https://example.com/nextcloud/index.php/apps/files ")).toBe("https://example.com/nextcloud");
    expect(normaliseUrl("localhost:8080/index.php/apps/files")).toBe("http://localhost:8080");
    expect(normaliseUrl("http://localhost:8080")).toBe("http://localhost:8080");
  });
});
