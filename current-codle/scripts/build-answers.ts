// Builds the data folder the page reads:
//
//   npm run answers      (node scripts/build-answers.ts; Node 22.18 or later)
//
// Reads the move data (CODLE_MOVE_DATA, written by `npm run match`) and writes, into the
// data folder (CODLE_DATA), both named in .env.local:
//   answers/<number>.json  one file per puzzle number: the only file a day's game needs
//   guesses.json           the valid guesses: every move name the frame data has
//   queue.json             the record: the launch day, which number plays which moves, and the
//                          checksum of every file above. The page never reads it.
// Running it again keeps every answer already played, and the next week's, exactly as it is, and
// stops without writing anything if one of those files is missing or changed, or if the launch
// day in the code is no longer the record's (scripts/queue.ts buildFolder). The rest is rebuilt.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { LAUNCH, dayOfPuzzle, puzzleNumber, utcDay } from '../src/daily.ts';
import { ANSWERS_FOLDER, RECORD_NAME } from '../src/data.ts';
import { needPath, readFile, readMoveData, readQueueRecord } from './folder.ts';
import { buildFolder, groupsOf, queueRecordText } from './queue.ts';

const dir = needPath('CODLE_DATA');
const moveData = readMoveData();
const day = utcDay(new Date());
const { record, write, kept } = buildFolder(readQueueRecord(dir), moveData, LAUNCH, day, (name) => readFile(dir, name));

// A file that already holds the same text is left alone, so an upload only sends what changed.
fs.mkdirSync(path.join(dir, ANSWERS_FOLDER), { recursive: true });
let written = 0;
for (const [name, text] of write) {
  if (readFile(dir, name) === text) continue;
  fs.writeFileSync(path.join(dir, name), text);
  written++;
}
// The record last, so a build that stops part-way is simply run again.
fs.writeFileSync(path.join(dir, RECORD_NAME), queueRecordText(record));

const total = record.answers.length;
const say = (line: string) => process.stdout.write(`${line}\n`);
say(`${dir}:`);
say(`  ${groupsOf(moveData).length} answer groups from ${moveData.moves.filter((m) => m.answerable).length} moves; ${Object.keys(moveData.moveNames).length} characters' valid guesses`);
say(`  ${total} answers, #1 (${dayOfPuzzle(1)}) to #${total} (${dayOfPuzzle(total)}), in ${record.answers[total - 1].pass} passes`);
say(`  today (${day}) is #${puzzleNumber(day)}; #1 to #${kept} kept as recorded; ${written} files written, the rest already up to date`);
