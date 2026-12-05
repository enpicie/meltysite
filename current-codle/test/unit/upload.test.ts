// The upload's AWS CLI commands (scripts/upload.ts): what they may touch, and what they never do.
import { describe, expect, it } from 'vitest';
import { destination, invalidateCommand, syncCommand } from '../../scripts/upload.ts';

describe('where the folder is uploaded', () => {
  it('is a folder inside a bucket', () => {
    expect(destination('s3://some-bucket/current-codle/data')).toEqual({ bucket: 'some-bucket', prefix: 'current-codle/data' });
    expect(destination(' s3://some-bucket/current-codle/data/ ')).toEqual({ bucket: 'some-bucket', prefix: 'current-codle/data' });
    expect(destination('s3://codle.data-1/data')).toEqual({ bucket: 'codle.data-1', prefix: 'data' });
  });

  it("is never a bucket's root, or anything that isn't an s3 folder", () => {
    for (const bad of ['', 's3://some-bucket', 's3://some-bucket/', 's3://some-bucket//', 'some-bucket/data', 'https://some-bucket/data', 's3://Some_Bucket/data', 's3://some-bucket/a/../b', 's3://some-bucket/a//b', 's3://some-bucket/./data'])
      expect(() => destination(bad), bad).toThrow('CODLE_UPLOAD_TO must be s3://<bucket>/<folder>');
  });
});

describe('the sync', () => {
  const to = destination('s3://some-bucket/current-codle/data');

  it('is a dry run unless asked to go', () => {
    expect(syncCommand('C:\\data', to, false)).toContain('--dryrun');
    expect(syncCommand('C:\\data', to, true)).not.toContain('--dryrun');
  });

  it('sends the folder to its own place in the bucket, as JSON', () => {
    const command = syncCommand('C:\\data', to, true);
    expect(command.slice(0, 5)).toEqual(['aws', 's3', 'sync', 'C:\\data', 's3://some-bucket/current-codle/data/']);
    expect(command[command.indexOf('--content-type') + 1]).toBe('application/json');
  });

  it('sends only the files the page reads: everything is excluded, then the two kinds are let in', () => {
    const command = syncCommand('C:\\data', to, true);
    expect(command.indexOf('--exclude')).toBeLessThan(command.indexOf('--include'));
    expect(command[command.indexOf('--exclude') + 1]).toBe('*');
    const included = command.flatMap((arg, i) => (arg === '--include' ? [command[i + 1]] : []));
    expect(included).toEqual(['answers/*.json', 'guesses.json']);
  });

  it('never sends the record: it lists every upcoming answer, and the destination is public', () => {
    for (const go of [false, true]) expect(syncCommand('C:\\data', to, go).some((arg) => arg.includes('queue'))).toBe(false);
  });

  it('never deletes from the bucket', () => {
    for (const go of [false, true]) expect(syncCommand('C:\\data', to, go).some((arg) => arg.includes('delete'))).toBe(false);
  });
});

describe('clearing the CloudFront cache', () => {
  it('names only the folder', () => {
    expect(invalidateCommand('E123ABC', destination('s3://some-bucket/current-codle/data'))).toEqual(['aws', 'cloudfront', 'create-invalidation', '--distribution-id', 'E123ABC', '--paths', '/current-codle/data/*']);
  });
});
