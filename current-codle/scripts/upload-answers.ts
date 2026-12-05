// Uploads the data folder to S3, by hand:
//
//   npm run answers:upload            a dry run: lists what would be sent, sends nothing
//   npm run answers:upload -- --go    sends it
//
// Needs the AWS CLI and `aws login`. Reads from .env.local: CODLE_DATA (the folder),
// CODLE_UPLOAD_TO (s3://<bucket>/<folder>) and, optionally, CODLE_DISTRIBUTION (the CloudFront
// distribution in front of that bucket, to clear its cache of the folder after a real upload).
//
// It first checks the folder against its record (scripts/queue.ts checkFolder) and sends nothing
// unless it is intact. It sends the answer files and the valid guesses, never the record
// (queue.json), which stays here. It never deletes from the bucket, and it is never run by a
// release.
import { spawnSync } from 'node:child_process';
import { checkAgainstRecord, need, needPath, optional } from './folder.ts';
import { destination, invalidateCommand, syncCommand } from './upload.ts';

const say = (line: string) => process.stdout.write(`${line}\n`);
const go = process.argv.includes('--go');
const dir = needPath('CODLE_DATA');
const to = destination(need('CODLE_UPLOAD_TO'));
const distribution = optional('CODLE_DISTRIBUTION');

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
say(go ? `Uploading to s3://${to.bucket}/${to.prefix}/` : `Dry run: what would be sent to s3://${to.bucket}/${to.prefix}/ (nothing is sent without -- --go)`);
run(syncCommand(dir, to, go));
if (!go) process.exit(0);

if (distribution) run(invalidateCommand(distribution, to));
else say('\nCODLE_DISTRIBUTION is not set, so CloudFront keeps its cached copies for up to an hour.');
say('\nUploaded. In a few minutes, check the live copy: npm run answers:check -- <the URL the folder is served at>');
