/**
 * What the dev API reads and how it reports a failed read, worked out from its flags and
 * settings. server.ts uses all three; the root scripts/dev.mjs (`npm run dev`) uses eventsFile.
 */

export type Source = "fixture" | "dynamodb";

/** The committed example events, and the git-ignored copy you edit (both relative to frame-data/). */
export const EVENTS_SAMPLE = "api/dev/events-fixture.json";
export const EVENTS_LOCAL = "api/dev/events.local.json";

/** `--source=...` wins over FRAME_DATA_SOURCE; fixture when neither is set. */
export function apiSource(argv: readonly string[], env: NodeJS.ProcessEnv): Source {
  const flag = argv.find((arg) => arg.startsWith("--source="))?.slice("--source=".length);
  const source = flag ?? env.FRAME_DATA_SOURCE ?? "fixture";
  if (source !== "fixture" && source !== "dynamodb") throw new Error(`unknown source "${source}" (use fixture or dynamodb)`);
  return source;
}

/**
 * The events file `npm run dev` serves in fixture mode: EVENTS_FIXTURE_FILE when set, else
 * events.local.json when it exists, else the committed sample. `exists` gets a path relative
 * to frame-data/.
 */
export function eventsFile(env: NodeJS.ProcessEnv, exists: (path: string) => boolean): string {
  return env.EVENTS_FIXTURE_FILE?.trim() || (exists(EVENTS_LOCAL) ? EVENTS_LOCAL : EVENTS_SAMPLE);
}

/** One log line for a failed read: what failed and why, no stack; in live mode, what to check. */
export function failureLine(message: unknown, error: unknown, source: Source): string {
  const why = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const hint = source === "dynamodb" ? " (live mode: are you logged in to AWS, with read access to the tables?)" : "";
  return `${String(message)}: ${why}${hint}`.replace(/\s+/g, " ");
}
