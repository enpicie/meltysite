/**
 * What the dev API reads and how it reports a failed read, worked out from its flags and
 * settings. server.ts uses both.
 */

export type Source = "fixture" | "dynamodb";

/** `--source=...` wins over FRAME_DATA_SOURCE; fixture when neither is set. */
export function apiSource(argv: readonly string[], env: NodeJS.ProcessEnv): Source {
  const flag = argv.find((arg) => arg.startsWith("--source="))?.slice("--source=".length);
  const source = flag ?? env.FRAME_DATA_SOURCE ?? "fixture";
  if (source !== "fixture" && source !== "dynamodb") throw new Error(`unknown source "${source}" (use fixture or dynamodb)`);
  return source;
}

/** One log line for a failed read: what failed and why, no stack; in live mode, what to check. */
export function failureLine(message: unknown, error: unknown, source: Source): string {
  const why = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const hint = source === "dynamodb" ? " (live mode: are you logged in to AWS, with read access to the table?)" : "";
  return `${String(message)}: ${why}${hint}`.replace(/\s+/g, " ");
}
