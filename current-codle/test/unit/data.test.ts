import { afterEach, describe, expect, it, vi } from 'vitest';
import { dataUrl, isAnswer, isMoveNames, loadAnswer, loadGuesses } from '../../src/data.ts';
import { answerFor, names } from '../helpers/fixture.ts';

describe('where the page fetches its data', () => {
  it("is the data folder under the page's base", () => {
    expect(dataUrl({ BASE_URL: '/current-codle/' })).toBe('/current-codle/data');
    expect(dataUrl({ BASE_URL: '/current-codle' })).toBe('/current-codle/data');
    expect(dataUrl({ BASE_URL: '/' })).toBe('/data');
  });

  it('is VITE_CODLE_DATA_URL when the build set one', () => {
    expect(dataUrl({ BASE_URL: '/current-codle/', VITE_CODLE_DATA_URL: ' https://example.com/codle/ ' })).toBe('https://example.com/codle');
    expect(dataUrl({ BASE_URL: '/current-codle/', VITE_CODLE_DATA_URL: '  ' })).toBe('/current-codle/data');
  });
});

describe('an answer file, checked before the game runs on it', () => {
  const answer = answerFor('akiha:half:214A', 17);

  it('takes a file with a number, its moves, the still and the view', () => {
    expect(isAnswer(answer)).toBe(true);
    expect(isAnswer(answerFor('ryougi:crescent:236A/B~236X'))).toBe(true);
  });

  it('refuses anything else', () => {
    const move = answer.moves[0];
    for (const bad of [
      null,
      'x',
      [],
      {},
      { ...answer, number: 0 },
      { ...answer, number: 1.5 },
      { ...answer, number: '17' },
      { ...answer, moves: [] },
      { ...answer, moves: [{ ...move, moon: 'new' }] },
      { ...answer, moves: [{ ...move, input: '' }] },
      { ...answer, moves: [{ ...move, alts: [1] }] },
      { ...answer, moves: [{ ...move, image: undefined }] },
      { ...answer, boxes: [[25, 1, 2, 3]] },
      { ...answer, boxes: [[25, 1, 2, 3, 'x']] },
      { ...answer, view: { x1: 0, y1: 0, x2: 10 } },
      { ...answer, view: null },
    ])
      expect(isAnswer(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe('the valid guesses, checked before the game runs on them', () => {
  it('takes move names by character and moon', () => {
    expect(isMoveNames(names)).toBe(true);
  });

  it('refuses anything else', () => {
    for (const bad of [null, 'x', [], {}, { Akiha_Tohno: null }, { Akiha_Tohno: { new: [['5A']] } }, { Akiha_Tohno: { crescent: ['5A'] } }, { Akiha_Tohno: { crescent: [[]] } }, { Akiha_Tohno: { crescent: [[5]] } }])
      expect(isMoveNames(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe("loading the day's files", () => {
  afterEach(() => vi.unstubAllGlobals());
  const asked: string[] = [];
  const answerWith = (response: () => Response | Error) =>
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(url);
      const r = response();
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    });

  it("fetches the puzzle number's own answer file, and nothing else", async () => {
    asked.length = 0;
    answerWith(() => Response.json(answerFor('akiha:half:214A', 17)));
    expect(await loadAnswer('/current-codle/data', 17)).toEqual(answerFor('akiha:half:214A', 17));
    expect(asked).toEqual(['/current-codle/data/answers/17.json']);
  });

  it('fetches the valid guesses', async () => {
    asked.length = 0;
    answerWith(() => Response.json(names));
    expect(await loadGuesses('/current-codle/data')).toEqual(names);
    expect(asked).toEqual(['/current-codle/data/guesses.json']);
  });

  it("refuses an answer file that is another puzzle's", async () => {
    answerWith(() => Response.json(answerFor('akiha:half:214A', 16)));
    await expect(loadAnswer('/d', 17)).rejects.toThrow("/d/answers/17.json isn't answer #17 this page can read");
  });

  it('says so when the file is missing', async () => {
    answerWith(() => new Response('Not Found', { status: 404 }));
    await expect(loadAnswer('/d', 17)).rejects.toThrow('answer #17 is missing: /d/answers/17.json (HTTP 404)');
    await expect(loadGuesses('/d')).rejects.toThrow('the list of valid guesses is missing: /d/guesses.json (HTTP 404)');
  });

  it("says so when the reply isn't the file (the site answers a missing file with the home page, 200)", async () => {
    answerWith(() => new Response('<!doctype html><title>Home</title>', { status: 200, headers: { 'Content-Type': 'text/html' } }));
    await expect(loadAnswer('/d', 17)).rejects.toThrow("isn't answer #17 this page can read");
    await expect(loadGuesses('/d')).rejects.toThrow("/d/guesses.json isn't the list of valid guesses this page can read");
  });

  it("says so when the request doesn't get through", async () => {
    answerWith(() => new TypeError('Failed to fetch'));
    await expect(loadAnswer('/d', 17)).rejects.toThrow("couldn't reach /d/answers/17.json");
  });
});
