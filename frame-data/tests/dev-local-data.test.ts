/**
 * The dev API's two local modes (api/dev/local-data.ts): which source it reads, and the
 * one-line log for a failed read.
 */
import { describe, expect, it } from "vitest";
import { apiSource, failureLine } from "../api/dev/local-data.ts";

describe("apiSource", () => {
  it("is fixture when nothing says otherwise", () => {
    expect(apiSource(["node", "server.ts"], {})).toBe("fixture");
  });

  it("is dynamodb for dev:live's --source=dynamodb, whatever FRAME_DATA_SOURCE says", () => {
    expect(apiSource(["node", "server.ts", "--source=dynamodb"], { FRAME_DATA_SOURCE: "fixture" })).toBe("dynamodb");
    expect(apiSource(["node", "server.ts", "--source=fixture"], { FRAME_DATA_SOURCE: "dynamodb" })).toBe("fixture");
  });

  it("reads FRAME_DATA_SOURCE when there is no flag", () => {
    expect(apiSource([], { FRAME_DATA_SOURCE: "dynamodb" })).toBe("dynamodb");
  });

  it("refuses an unknown source rather than guessing one", () => {
    expect(() => apiSource(["--source=live"], {})).toThrow(/unknown source "live"/);
  });
});

describe("failureLine", () => {
  const error = Object.assign(new Error("Could not load credentials\nfrom any providers"), { name: "CredentialsProviderError" });

  it("is one line saying why, with no stack", () => {
    const line = failureLine("frame-data: table read failed", error, "fixture");
    expect(line).toBe("frame-data: table read failed: CredentialsProviderError: Could not load credentials from any providers");
  });

  it("in live mode, says what to check", () => {
    const line = failureLine("frame-data: table read failed", error, "dynamodb");
    expect(line).toMatch(/live mode: are you logged in to AWS/);
    expect(line).not.toMatch(/\n/);
  });

  it("copes with a thrown value that isn't an Error", () => {
    expect(failureLine("frame-data: table read failed", "timeout", "fixture")).toBe("frame-data: table read failed: timeout");
  });
});
