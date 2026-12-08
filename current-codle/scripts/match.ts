// For every move of every character and moon in the frame data, finds the frame of the game's box
// data whose boxes match the boxes drawn on the move's frame data image; builds the move data the
// game is built from; and writes a report page per character and moon, with an index.
//
//   npm run match      (node scripts/match.ts; Node 22.18 or later)
//
// Reads, only ever reads, the game's extracted files (MBAACC_DATA), the scraper's frame data
// (CODLE_FRAME_DATA) and the images `npm run match:images` downloaded (match-report/images/). Makes
// no request: an image not downloaded is reported as such. Writes only, all git-ignored:
//
// - the move data (CODLE_MOVE_DATA in .env.local), which `npm run answers` reads, and beside it
//   `<name>-omitted.json`, the record of every move that is never an answer and why;
// - match-report/: index.html, one page per character and moon, and omitted.html.
//
// A setting that is missing or wrong stops it before anything is read; a ruling that doesn't hold
// (scripts/omitted-by-ruling.ts) stops it before anything is written.
//
// How a match is found: scripts/image-boxes.ts reads the borders, scripts/frame-match.ts places
// and scores frames. This file decides which frames are tried, runs the match twice (once to
// measure which slot each colour shows, once with that measured rule), and counts and shows the
// results.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { characterName } from '../src/bot.ts';
import { MOONS, type Moon, type SlotBox } from '../src/data.ts';
import { BACKGROUND, isAttack, slotRgb } from '../src/stage.ts';
import { dataDir, folderSetting, isFolder, omittedFile, outputSetting } from './folder.ts';
import { colouredBoxes, DOUBT_MISFIT, NEAR_OTHER, readInScheme, ruleFrom, SCHEMES, shownAs, STRAY_LIMIT, TOLERANCE, type Candidate, type Drawing, type Fit, type GameBox, type Shown, type SlotRule } from './frame-match.ts';
import { basesOf, TEAMS } from './game-bases.ts';
import { frameDataFiles, gameFolder, manifestName, type FrameDataEntry, type FrameSprite, type MoonSprites } from './game-files.ts';
import { LOOSE_RULES, looseSprite, parseCommands, patternFrame, picturePlace, type CommandLine, type HeldImage, type LoosePick, type LooseRule, type ScoredFrame } from './loose-sprites.ts';
import { canBeAnswer, entriesOf, isMatchedKind, kindsOf, matchImage, MATCHED, nameable, PIECES, reasonOf, REASONS, rulingProblems, shownBoxes, type ImageResult, type Kind, type NoImage, type Read, type Reason } from './match-rules.ts';
import { comparedBoxes, FRAME_DATA_MOONS, isMoveData, lookAlikes, moveNamesOf, pathOf, wikiUrl, withSprite, type FrameDataFile, type FrameDataMove, type MoonFiles, type MoveData, type MoveSprite, type SourceMove } from './moves.ts';
import { OMITTED_BY_RULING } from './omitted-by-ruling.ts';
import { cutOut, gridScale } from './image-scale.ts';
import { decodePng } from './png.ts';
import { extendQueue, groupsOf } from './queue.ts';
import { imageFile, imagePath, IMAGES, originalUrl, REPORT } from './wiki-images.ts';
import { encodePng } from '../../situation-tool/scripts/png.ts';

const say = (s = '') => process.stdout.write(`${s}\n`);

// ---------------------------------------------------------------------------
// Settings: checked before anything is read or written
// ---------------------------------------------------------------------------

function settings(): { game: string; frameData: string; out: string } {
  const game = folderSetting('MBAACC_DATA', "the game's extracted data folder (the sprite viewer's MBAACC_DATA)", []);
  const frameData = folderSetting('CODLE_FRAME_DATA', "the frame data scraper's data folder", []);
  const keepOut = [
    { name: 'MBAACC_DATA', dir: game, why: 'which is only ever read' },
    { name: 'CODLE_FRAME_DATA', dir: frameData, why: 'which is only ever read' },
  ];
  // The data folder is served to players; the move data holds every move's boxes, so it never goes there.
  const served = dataDir();
  if (served && isFolder(served)) keepOut.push({ name: 'CODLE_DATA', dir: fs.realpathSync(served), why: 'which is served to players' });
  return { game, frameData, out: outputSetting('CODLE_MOVE_DATA', 'the move data file to write', keepOut) };
}

let setting: ReturnType<typeof settings>;
try {
  setting = settings();
} catch (error) {
  process.stderr.write(`${(error as Error).message}\nNothing was written.\n`);
  process.exit(1);
}
const { game, frameData, out } = setting;
const folder = gameFolder(game);

// ---------------------------------------------------------------------------
// The frame data files, and which game files each is
// ---------------------------------------------------------------------------

/** One frame data file: one character in one moon, with the game file bases its frames are searched in. */
interface Sheet {
  /** `<scraper folder>-<moon>`: its report page's name. */
  key: string;
  where: string;
  fd: FrameDataFile;
  moon: Moon;
  character: string;
  /** The bases searched (the first names the moves); empty when nothing places the character. */
  bases: string[];
  /** Bases whose moon file the game data doesn't have. */
  missing: string[];
}

const sheets: Sheet[] = frameDataFiles(frameData).map(({ where, fd }: FrameDataEntry) => {
  const moon = FRAME_DATA_MOONS[fd.moon];
  if (!moon) {
    process.stderr.write(`${where}: unknown moon ${fd.moon}\nNothing was written.\n`);
    process.exit(1);
  }
  const all = basesOf(fd.character_name);
  const bases = all.filter((b) => folder.has(manifestName(b, moon)));
  return { key: `${where.split('/')[0]}-${moon}`, where, fd, moon, character: fd.character_name, bases, missing: all.filter((b) => !bases.includes(b)) };
});

// ---------------------------------------------------------------------------
// The game's frames
// ---------------------------------------------------------------------------

/** A frame of a game file: which base, pattern and frame, all its boxes, and whether a player can see it. */
interface GameFrame {
  base: string;
  pattern: number;
  frame: number;
  boxes: [number, GameBox][];
  seen: boolean;
}
interface GameCandidate extends Candidate {
  base: string;
  raw: [number, GameBox][];
}
type GameFit = Fit & { candidate: GameCandidate };

/**
 * Every frame of one base's file in one moon. A player can SEE a frame when it lasts at least one
 * tick and it is on its pattern's path from frame 0 in file order (scripts/moves.ts pathOf: frame
 * 0, 1, 2… until a frame that neither continues nor loops). A frame reached only by a jump from
 * elsewhere, a branch, or a held button counts as not seen: the definition is narrow on purpose,
 * so a frame it calls seen is one the game shows.
 */
const framesCache = new Map<string, GameFrame[]>();
function framesOf(base: string, moon: Moon): GameFrame[] {
  const k = `${base}:${moon}`;
  let hit = framesCache.get(k);
  if (!hit) {
    const files = folder.loadMoon(base, moon);
    const frames: GameFrame[] = [];
    for (const [pattern, list] of files.frames) {
      const played = new Set(pathOf(files, pattern));
      list.forEach((f, frame) => {
        if (f.boxes.size) frames.push({ base, pattern, frame, boxes: [...f.boxes], seen: played.has(frame) && (f.duration ?? 0) > 0 });
      });
    }
    framesCache.set(k, (hit = frames));
  }
  return hit;
}

const candidatesOf = (frames: readonly GameFrame[], rule: SlotRule): GameCandidate[] =>
  frames.flatMap((f) => {
    const boxes = colouredBoxes(f.boxes, rule);
    return boxes.length ? [{ pattern: f.pattern, frame: f.frame, base: f.base, seen: f.seen, boxes, raw: f.boxes }] : [];
  });

// ---------------------------------------------------------------------------
// The images
// ---------------------------------------------------------------------------

interface ImageRef {
  url: string | null;
  file: string | null;
  problem: NoImage | null;
}
function imageOf(image: string | undefined): ImageRef {
  const address = wikiUrl(image);
  if (!address) return { url: null, file: null, problem: 'no image' };
  const url = originalUrl(address);
  const file = imageFile(url);
  if (!file) return { url, file: null, problem: 'not a wiki PNG' };
  if (!fs.existsSync(imagePath(IMAGES, file))) return { url, file, problem: 'not downloaded' };
  return { url, file, problem: null };
}

const readCache = new Map<string, Read | null>();
/** Each cut-out image's scale as its own pixels say it (scripts/image-scale.ts), by file; null when they don't, and for an image that isn't a cut-out. */
const gridOf = new Map<string, number | null>();
/** An image's borders in its colour scheme (readInScheme), read once per character folder; null when it doesn't decode. */
function readImage(file: string): Read | null {
  if (!readCache.has(file)) {
    try {
      const img = decodePng(fs.readFileSync(imagePath(IMAGES, file)));
      if (!gridOf.has(file)) gridOf.set(file, cutOut(img) ? gridScale(img) : null);
      readCache.set(file, { width: img.width, height: img.height, ...readInScheme(img) });
    } catch {
      readCache.set(file, null);
    }
  }
  return readCache.get(file)!;
}

// ---------------------------------------------------------------------------
// One image against one character's frames
// ---------------------------------------------------------------------------

/**
 * One move: its id, its own frame data entry (its input, names and image, from the start of the
 * match to what is written), its image, and what became of it (scripts/match-rules.ts).
 */
interface MoveResult {
  sheet: Sheet;
  id: string;
  entry: FrameDataMove;
  image: ImageRef;
  result: ImageResult<GameFit> | null;
  kind: Kind;
}

/**
 * Every move of every sheet matched under `rules` (one per scheme); `full`: also try pieces, and the
 * frames drawn one pixel in (match-rules.ts matchImage). `each` sees each sheet's results as they come.
 */
function matchAll(rules: readonly SlotRule[], full: boolean, each: (sheet: Sheet, moves: MoveResult[]) => void): void {
  let folderNow = '';
  const used = new Map<string, number>();
  for (const sheet of sheets) {
    const f = sheet.where.split('/')[0];
    if (f !== folderNow) {
      readCache.clear();
      framesCache.clear();
      folderNow = f;
    }
    const candidates = rules.map((rule) => sheet.bases.flatMap((b) => candidatesOf(framesOf(b, sheet.moon), rule)));
    const byFile = new Map<string, ImageResult<GameFit> | null>();
    // A team's moves take its first base (`<base>:<moon>:<input>`); a sheet nothing places, its folder.
    const prefix = `${sheet.bases[0] ?? f}:${sheet.moon}`;
    const moves = entriesOf(prefix, sheet.fd.moves, used).map(({ id, entry }): MoveResult => {
      const image = imageOf(entry.image);
      if (image.problem) return { sheet, id, entry, image, result: null, kind: image.problem };
      if (!sheet.bases.length) return { sheet, id, entry, image, result: null, kind: 'not placed' };
      if (!byFile.has(image.file!)) {
        const read = readImage(image.file!);
        byFile.set(image.file!, read && matchImage<GameFit>(read, candidates[read.scheme], rules[read.scheme], full, full));
      }
      const result = byFile.get(image.file!)!;
      return result ? { sheet, id, entry, image, result, kind: result.kind } : { sheet, id, entry, image: { ...image, problem: 'unreadable' }, result: null, kind: 'unreadable' };
    });
    each(sheet, moves);
  }
}

// ---------------------------------------------------------------------------
// Pass 1: measure which colour each slot's boxes show, scheme by scheme, on images drawn on the lines
// ---------------------------------------------------------------------------

const started = Date.now();
/** Per scheme: slot → what its boxes showed on the images their frame matched → how many boxes. */
const tallies = SCHEMES.map(() => new Map<number, Map<Shown, number>>());
/** Per scheme: images the first pass matched. */
const pass1Matched = SCHEMES.map(() => 0);
/** Which game bases matched each team's images, by base: how many images. */
const teamHits = new Map<string, Map<string, number>>();
matchAll(
  SCHEMES.map((s) => s.first),
  false,
  (sheet, moves) => {
    const done = new Set<string>();
    for (const m of moves) {
      if (!m.result?.pick || m.kind === 'in doubt' || done.has(m.image.file!)) continue;
      done.add(m.image.file!);
      const { pick, borders, scheme } = m.result;
      pass1Matched[scheme]++;
      const tally = tallies[scheme];
      for (const [slot, box] of pick.candidate.raw) {
        const shown = shownAs(borders, box, pick.place);
        if (shown === null) continue;
        const t = tally.get(slot) ?? new Map<Shown, number>();
        t.set(shown, (t.get(shown) ?? 0) + 1);
        tally.set(slot, t);
      }
      if (TEAMS[sheet.character]) {
        const hits = teamHits.get(sheet.character) ?? new Map<string, number>();
        for (const b of new Set(m.result.matching.map((f) => f.candidate.base))) hits.set(b, (hits.get(b) ?? 0) + 1);
        teamHits.set(sheet.character, hits);
      }
    }
  },
);
const measured = SCHEMES.map((s, i) => ruleFrom(tallies[i], s.first));
const rules = measured.map((m) => m.rule);
const pass1Seconds = Math.round((Date.now() - started) / 1000);

// ---------------------------------------------------------------------------
// Pass 2: match with the measured rules
// ---------------------------------------------------------------------------

const results: MoveResult[] = [];
matchAll(rules, true, (_sheet, moves) => results.push(...moves));
const seconds = Math.round((Date.now() - started) / 1000);

// ---------------------------------------------------------------------------
// A frame for the situation tool, for each move that matched none (scripts/loose-sprites.ts)
// ---------------------------------------------------------------------------

const isMatched = (m: MoveResult) => isMatchedKind(m.kind);

/** One base's frames, sprites and command file in one moon, for the loose rules and the check pages. */
interface MoonGame {
  files: MoonFiles;
  sprites: MoonSprites;
  commands: CommandLine[];
}
const gameCache = new Map<string, MoonGame | null>();
function gameOf(base: string, moon: Moon): MoonGame | null {
  const k = `${base}:${moon}`;
  if (!gameCache.has(k)) {
    const sprites = folder.loadSprites(base, moon);
    gameCache.set(k, sprites && { files: folder.loadMoon(base, moon), sprites, commands: parseCommands(folder.commandFile(base, moon)) });
  }
  return gameCache.get(k)!;
}
const spriteOf = (f: GameFit): MoveSprite => ({ base: f.candidate.base, pattern: f.candidate.pattern, frame: f.candidate.frame });
const scored = (f: GameFit | null): ScoredFrame | null => f && { ...spriteOf(f), seen: f.candidate.seen, boxes: f.candidate.raw, misfit: f.misfit, place: f.place };
/** What the matcher held for a move's image; null when the image couldn't be read. */
const heldOf = (m: MoveResult): HeldImage | null => {
  const res = m.result;
  return res && { kind: m.kind, width: res.width, height: res.height, grid: gridOf.get(m.image.file ?? '') ?? null, pick: scored(res.pick), matching: res.matching.map((x) => scored(x)!), best: scored(res.best), parts: res.parts.map((x) => scored(x)!) };
};
const inputKey = (m: MoveResult) => `${m.sheet.character}\n${m.entry.input}`;
/** Exact matches by character and input: the move and its frame. */
const exactByInput = new Map<string, { m: MoveResult; at: MoveSprite }[]>();
for (const m of results) if (isMatched(m)) exactByInput.set(inputKey(m), [...(exactByInput.get(inputKey(m)) ?? []), { m, at: spriteOf(m.result!.pick!) }]);

/** The loose rules' frame for each move that matched none and was given one. */
const loose = new Map<MoveResult, LoosePick>();
let looseFolder = '';
for (const m of results) {
  if (isMatched(m) || !m.sheet.bases.length) continue;
  const f = m.sheet.where.split('/')[0];
  if (f !== looseFolder) {
    gameCache.clear();
    looseFolder = f;
  }
  const { moon } = m.sheet;
  const exact = exactByInput.get(inputKey(m)) ?? [];
  const pick = looseSprite({
    base: m.sheet.bases[0],
    input: m.entry.input,
    image: heldOf(m),
    exactPatterns: exact.map((e) => e.at.pattern),
    commands: gameOf(m.sheet.bases[0], moon)?.commands ?? [],
    frameOf: (base, pattern) => {
      const g = gameOf(base, moon);
      const frames = g?.files.frames.get(pattern);
      return g && frames ? patternFrame(pathOf(g.files, pattern), (i) => frames[i].boxes, (i) => g.sprites.draws(pattern, i)) : null;
    },
    draws: (at) => !!gameOf(at.base, moon)?.sprites.draws(at.pattern, at.frame),
    attacks: (at) => [...(gameOf(at.base, moon)?.files.frames.get(at.pattern)?.[at.frame]?.boxes.keys() ?? [])].some(isAttack),
    otherMoons: exact.filter((e) => e.m.sheet.moon !== moon).sort((a, b) => MOONS.indexOf(a.m.sheet.moon) - MOONS.indexOf(b.m.sheet.moon)).map((e) => e.at),
  });
  if (pick) loose.set(m, pick);
}
gameCache.clear();

// ---------------------------------------------------------------------------
// The move data
// ---------------------------------------------------------------------------

const ruleOf = (m: MoveResult) => rules[m.result!.scheme];
const undrawnSlots = (f: GameFit, rule: SlotRule): number[] => [...new Set(f.candidate.raw.map(([s]) => s).filter((s) => !rule.colours.has(s)))].sort((a, b) => a - b);
const boxesKey = (b: readonly SlotBox[]) => JSON.stringify([...b].map((x) => x.join()).sort());

const twiceNamed = results.map((m) => m.id).filter((id) => /#\d+$/.test(id));

const stills = results.map((m) => {
  const boxes = isMatched(m) ? shownBoxes(m.result!.pick!.candidate.raw, ruleOf(m)) : [];
  return { m, id: m.id, boxes, compared: comparedBoxes(boxes), kinds: kindsOf(boxes) };
});
const moveNames = moveNamesOf(sheets.map((s) => ({ where: s.where, fd: s.fd })));
const canName = (character: string, moon: Moon, names: readonly string[]) => nameable(moveNames, character, moon, names);
/** A move's own names, from its own entry: the ones it was matched against. */
const namesOf = (m: MoveResult) => [m.entry.input, ...(m.entry.alts ?? [])];
const nameableMove = (m: MoveResult) => canName(m.sheet.character, m.sheet.moon, namesOf(m));
/** These moves are never an answer (scripts/omitted-by-ruling.ts). */
const ruled = new Set(OMITTED_BY_RULING.map((r) => r.id));
const moveData: MoveData = {
  moves: stills.map(({ m, id, boxes, kinds }): SourceMove => {
    const { input, alts = [], image } = m.entry;
    const answerable = canBeAnswer(m.kind, kinds, nameableMove(m)) && !ruled.has(id);
    const pick = isMatched(m) ? spriteOf(m.result!.pick!) : loose.get(m)?.sprite;
    const held = heldOf(m);
    return withSprite({ id, character: m.sheet.character, moon: m.sheet.moon, input, alts, answerable, image: wikiUrl(image), boxes }, pick, (held && picturePlace(held)) ?? undefined);
  }),
  lookAlikes: lookAlikes(stills.filter((s) => isMatched(s.m))),
  moveNames,
};
if (!isMoveData(moveData)) {
  process.stderr.write('The move data built does not read as move data; nothing was written.\n');
  process.exit(1);
}
const answerIds = new Set(moveData.moves.filter((m) => m.answerable).map((m) => m.id));
const problems = rulingProblems(
  stills.map((s) => ({ id: s.id, matched: isMatched(s.m), answer: answerIds.has(s.id), boxes: s.boxes })),
  [...ruled],
);
if (problems.length) {
  process.stderr.write(`The moves omitted by ruling (scripts/omitted-by-ruling.ts) don't hold:\n${problems.map((p) => `  ${p}\n`).join('')}Nothing was written.\n`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// The record of what is omitted: every move that can't be an answer, and why
// ---------------------------------------------------------------------------

interface Omitted {
  id: string;
  character: string;
  moon: Moon;
  input: string;
  image: string | null;
  reason: Reason;
  /** For an image that couldn't be read, why. */
  detail?: string;
}
const stillKinds = new Map(stills.map((s) => [s.m, s.kinds]));
const omissionOf = (m: MoveResult) => reasonOf(m.kind, stillKinds.get(m)!, nameableMove(m), ruled.has(m.id));
const omitted: Omitted[] = results
  .filter((m) => !answerIds.has(m.id))
  .map((m) => {
    const { reason, detail } = omissionOf(m);
    return { id: m.id, character: m.sheet.character, moon: m.sheet.moon, input: m.entry.input, image: m.image.url, reason, ...(detail ? { detail } : {}) };
  });
const omittedOut = omittedFile(out);
const byReason = REASONS.map((r) => [r, omitted.filter((o) => o.reason === r).length] as const);

const moveDataJson = JSON.stringify(moveData);
fs.writeFileSync(out, moveDataJson);
fs.writeFileSync(omittedOut, `${JSON.stringify({ counts: Object.fromEntries(byReason), moves: omitted }, null, 1)}\n`);

// What the game becomes: in memory only; `npm run answers` builds the data folder.
const groups = groupsOf(moveData);
const queue = extendQueue({ answers: [] }, moveData, 1);
const passDays = queue.answers.filter((a) => a.pass === 1).length;
const answers = moveData.moves.filter((m) => m.answerable);
const byId = new Map(moveData.moves.map((m) => [m.id, m]));
/** The check: every move that can be an answer can be named by a valid guess for its moon and character, as the bot reads one. */
const unguessable = answers.filter((m) => !canName(m.character, m.moon, [m.input, ...m.alts]));
/** Every omitted move stays in the valid guesses (the frame data's names, all of it); those no typed name reaches are listed. */
const omittedNotListed = omitted.filter((o) => !(moveData.moveNames[o.character]?.[o.moon] ?? []).some((n) => n[0] === o.input));
const omittedUnreachable = omitted.filter((o) => !canName(o.character, o.moon, [o.input, ...(byId.get(o.id)?.alts ?? [])]));

// ---------------------------------------------------------------------------
// Counts
// ---------------------------------------------------------------------------

const KINDS: Kind[] = ['one', 'held', 'patterns', 'in doubt', 'read in part', 'several frames', 'more frames than pieced', 'unexplained', 'different boxes fit', 'no whole box read', 'no border read', 'not placed', 'no image', 'not a wiki PNG', 'not downloaded', 'unreadable'];
const count = (ms: readonly MoveResult[], pred: (m: MoveResult) => boolean) => ms.filter(pred).length;
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const label = (f: GameFit, withBase = false) => `${withBase ? `${f.candidate.base} ` : ''}${f.candidate.pattern}/${f.candidate.frame}`;

/** Per sheet: moves, matched to one frame, tied, not matched, answers, answer groups. */
const rowOf = (sheet: Sheet) => {
  const ms = results.filter((m) => m.sheet === sheet);
  const sheetIds = new Set(ms.map((m) => m.id));
  return {
    moves: ms.length,
    one: count(ms, (m) => m.kind === 'one'),
    tied: count(ms, (m) => m.kind === 'held' || m.kind === 'patterns'),
    none: count(ms, (m) => !isMatched(m)),
    answers: answers.filter((m) => sheetIds.has(m.id)).length,
    groups: groups.filter((g) => g.some((id) => sheetIds.has(id))).length,
  };
};
const rows = new Map(sheets.map((s) => [s, rowOf(s)]));

/** Per frame data character (all moons): answers and groups. */
const characters = [...new Set(sheets.map((s) => s.character))];
const perCharacter = characters.map((c) => ({
  c,
  answers: answers.filter((m) => m.character === c).length,
  groups: groups.filter((g) => g.some((id) => byId.get(id)!.character === c)).length,
}));

// Ties: do the tied frames draw the same boxes at the same place relative to the character, not only the same shape?
const tiedMoves = results.filter((m) => m.kind === 'held' || m.kind === 'patterns');
const tiesMoved = tiedMoves.filter((m) => new Set(m.result!.matching.map((f) => boxesKey(shownBoxes(f.candidate.raw, ruleOf(m))))).size > 1);
const picksUnseen = results.filter((m) => isMatched(m) && !m.result!.pick!.candidate.seen);

// Boxes the frame holds that the image doesn't show: by slot, how many matched moves.
const undrawn = new Map<number, number>();
for (const m of results) if (isMatched(m)) for (const s of undrawnSlots(m.result!.pick!, ruleOf(m))) undrawn.set(s, (undrawn.get(s) ?? 0) + 1);

// Scale and scheme of what matched and what didn't.
const tallyOf = (pred: (m: MoveResult) => boolean, key: (m: MoveResult) => string | null) => {
  const t = new Map<string, number>();
  for (const m of results.filter(pred)) {
    const k = key(m);
    if (k !== null) t.set(k, (t.get(k) ?? 0) + 1);
  }
  return [...t].sort().map(([k, n]) => `${k}: ${n}`).join(', ');
};
const scaleOf = (m: MoveResult) => {
  const f = m.result?.pick ?? m.result?.best;
  return f ? `×${f.place.scale}` : null;
};
const schemeOf = (m: MoveResult) => (m.result ? SCHEMES[m.result.scheme].name : null);
const alphaOf = (m: MoveResult) => (m.result ? String(Math.round(m.result.borders.alpha * 255)) : null);

// ---------------------------------------------------------------------------
// The console summary
// ---------------------------------------------------------------------------

const matchedCount = count(results, isMatched);
say(`${sheets.length} frame data files, ${results.length} moves; ${seconds} s (pass 1 ${pass1Seconds} s)`);
say(`a frame matches when at most ${pct(TOLERANCE)} of the border disagrees; a match is in doubt above ${pct(DOUBT_MISFIT)}, or with a frame of other boxes within ${pct(NEAR_OTHER)}`);
say();
say(`MATCHED ${matchedCount} of ${results.length}: one frame ${count(results, (m) => m.kind === 'one')}, held ${count(results, (m) => m.kind === 'held')}, same boxes in several patterns ${count(results, (m) => m.kind === 'patterns')}`);
say(`matched with the attack boxes drawn one pixel in at the top and the right: ${count(results, (m) => isMatched(m) && m.result!.drawing === 'one pixel in')}`);
say(`can be an answer: ${answers.length} moves, in ${groups.length} answer groups; one pass lasts ${passDays} days`);
say(`omitted by ruling (scripts/omitted-by-ruling.ts): ${ruled.size}; no answer left shows the still of one of them`);
say(`characters with at least one answer: ${perCharacter.filter((c) => c.answers > 0).length} of ${characters.length}`);
say(`every answer can be named by a valid guess: ${unguessable.length ? `NO (${unguessable.map((m) => m.id).join(', ')})` : 'yes'}`);
say(`omitted: ${omitted.length}; answers + omitted = ${answers.length} + ${omitted.length} = ${answers.length + omitted.length}, moves in the frame data: ${sheets.reduce((n, s) => n + s.fd.moves.length, 0)}; every omitted move in the valid guesses: ${omittedNotListed.length ? `NO (${omittedNotListed.map((o) => o.id).join(', ')})` : 'yes'}`);
if (omittedUnreachable.length) say(`  omitted moves no typed name reaches, as the bot reads names: ${omittedUnreachable.map((o) => o.id).join(', ')}`);
for (const [r, n] of byReason) say(`  ${String(n).padStart(4)}  ${r}`);
say();
say('not matched, by kind:');
for (const k of KINDS.filter((k) => !MATCHED.includes(k))) {
  const ms = results.filter((m) => m.kind === k);
  if (ms.length) say(`  ${k.padEnd(22)} ${String(ms.length).padStart(4)}  e.g. ${ms.slice(0, 3).map((m) => `${m.sheet.key} ${m.entry.input}`).join('; ')}`);
}
say();
say('the colour each slot shows, per scheme, measured on the boxes of frames the first pass matched (boxes: what they showed):');
SCHEMES.forEach((scheme, i) => {
  say(`  scheme ${scheme.name} (first pass matched ${pass1Matched[i]} images):`);
  for (const [slot, seen] of [...tallies[i]].sort((a, b) => a[0] - b[0]))
    say(`    slot ${String(slot).padStart(2)} → ${rules[i].colours.get(slot) ?? 'not drawn'}${measured[i].unsettled.includes(slot) ? ' (UNSETTLED: kept as assumed)' : ''}   ${[...seen].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(', ')}`);
  const neverSeen = [...rules[i].colours.keys()].filter((s) => !tallies[i].has(s));
  if (neverSeen.length) say(`    slots with no box measured (ASSUMED as the first rule has them): ${neverSeen.join(', ')}`);
});
say();
say(`ties: ${tiedMoves.length} moves; tied frames drawing the same boxes at another place relative to the character: ${tiesMoved.length}; picks a player can't see (no seen frame among the tied): ${picksUnseen.length}`);
say(`boxes the matched frame holds and the image doesn't draw, by slot (matched moves): ${[...undrawn].sort((a, b) => a[0] - b[0]).map(([s, n]) => `${s}: ${n}`).join(', ') || 'none'}`);
say(`scale (image px per game px), matched: ${tallyOf(isMatched, scaleOf)}; not matched, best fit: ${tallyOf((m) => !isMatched(m), scaleOf)}`);
say(`scheme, matched: ${tallyOf(isMatched, schemeOf)}; not matched: ${tallyOf((m) => !isMatched(m), schemeOf)}`);
say(`fill alpha (of 255) measured on the image, matched: ${tallyOf(isMatched, alphaOf)}; not matched: ${tallyOf((m) => !isMatched(m), alphaOf)}`);
if (twiceNamed.length) say(`inputs listed twice in one file, given their own id: ${twiceNamed.join(', ')}`);
const inPart = results.filter((m) => m.kind === 'read in part');
say(`read only in part (another scheme's hurt or attack border, over ${STRAY_LIMIT} pixels): ${inPart.map((m) => `${m.id} (${m.result!.stray})`).join(', ') || 'none'}`);
const strayKept = [...new Map(results.filter((m) => m.result && m.kind !== 'read in part' && m.result.stray > 0).map((m) => [m.image.file, m.result!.stray])).values()].sort((a, b) => b - a);
say(`images read whole that hold some stray border: ${strayKept.length}, the most ${strayKept[0] ?? 0} pixels`);
say();
say('teams, images matched in each base searched (first pass):');
for (const [c, hits] of teamHits) say(`  ${c}: ${[...hits].map(([b, n]) => `${b} ${n}`).join(', ')}`);
const unplaced = sheets.filter((s) => !s.bases.length || s.missing.length);
if (unplaced.length) say(`not placed, or a base with no file for the moon: ${unplaced.map((s) => `${s.where} (${s.missing.join(', ') || 'no base'})`).join('; ')}`);
say();
say('per character and moon: moves, matched to one frame, tied, not matched, answers, answer groups');
for (const [s, r] of rows) say(`  ${s.key.padEnd(18)} ${String(r.moves).padStart(3)} ${String(r.one).padStart(3)} ${String(r.tied).padStart(3)} ${String(r.none).padStart(3)} ${String(r.answers).padStart(3)} ${String(r.groups).padStart(3)}`);
say();
say('per character (all moons): answers, answer groups');
for (const c of perCharacter) say(`  ${characterName(c.c).padEnd(12)} ${String(c.answers).padStart(4)} ${String(c.groups).padStart(4)}`);
say();
/** The moves a loose rule gave a frame. */
const byRule = (rule: LooseRule) => results.filter((m) => loose.get(m)?.rule === rule);
/** The moves left with no frame. */
const without = results.filter((m) => !isMatched(m) && !loose.has(m));
/** Why a move has no frame: what became of its image (its omitted reason), and no rule gave one. */
const reasonsWithout = () => {
  const t = new Map<string, number>();
  for (const m of without) t.set(omissionOf(m).reason, (t.get(omissionOf(m).reason) ?? 0) + 1);
  return [...t].sort((a, b) => b[1] - a[1]);
};
const withSpriteCount =moveData.moves.filter((m) => m.sprite).length;
say(`a game frame for the situation tool: ${withSpriteCount} of ${results.length} moves (matched ${matchedCount}, loose rules ${loose.size}), none ${results.length - withSpriteCount}`);
for (const r of LOOSE_RULES) say(`  ${r.padEnd(13)} ${String(byRule(r).length).padStart(4)}`);
say('  without a frame, by what became of the image:');
for (const [reason, n] of reasonsWithout()) say(`  ${String(n).padStart(4)}  ${reason}`);
say();
say(`wrote ${out}: ${moveData.moves.length} moves, ${Buffer.byteLength(moveDataJson)} B`);
say(`wrote ${omittedOut}: ${omitted.length} moves`);

// ---------------------------------------------------------------------------
// The report pages
// ---------------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const src = (file: string) => esc(`images/${file.split('/').map(encodeURIComponent).join('/')}`);

/** Boxes drawn as the game draws a still (src/stage.ts): boxes only, on its background, each set at the place the match found for it. */
function svg(drawings: readonly { boxes: readonly SlotBox[]; place: Fit['place'] }[], width: number, height: number): string {
  const rects = drawings.flatMap(({ boxes, place: { scale, dx, dy } }) =>
    boxes.map(([slot, x1, y1, x2, y2]) => {
      const rgb = slotRgb(slot);
      const [l, t] = [Math.min(x1, x2) * scale + dx, Math.min(y1, y2) * scale + dy];
      const [w, h] = [Math.abs(x2 - x1) * scale, Math.abs(y2 - y1) * scale];
      return `<rect x="${l + 0.5}" y="${t + 0.5}" width="${w}" height="${h}" fill="rgba(${rgb},0.3)" stroke="rgba(${rgb},0.6)"/>`;
    }),
  );
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${BACKGROUND}"/>${rects.join('')}</svg>`;
}

/** Which drawing a match, or a match in doubt, was judged in (frame-match.ts Drawing). */
const DRAWING_TEXT: Record<Drawing, string> = {
  'on the lines': 'judged with every box drawn on its own lines',
  'one pixel in': 'judged with the attack boxes drawn one pixel in at the top and the right; next: the closest frame with other boxes, or any frame drawn on the lines',
};

const KIND_TEXT: Record<Kind, string> = {
  one: 'one frame',
  held: 'the same boxes held over several frames of one pattern',
  patterns: 'the same boxes in several patterns',
  'in doubt': 'a match in doubt: near the line, or a frame with other boxes close behind',
  'several frames': 'no single frame; several frames drawn together account for it both ways',
  'more frames than pieced': `no single frame; the frames pieced together (up to ${PIECES}) all agree with it, and it shows at least one more box`,
  unexplained: 'no frame matches, and why is not established',
  'read in part': `the image draws hurt or attack boxes in two colour schemes (over ${STRAY_LIMIT} pixels of border in the second); read in one, it is read only in part`,
  'different boxes fit': 'frames with different boxes fit equally',
  'no whole box read': 'box border was read off the image, but no whole box',
  'no border read': 'no box border could be read off the image',
  'not placed': 'no game file is known for this character',
  'no image': 'the frame data names no image',
  'not a wiki PNG': 'the image is not a wiki PNG this reads',
  'not downloaded': 'the image was not downloaded',
  unreadable: "the image doesn't decode",
};

const STYLE = `
:root { color-scheme: light dark; --bg: #fff; --fg: #1a1a1a; --line: #ccc; --bad: #c0262d; --tie: #fff4d6; --fail: #fde4e4; }
@media (prefers-color-scheme: dark) { :root { --bg: #181818; --fg: #e8e8e8; --line: #444; --bad: #ff7a7a; --tie: #3a3220; --fail: #3d2224; } }
body { background: var(--bg); color: var(--fg); font: 14px/1.4 system-ui, sans-serif; margin: 16px; max-width: 1100px; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
th, td { border-top: 1px solid var(--line); padding: 6px; vertical-align: top; text-align: left; overflow-wrap: anywhere; }
tr.tie { background: var(--tie); }
tr.fail { background: var(--fail); }
.bad { color: var(--bad); }
.num { text-align: right; }
/* A picture and the boxes drawn for it have the same natural size and sit in columns of the same width, so both shrink alike and stay lined up. */
img, svg { display: block; max-width: 100%; height: auto; image-rendering: pixelated; }
col.move { width: 13%; } col.pic { width: 31%; } col.info { width: 25%; }
`;
const page = (title: string, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${STYLE}</style>
</head>
<body>
${body}
</body>
</html>
`;

const moonName = (moon: Moon) => `${moon[0].toUpperCase()}${moon.slice(1)}`;
const titleOf = (s: Sheet) => `${characterName(s.character)}, ${moonName(s.moon)}`;
const picture = (m: MoveResult) =>
  m.result ? `<img src="${src(m.image.file!)}" width="${m.result.width}" height="${m.result.height}" alt="">` : m.image.file && m.image.problem !== 'not downloaded' && m.image.problem !== 'unreadable' ? '' : m.image.url ? `<a href="${esc(m.image.url)}">${esc(m.image.url)}</a>` : '';

function sheetPage(sheet: Sheet): string {
  const ms = results.filter((m) => m.sheet === sheet);
  const r = rows.get(sheet)!;
  const many = sheet.bases.length > 1;
  const body = ms.map((m) => {
    const res = m.result;
    let drawn = '';
    let info: string;
    if (res?.pick && isMatched(m)) {
      const pick = res.pick;
      drawn = svg([{ boxes: shownBoxes(pick.candidate.raw, ruleOf(m)), place: pick.place }], res.width, res.height);
      const undrawnHere = undrawnSlots(pick, ruleOf(m));
      info = [
        `<b>${esc(pick.candidate.base)} pattern ${pick.candidate.pattern}, frame ${pick.candidate.frame}</b>${pick.candidate.seen ? '' : ' <span class="bad">(not a frame a player sees)</span>'}`,
        `misfit ${pct(pick.misfit)} (border pixels: agree ${pick.score.agree}, missing ${pick.score.missing}, extra ${pick.score.extra}, under another colour ${pick.score.hidden})${res.runnerUp ? `; next frame with other boxes ${pct(res.runnerUp.misfit)}` : ''}`,
        `${KIND_TEXT[m.kind]}${res.matching.length > 1 ? `: ${res.matching.slice(0, 12).map((f) => label(f, many)).join(', ')}${res.matching.length > 12 ? ` and ${res.matching.length - 12} more` : ''}` : ''}`,
        byId.get(m.id)?.answerable ? 'can be an answer' : `<span class="bad">never an answer: ${esc(omissionOf(m).reason)}</span>`,
        undrawnHere.length ? `frame also has slots the image doesn't draw: ${undrawnHere.join(', ')} (not drawn here)` : '',
        `colour scheme ${SCHEMES[res.scheme].name}`,
        DRAWING_TEXT[res.drawing],
      ].filter(Boolean).join('<br>');
    } else {
      info = [`<b class="bad">${esc(KIND_TEXT[m.kind])}</b>`, res?.best ? `closest: ${label(res.best, many)}, misfit ${pct(res.best.misfit)}, drawn ${res.drawing}` : ''].filter(Boolean).join('<br>');
      if (res?.pick && m.kind === 'in doubt') {
        drawn = svg([{ boxes: shownBoxes(res.pick.candidate.raw, rules[res.scheme]), place: res.pick.place }], res.width, res.height) + '<p class="bad">in doubt, not used</p>';
        info += `<br>${res.runnerUp ? `next frame with other boxes: ${label(res.runnerUp, many)}, misfit ${pct(res.runnerUp.misfit)}<br>` : ''}${DRAWING_TEXT[res.drawing]}`;
      }
      if (res?.parts.length) {
        drawn = svg(res.parts.map((p) => ({ boxes: shownBoxes(p.candidate.raw, rules[res.scheme]), place: p.place })), res.width, res.height) + '<p class="bad">pieces, not a match</p>';
        info += `<br>in pieces: ${res.parts.map((p) => label(p, many)).join(' + ')}; together they disagree with ${pct(res.together!.misfit)} of the border (missing ${res.together!.missing}, extra ${res.together!.extra})`;
      }
    }
    const cls = isMatched(m) ? (m.kind === 'patterns' ? 'tie' : '') : 'fail';
    return `<tr class="${cls}"><th>${esc(m.entry.input)}</th><td>${picture(m)}</td><td>${drawn}</td><td>${info}</td></tr>`;
  });
  return page(
    `${titleOf(sheet)} match`,
    `<p><a href="index.html">All characters</a> · <a href="omitted.html">Omitted</a></p>
<h1>${esc(titleOf(sheet))}</h1>
<p>${r.moves} moves: ${r.one} matched to one frame, ${r.tied} matched with ties (identical boxes), ${r.none} not matched; ${r.answers} can be answers, in ${r.groups} answer groups. Game files searched: ${esc(sheet.bases.join(', ') || 'none')}. A frame matches when at most ${pct(TOLERANCE)} of the box border disagrees. Each row: the frame data image; the matched frame's boxes as the game would draw them (only the slots the wiki draws), at the place the match found, so the two line up; the score. Yellow rows tie across patterns; red rows have no match.</p>
<table><colgroup><col class="move"><col class="pic"><col class="pic"><col class="info"></colgroup>
<tr><th>move</th><th>frame data image</th><th>matched boxes</th><th>score</th></tr>
${body.join('\n')}
</table>`,
  );
}

/** The Omitted page: every move that can't be an answer, by reason, then character and moon, each with its image. */
function omittedPage(): string {
  const resultOf = new Map(results.map((m) => [m.id, m]));
  const sections = REASONS.filter((r) => omitted.some((o) => o.reason === r)).map((reason) => {
    const these = omitted.filter((o) => o.reason === reason);
    const bySheet = sheets.flatMap((s) => {
      const here = these.filter((o) => resultOf.get(o.id)!.sheet === s);
      if (!here.length) return [];
      return [
        `<h3><a href="${esc(s.key)}.html">${esc(titleOf(s))}</a> (${here.length})</h3>
<table><colgroup><col class="move"><col class="pic"><col></colgroup>
${here.map((o) => `<tr><th>${esc(o.input)}</th><td>${picture(resultOf.get(o.id)!)}</td><td>${esc(o.detail ?? '')}</td></tr>`).join('\n')}
</table>`,
      ];
    });
    return `<h2 id="${esc(reason.replace(/[^a-z]+/gi, '-'))}">${esc(reason)} (${these.length})</h2>\n${bySheet.join('\n')}`;
  });
  return page(
    'Codle omitted moves',
    `<p><a href="index.html">All characters</a></p>
<h1>Omitted: moves that are never an answer</h1>
<p>${omitted.length} of ${results.length} moves. Each is still a valid guess. One reason per move; the same record is ${esc(path.basename(omittedOut))}, beside the move data.</p>
<ul>${byReason.filter(([, n]) => n).map(([r, n]) => `<li><a href="#${esc(r.replace(/[^a-z]+/gi, '-'))}">${esc(r)}</a>: ${n}</li>`).join('')}</ul>
${sections.join('\n')}`,
  );
}

fs.mkdirSync(REPORT, { recursive: true });
for (const sheet of sheets) fs.writeFileSync(path.join(REPORT, `${sheet.key}.html`), sheetPage(sheet));
fs.writeFileSync(path.join(REPORT, 'omitted.html'), omittedPage());
const totals = [...rows.values()].reduce((a, r) => ({ moves: a.moves + r.moves, one: a.one + r.one, tied: a.tied + r.tied, none: a.none + r.none, answers: a.answers + r.answers }), { moves: 0, one: 0, tied: 0, none: 0, answers: 0 });
fs.writeFileSync(
  path.join(REPORT, 'index.html'),
  page(
    'Codle match index',
    `<h1>Current Codle: frame data images matched to the game's frames</h1>
<p>${totals.moves} moves: ${totals.one + totals.tied} matched (${totals.one} to one frame, ${totals.tied} with ties of identical boxes), ${totals.none} not matched. ${answers.length} can be answers, in ${groups.length} answer groups: one pass lasts ${passDays} days. ${perCharacter.filter((c) => c.answers > 0).length} of ${characters.length} characters have at least one answer.</p>
<h2><a href="omitted.html">Omitted</a>: ${omitted.length} moves that are never an answer</h2>
<p><a href="sprites.html">Frames for the situation tool</a>: ${withSpriteCount} moves have a game frame, ${loose.size} of them by the loose rules.</p>
<ul>${byReason.filter(([, n]) => n).map(([r, n]) => `<li>${esc(r)}: ${n}</li>`).join('')}</ul>
<table><colgroup><col style="width:30%"><col><col><col><col><col><col></colgroup>
<tr><th>character and moon</th><th class="num">moves</th><th class="num">matched, one frame</th><th class="num">matched, tied</th><th class="num">not matched</th><th class="num">answers</th><th class="num">answer groups</th></tr>
${sheets.map((s) => {
  const r = rows.get(s)!;
  return `<tr${r.none > r.moves / 2 ? ' class="fail"' : ''}><td><a href="${esc(s.key)}.html">${esc(titleOf(s))}</a></td><td class="num">${r.moves}</td><td class="num">${r.one}</td><td class="num">${r.tied}</td><td class="num">${r.none}</td><td class="num">${r.answers}</td><td class="num">${r.groups}</td></tr>`;
}).join('\n')}
<tr><th>all</th><th class="num">${totals.moves}</th><th class="num">${totals.one}</th><th class="num">${totals.tied}</th><th class="num">${totals.none}</th><th class="num">${totals.answers}</th><th class="num">${groups.length}</th></tr>
</table>`,
  ),
);

// ---------------------------------------------------------------------------
// The check pages for the loose rules: each frame they gave, beside the move's image
// ---------------------------------------------------------------------------

/** Where the sprites the check pages show are written: one PNG per frame shown. */
const SPRITES = path.join(REPORT, 'sprites');
const SPRITE_SCALE = 2;
const RULE_TEXT: Record<LooseRule, string> = {
  normal: 'a plain normal, at the pattern every character holds it in',
  'command file': "the pattern the game's command file starts for this input",
  'held back': "the matcher's own pick, which it held back",
  nearest: 'the nearest frame to the image',
  'other moon': 'the pattern of an exact match of this input in another moon',
  pieces: 'the piece of the image that is the character',
};

/** A frame drawn as the situation tool draws it: its sprite at the game's scale, its boxes over it in the sprite viewer's colours. */
function spriteSvg(s: FrameSprite, file: string): string {
  const xs = [s.x, s.x + s.width, ...s.boxes.flatMap(([, b]) => [b[0], b[2]])];
  const ys = [s.y, s.y + s.height, ...s.boxes.flatMap(([, b]) => [b[1], b[3]])];
  const [x0, y0] = [Math.min(...xs) - 4, Math.min(...ys) - 4];
  const [w, h] = [Math.max(...xs) + 4 - x0, Math.max(...ys) + 4 - y0];
  const rects = [...s.boxes].sort((a, b) => a[0] - b[0]).map(([slot, [x1, y1, x2, y2]]) => {
    const rgb = slotRgb(slot);
    return `<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}" fill="rgba(${rgb},0.3)" stroke="rgba(${rgb},0.6)" vector-effect="non-scaling-stroke"/>`;
  });
  return `<svg width="${w * SPRITE_SCALE}" height="${h * SPRITE_SCALE}" viewBox="${x0} ${y0} ${w} ${h}"><rect x="${x0}" y="${y0}" width="100%" height="100%" fill="${BACKGROUND}"/><image href="sprites/${esc(file)}" x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" style="image-rendering:pixelated"/>${rects.join('')}</svg>`;
}

fs.rmSync(SPRITES, { recursive: true, force: true });
fs.mkdirSync(SPRITES, { recursive: true });
let pagesFolder = '';
for (const sheet of sheets) {
  const f = sheet.where.split('/')[0];
  if (f !== pagesFolder) {
    gameCache.clear();
    pagesFolder = f;
  }
  const ms = results.filter((m) => m.sheet === sheet && !isMatched(m));
  const rowsHere = ms.flatMap((m) => {
    const pick = loose.get(m);
    if (!pick) return [];
    const { base, pattern, frame } = pick.sprite;
    const s = gameOf(base, sheet.moon)!.sprites.sprite(pattern, frame)!;
    const file = `${base}-${sheet.moon}-${pattern}-${frame}.png`;
    if (!fs.existsSync(path.join(SPRITES, file))) fs.writeFileSync(path.join(SPRITES, file), encodePng(s.rgba, s.width, s.height));
    const info = [`<b>${esc(base)} pattern ${pattern}, frame ${frame}</b>`, `${esc(pick.rule)}: ${esc(RULE_TEXT[pick.rule])}`, pick.misfit === null ? '' : `misfit ${pct(pick.misfit)}`, `the image: ${esc(KIND_TEXT[m.kind])}`].filter(Boolean).join('<br>');
    return [`<tr><th>${esc(m.entry.input)}</th><td>${picture(m)}</td><td>${spriteSvg(s, file)}</td><td>${info}</td></tr>`];
  });
  const left = ms.filter((m) => !loose.has(m));
  fs.writeFileSync(
    path.join(REPORT, `${sheet.key}-sprites.html`),
    page(
      `${titleOf(sheet)} sprites`,
      `<p><a href="sprites.html">All characters</a> · <a href="${esc(sheet.key)}.html">The match</a></p>
<h1>${esc(titleOf(sheet))}: frames for moves no frame matched</h1>
<p>${rowsHere.length} moves given a frame by the loose rules; ${left.length} left on the wiki picture. Each row: the frame data image; the frame given, drawn as the situation tool draws it (its sprite at the game's scale, its boxes over it); the rule.</p>
<table><colgroup><col class="move"><col class="pic"><col class="pic"><col class="info"></colgroup>
<tr><th>move</th><th>frame data image</th><th>frame given</th><th>rule</th></tr>
${rowsHere.join('\n')}
</table>
<h2>Left on the wiki picture (${left.length})</h2>
<table><colgroup><col class="move"><col class="pic"><col></colgroup>
${left.map((m) => `<tr><th>${esc(m.entry.input)}</th><td>${picture(m)}</td><td>${esc(omissionOf(m).reason)}; no rule gave a frame that draws</td></tr>`).join('\n')}
</table>`,
    ),
  );
}
gameCache.clear();
const ruleCounts = LOOSE_RULES.map((r) => [r, byRule(r).length] as const);
fs.writeFileSync(
  path.join(REPORT, 'sprites.html'),
  page(
    'Situation tool frames',
    `<p><a href="index.html">The match</a></p>
<h1>A game frame for every move the rules can give one</h1>
<p>${withSpriteCount} of ${results.length} moves have a frame: ${matchedCount} matched, ${loose.size} by the loose rules. ${without.length} are left on the wiki picture.</p>
<h2>By rule</h2>
<ul>${ruleCounts.map(([r, n]) => `<li>${esc(r)}: ${n} (${esc(RULE_TEXT[r])})</li>`).join('')}</ul>
<h2>Left on the wiki picture, by what became of the image</h2>
<ul>${reasonsWithout().map(([r, n]) => `<li>${esc(r)}: ${n}</li>`).join('')}</ul>
<table><colgroup><col style="width:30%"><col><col><col>${LOOSE_RULES.map(() => '<col>').join('')}<col></colgroup>
<tr><th>character and moon</th><th class="num">moves</th><th class="num">matched</th><th class="num">with a frame</th>${LOOSE_RULES.map((r) => `<th class="num">${esc(r)}</th>`).join('')}<th class="num">wiki picture</th></tr>
${sheets.map((s) => {
  const ms = results.filter((m) => m.sheet === s);
  const n = (pred: (m: MoveResult) => boolean) => ms.filter(pred).length;
  return `<tr><td><a href="${esc(s.key)}-sprites.html">${esc(titleOf(s))}</a></td><td class="num">${ms.length}</td><td class="num">${n(isMatched)}</td><td class="num">${n((m) => isMatched(m) || loose.has(m))}</td>${LOOSE_RULES.map((r) => `<td class="num">${n((m) => loose.get(m)?.rule === r)}</td>`).join('')}<td class="num">${n((m) => !isMatched(m) && !loose.has(m))}</td></tr>`;
}).join('\n')}
</table>`,
  ),
);
say(`report: ${path.join(REPORT, 'index.html')}; the loose rules' frames: ${path.join(REPORT, 'sprites.html')}`);
