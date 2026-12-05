// The upload of the data folder, as the AWS CLI commands it runs. Uploading is by hand and on
// purpose (Noah, 2026-12-04: no pipeline; "updates should be manual and intentional by design"),
// so this only works out the commands: scripts/upload-answers.ts runs them when asked to.
import { ANSWERS_FOLDER, GUESSES_NAME } from '../src/data.ts';

/** Where the folder goes: an S3 bucket and the folder's key inside it, no slash at either end. */
export interface Destination {
  bucket: string;
  prefix: string;
}

/**
 * `to` (CODLE_UPLOAD_TO, e.g. `s3://some-bucket/current-codle/data`) as a destination. A bucket
 * with no folder is refused: the upload must never land in a bucket's root, among other files.
 */
export function destination(to: string): Destination {
  const m = /^s3:\/\/([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])\/(.+?)\/*$/.exec(to.trim());
  if (!m || m[2].split('/').some((part) => part === '' || part === '.' || part === '..'))
    throw new Error(`CODLE_UPLOAD_TO must be s3://<bucket>/<folder>, a folder inside a bucket: got "${to}"`);
  return { bucket: m[1], prefix: m[2] };
}

/**
 * The sync of `dir` to the destination. It sends only the two kinds of file the page reads (the
 * answer files and the valid guesses), as JSON, and only those that differ from what is there.
 * The record, queue.json, is never sent: the destination is served to players, and the record
 * lists every upcoming answer (Noah, 2026-12-04: "record of upcoming answers should not be
 * publicly readable"). It never deletes anything from the bucket. Without `go` it is a dry run:
 * the AWS CLI lists what it would send and sends nothing.
 */
export function syncCommand(dir: string, to: Destination, go: boolean): string[] {
  return [
    'aws', 's3', 'sync', dir, `s3://${to.bucket}/${to.prefix}/`,
    '--exclude', '*',
    '--include', `${ANSWERS_FOLDER}/*.json`,
    '--include', GUESSES_NAME,
    '--content-type', 'application/json',
    '--no-progress',
    ...(go ? [] : ['--dryrun']),
  ];
}

/**
 * Tells CloudFront distribution `distribution` to drop its cached copies of the folder, so a
 * replaced file (or the "not found" page cached before the first upload) isn't served afterwards.
 */
export function invalidateCommand(distribution: string, to: Destination): string[] {
  return ['aws', 'cloudfront', 'create-invalidation', '--distribution-id', distribution, '--paths', `/${to.prefix}/*`];
}
