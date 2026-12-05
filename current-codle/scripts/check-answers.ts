// Checks that a copy of the data folder is intact, against the record (queue.json in CODLE_DATA):
//
//   npm run answers:check                  the local folder itself
//   npm run answers:check -- <url>         a served copy, e.g. https://example.com/current-codle/data
//
// Every answer in the record must be there, byte for byte the file that was built; the valid
// guesses likewise; the launch day must be the code's; and the queue must have days left
// (scripts/queue.ts checkFolder). It only reads. Exits 1, listing what is wrong, if anything is.
import { checkAgainstRecord, needPath } from './folder.ts';

const dir = needPath('CODLE_DATA');
const url = process.argv[2]?.replace(/\/+$/, '');
const served = async (name: string): Promise<string | null> => {
  const response = await fetch(`${url}/${name}`);
  return response.ok ? response.text() : null;
};

const where = url ?? dir;
const { record, problems } = await checkAgainstRecord(dir, url ? served : undefined);
const say = (line: string) => process.stdout.write(`${line}\n`);
if (problems.length === 0) say(`${where}: intact. ${record.answers.length} answers and the valid guesses match the record.`);
else {
  say(`${where}: ${problems.length} problem${problems.length === 1 ? '' : 's'}`);
  for (const problem of problems.slice(0, 40)) say(`  ${problem}`);
  if (problems.length > 40) say(`  … and ${problems.length - 40} more`);
  process.exitCode = 1;
}
