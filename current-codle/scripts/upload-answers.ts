// Uploads the data folder to S3, by hand:
//
//   npm run answers:upload            a dry run: lists what would be sent, sends nothing
//   npm run answers:upload -- --go    sends it
//
// Needs the AWS CLI and `aws login`. Reads from .env.local: CODLE_DATA (the folder),
// CODLE_MOVE_DATA (the move data), CODLE_UPLOAD_TO (s3://<the served bucket>/<folder>),
// CODLE_PRIVATE_TO (s3://<the bucket that is never served>/<folder>) and, optionally,
// CODLE_DISTRIBUTION (the CloudFront distribution in front of the served bucket, to clear its
// cache of the folder after a real upload).
//
// It first checks the folder against its record (scripts/queue.ts checkFolder) and sends nothing
// unless it is intact. Then, in this order:
//   1. the record (queue.json), the move data and its record of what is omitted go to the private
//      bucket: what the answers are built from, kept where nothing can serve it;
//   2. the answer files and the valid guesses go to the served bucket. Never the record.
// A failure in 1 stops it before 2. It never deletes from either bucket, and it is never run by
// a release.
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { RECORD_NAME } from '../src/data.ts';
import { checkAgainstRecord, need, needPath, omittedFile, optional } from './folder.ts';
import { backupCommands, destination, invalidateCommand, privateDestination, syncCommand } from './upload.ts';

const say = (line: string) => process.stdout.write(`${line}\n`);
const go = process.argv.includes('--go');
const dir = needPath('CODLE_DATA');
const to = destination(need('CODLE_UPLOAD_TO'));
const privateTo = privateDestination(need('CODLE_PRIVATE_TO'), to);
const distribution = optional('CODLE_DISTRIBUTION');
const moveData = needPath('CODLE_MOVE_DATA');
/** What the answers are built from: kept in the private bucket, never served. */
const kept = [path.join(dir, RECORD_NAME), moveData, omittedFile(moveData)];

const { record, problems } = await checkAgainstRecord(dir);
if (problems.length > 0) {
  say(`${dir} is not intact, so nothing was uploaded (npm run answers:check lists everything):`);
  for (const problem of problems.slice(0, 10)) say(`  ${problem}`);
  process.exit(1);
}

/** Runs one AWS CLI command, its output shown as it comes; stops the script if it fails. */
function run(command: string[]): void {
  say(`\n> ${command.join(' ')}`);
  const result = spawnSync(command[0], command.slice(1), { stdio: 'inherit' });
  if (result.error) throw new Error(`couldn't run ${command[0]}: ${result.error.message}. Is the AWS CLI installed?`);
  if (result.status !== 0) {
    say(`\n${command[0]} stopped with status ${result.status}. Run it again once that is fixed: it only sends what is still missing.`);
    process.exit(1);
  }
}

say(`${dir} is intact: ${record.answers.length} answers and the valid guesses match the record.`);
const gone = kept.filter((file) => !fs.statSync(file, { throwIfNoEntry: false })?.isFile());
if (gone.length > 0) {
  say(`Nothing was uploaded: ${gone.join(', ')} ${gone.length > 1 ? 'are' : 'is'} not there, and the upload keeps a copy of what the answers are built from (npm run match writes the move data).`);
  process.exit(1);
}
const dry = go ? '' : ' (a dry run: nothing is sent without -- --go)';
say(`\nFirst, what the answers are built from, to s3://${privateTo.bucket}/${privateTo.prefix}/, which is never served${dry}`);
for (const command of backupCommands(kept, privateTo, go)) run(command);
say(`\nThen the files the page reads, to s3://${to.bucket}/${to.prefix}/${dry}`);
run(syncCommand(dir, to, go));
if (!go) process.exit(0);

if (distribution) run(invalidateCommand(distribution, to));
else say('\nCODLE_DISTRIBUTION is not set, so CloudFront keeps its cached copies for up to an hour.');
say('\nUploaded. In a few minutes, check the live copy: npm run answers:check -- <the URL the folder is served at>');
