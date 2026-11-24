/**
 * The offline source: every *.json file under a directory (the scraper repo's
 * data/ by default, which mirrors the table minus content_hash), served in
 * Scan-sized pages so local runs go through the same pagination as DynamoDB.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import type { RawItem, ScanFn } from "./items.ts";

async function jsonFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

/** Reads the directory on every first-page call, so edits show up on reload. */
export function fixtureScan(dir: string, pageSize = 25): ScanFn {
  let items: RawItem[] = [];
  return async (startKey) => {
    if (!startKey) {
      const files = await jsonFiles(dir);
      if (files.length === 0) throw new Error(`no .json files under ${dir}`);
      items = await Promise.all(
        files.map(async (file) => {
          try {
            return JSON.parse(await readFile(file, "utf8")) as RawItem;
          } catch (error) {
            throw new Error(`${relative(dir, file)}: ${(error as Error).message}`);
          }
        }),
      );
    }
    const offset = startKey ? Number(startKey.offset) : 0;
    const next = offset + pageSize;
    return { items: items.slice(offset, next), lastKey: next < items.length ? { offset: next } : undefined };
  };
}
