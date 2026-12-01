/**
 * The dev API's two local modes (api/dev/local-data.ts): which source it reads, which events
 * file `npm run dev` serves, and the one-line log for a failed read.
 */
import { describe, expect, it } from "vitest";
import { apiSource, EVENTS_LOCAL, EVENTS_SAMPLE, eventsFile, failureLine } from "../api/dev/local-data.ts";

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

describe("eventsFile", () => {
  const only = (...present: string[]) => (path: string) => present.includes(path);

  it("serves the committed sample when there is no events.local.json", () => {
    expect(eventsFile({}, only())).toBe(EVENTS_SAMPLE);
  });

  it("serves events.local.json when it exists", () => {
    expect(eventsFile({}, only(EVENTS_LOCAL))).toBe(EVENTS_LOCAL);
  });

  it("serves EVENTS_FIXTURE_FILE when set, even with events.local.json there; a blank one is unset", () => {
    expect(eventsFile({ EVENTS_FIXTURE_FILE: "elsewhere.json" }, only(EVENTS_LOCAL))).toBe("elsewhere.json");
    expect(eventsFile({ EVENTS_FIXTURE_FILE: "  " }, only(EVENTS_LOCAL))).toBe(EVENTS_LOCAL);
  });
});

describe("failureLine", () => {
  const error = Object.assign(new Error("Could not load credentials\nfrom any providers"), { name: "CredentialsProviderError" });

  it("is one line saying why, with no stack", () => {
    const line = failureLine("events: table read failed", error, "fixture");
    expect(line).toBe("events: table read failed: CredentialsProviderError: Could not load credentials from any providers");
  });

  it("in live mode, says what to check", () => {
    const line = failureLine("events: table read failed", error, "dynamodb");
    expect(line).toMatch(/live mode: are you logged in to AWS/);
    expect(line).not.toMatch(/\n/);
  });

  it("copes with a thrown value that isn't an Error", () => {
    expect(failureLine("events: table read failed", "timeout", "fixture")).toBe("events: table read failed: timeout");
  });
});
