import { defineConfig } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';

// Dev-only data middleware (doc §Data source; S1 rulings 5, 14–17).
// Phase A stub: the named export exists so test/unit/middleware.test.ts resolves;
// registration (apply: 'serve', loadEnv) is added in implementation.

export type DataMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: (err?: unknown) => void,
) => void;

/** Serves top-level files of `root` at /__data/<name> and a generated /__data/index.json. */
export function dataMiddleware(_root: string): DataMiddleware {
  throw new Error('not implemented: dataMiddleware');
}

export default defineConfig({});
