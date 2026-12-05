// The data middleware (vite.config.ts): the answer files and the valid guesses, read-only, and
// nothing else in the folder.
import * as fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ConfigEnv, Plugin, UserConfig } from 'vite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { dataMiddleware } from '../../vite.config.ts';

type DataMiddleware = ReturnType<typeof dataMiddleware>;

const PREFIX = '/current-codle/data/';
let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codle-'));
  fs.mkdirSync(path.join(dir, 'answers'));
  fs.writeFileSync(path.join(dir, 'answers', '17.json'), '{"number":17}');
  fs.writeFileSync(path.join(dir, 'guesses.json'), '{"Akiha_Tohno":{}}');
  fs.writeFileSync(path.join(dir, 'queue.json'), '{"answers":[]}');
  fs.writeFileSync(path.join(dir, 'answers', 'notes.json'), '{"secret":true}');
  fs.writeFileSync(path.join(path.dirname(dir), 'codle-outside.json'), '{"secret":true}');
});
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(path.join(path.dirname(dir), 'codle-outside.json'), { force: true });
});

interface Reply {
  status: number;
  headers: Record<string, string>;
  body: string;
  /** The request was passed on: not this middleware's. */
  next: boolean;
}

function request(method: string, url: string, folder = dir): Promise<Reply> {
  return new Promise((resolve) => {
    const reply: Reply = { status: 0, headers: {}, body: '', next: false };
    const res = {
      set statusCode(code: number) {
        reply.status = code;
      },
      setHeader: (name: string, value: string) => void (reply.headers[name] = value),
      end: (body?: Buffer) => {
        reply.body = body?.toString('utf8') ?? '';
        resolve(reply);
      },
    };
    dataMiddleware(folder, PREFIX)({ method, url } as IncomingMessage, res as unknown as ServerResponse, () => {
      reply.next = true;
      resolve(reply);
    });
  });
}

describe('the data middleware', () => {
  it("serves a puzzle's answer file and the valid guesses, as JSON, uncached", async () => {
    const answer = await request('GET', `${PREFIX}answers/17.json`);
    expect(answer.status).toBe(200);
    expect(answer.body).toBe('{"number":17}');
    expect(answer.headers['Content-Type']).toBe('application/json; charset=utf-8');
    expect(answer.headers['Cache-Control']).toBe('no-store');
    expect((await request('GET', `${PREFIX}guesses.json`)).body).toBe('{"Akiha_Tohno":{}}');
    expect((await request('GET', `${PREFIX}answers/17.json?t=1`)).status).toBe(200);
  });

  it('reads the file on every request, so a rebuilt folder shows on reload', async () => {
    fs.writeFileSync(path.join(dir, 'answers', '3.json'), '1');
    expect((await request('GET', `${PREFIX}answers/3.json`)).body).toBe('1');
    fs.writeFileSync(path.join(dir, 'answers', '3.json'), '2');
    expect((await request('GET', `${PREFIX}answers/3.json`)).body).toBe('2');
  });

  it("answers 404 for an answer that isn't there", async () => {
    const reply = await request('GET', `${PREFIX}answers/18.json`);
    expect(reply.status).toBe(404);
    expect(reply.body).toBe('');
  });

  it('answers 404 for anything else under the folder: the record, other files, other folders, other shapes of number', async () => {
    for (const url of [
      PREFIX,
      `${PREFIX}queue.json`,
      `${PREFIX}queue.json?raw`,
      `${PREFIX}queue.json`,
      `${PREFIX}answers/`,
      `${PREFIX}answers/notes.json`,
      `${PREFIX}answers/017.json`,
      `${PREFIX}answers/0.json`,
      `${PREFIX}answers/-1.json`,
      `${PREFIX}answers/1e3.json`,
      `${PREFIX}answers/1234567.json`,
      `${PREFIX}answers/17.json/`,
      `${PREFIX}answers/../queue.json`,
      `${PREFIX}answers/..%2Fqueue.json`,
      `${PREFIX}../codle-outside.json`,
      `${PREFIX}..%2F..%2Fcodle-outside.json`,
      `${PREFIX}guesses.json%00`,
    ]) {
      const reply = await request('GET', url);
      expect(reply.next, url).toBe(false);
      expect(reply.status, url).toBe(404);
      expect(reply.body, url).toBe('');
    }
  });

  it('answers 404 for everything under the folder when CODLE_DATA is unset, never reading from the working folder', async () => {
    const cwd = process.cwd();
    process.chdir(dir); // a folder holding guesses.json and answers/17.json
    try {
      for (const url of [`${PREFIX}guesses.json`, `${PREFIX}answers/17.json`, `${PREFIX}queue.json`]) {
        const reply = await request('GET', url, '');
        expect(reply.next, url).toBe(false);
        expect(reply.status, url).toBe(404);
        expect(reply.body, url).toBe('');
      }
    } finally {
      process.chdir(cwd);
    }
  });

  it("is on the dev server with CODLE_DATA unset, so a folder at current-codle/data/ isn't served as the server's own files", async () => {
    vi.stubEnv('CODLE_DATA', '');
    try {
      const config = (await import('../../vite.config.ts')).default as (env: ConfigEnv) => UserConfig;
      const plugin = (config({ command: 'serve', mode: 'development' }).plugins ?? []).flat().find((p) => p && 'name' in p && p.name === 'current-codle-dev-data') as Plugin;
      const used: DataMiddleware[] = [];
      (plugin.configureServer as (server: unknown) => void)({ config: { base: '/' }, middlewares: { use: (m: DataMiddleware) => used.push(m) } });
      expect(used).toHaveLength(1);
      const reply = await new Promise<{ status: number; next: boolean }>((resolve) => {
        const res = { statusCode: 0, setHeader: () => undefined, end() { resolve({ status: this.statusCode, next: false }); } };
        used[0]({ method: 'GET', url: '/data/guesses.json' } as IncomingMessage, res as unknown as ServerResponse, () => resolve({ status: 0, next: true }));
      });
      expect(reply).toEqual({ status: 404, next: false });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('passes on every URL outside the folder', async () => {
    for (const url of ['/', '/current-codle/', '/current-codle/data', '/data/answers/17.json', '/current-codle/queue.json']) {
      const reply = await request('GET', url);
      expect(reply.next, url).toBe(true);
      expect(reply.body, url).toBe('');
    }
  });

  it('only answers GET, and writes nothing', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) {
      const reply = await request(method, `${PREFIX}answers/17.json`);
      expect(reply.status, method).toBe(405);
      expect(reply.headers.Allow).toBe('GET');
    }
    expect(fs.readFileSync(path.join(dir, 'answers', '17.json'), 'utf8')).toBe('{"number":17}');
  });
});
