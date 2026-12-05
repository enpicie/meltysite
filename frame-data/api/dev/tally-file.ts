/**
 * The dev server's stand-in for Current Codle's stats table: the rows in one JSON file, so
 * `npm run dev` and `npm run preview` count finished games with no AWS. Same contract as the
 * DynamoDB store (src/dynamo.ts dynamoTally): add 1 to each named counter, return the whole row.
 * Writes are queued, so two requests at once both count. A file that is missing or unreadable
 * reads as empty (and is replaced on the next write); delete it to start the counts again.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { KEY, type TallyStore } from "../src/current-codle-stats.ts";

type Rows = Record<string, Record<string, number>>;

/** frame-data/api/dev/current-codle-stats.local, relative to frame-data/ (git-ignored by frame-data/.gitignore's *.local). */
export const TALLY_FILE = "api/dev/current-codle-stats.local";

async function readRows(file: string): Promise<Rows> {
  try {
    const rows: unknown = JSON.parse(await readFile(file, "utf8"));
    return typeof rows === "object" && rows !== null && !Array.isArray(rows) ? (rows as Rows) : {};
  } catch {
    return {};
  }
}

export function fileTally(file: string): TallyStore {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    add(puzzle, counters) {
      const next = queue.then(async () => {
        const rows = await readRows(file);
        const row: Record<string, number> = { ...rows[puzzle], [KEY]: puzzle };
        for (const name of counters) {
          const value = row[name];
          row[name] = (value !== undefined && Number.isSafeInteger(value) ? value : 0) + 1;
        }
        rows[puzzle] = row;
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, `${JSON.stringify(rows, null, 2)}\n`);
        return row;
      });
      queue = next.catch(() => undefined);
      return next;
    },
    async get(puzzle) {
      await queue;
      return (await readRows(file))[puzzle];
    },
  };
}
