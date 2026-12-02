/**
 * The offline source, served in Scan-sized pages so local runs go through the same
 * pagination as DynamoDB:
 *   fixtureScan  every *.json file under a directory, one item each (frame data: the
 *                scraper repo's data/, which mirrors the table minus content_hash)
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

/** `load` runs on every first-page call, so edits show up on reload. */
function paged(load: () => Promise<RawItem[]>, pageSize: number): ScanFn {
  let items: RawItem[] = [];
  return async (startKey) => {
    if (!startKey) items = await load();
    const offset = startKey ? Number(startKey.offset) : 0;
    const next = offset + pageSize;
    return { items: items.slice(offset, next), lastKey: next < items.length ? { offset: next } : undefined };
  };
}

export function fixtureScan(dir: string, pageSize = 25): ScanFn {
  return paged(async () => {
    const files = await jsonFiles(dir);
    if (files.length === 0) throw new Error(`no .json files under ${dir}`);
    return Promise.all(
      files.map(async (file) => {
        try {
          return JSON.parse(await readFile(file, "utf8")) as RawItem;
        } catch (error) {
          throw new Error(`${relative(dir, file)}: ${(error as Error).message}`);
        }
      }),
    );
  }, pageSize);
}
