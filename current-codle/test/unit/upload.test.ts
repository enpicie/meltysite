// The upload's AWS CLI commands (scripts/upload.ts): what they may touch, and what they never do.
import { describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { backupCommands, destination, invalidateCommand, privateDestination, syncCommand } from '../../scripts/upload.ts';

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

describe('where the files that are never served go', () => {
  const served = destination('s3://served-bucket/current-codle');

  it('is a folder inside another bucket than the served one', () => {
    expect(privateDestination('s3://private-bucket/current-codle', served)).toEqual({ bucket: 'private-bucket', prefix: 'current-codle' });
  });

  it('is never the served bucket, in any folder: everything there is readable at its address', () => {
    for (const bad of ['s3://served-bucket/current-codle', 's3://served-bucket/private', 's3://served-bucket/current-codle/private/'])
      expect(() => privateDestination(bad, served), bad).toThrow('CODLE_PRIVATE_TO must be in another bucket than CODLE_UPLOAD_TO');
  });

  it("is never a bucket's root, and says which setting is wrong", () => {
    for (const bad of ['', 's3://private-bucket', 's3://private-bucket/', 'private-bucket/current-codle'])
      expect(() => privateDestination(bad, served), bad).toThrow('CODLE_PRIVATE_TO must be s3://<bucket>/<folder>');
  });
});

describe('the copy of what the answers are built from', () => {
  const to = destination('s3://private-bucket/current-codle', 'CODLE_PRIVATE_TO');
  const record = path.join('data', 'queue.json');
  const moveData = path.join('built', 'move-data.json');
  const omitted = path.join('built', 'move-data-omitted.json');

  it('sends each file under its own name, to the private folder', () => {
    expect(backupCommands([record, moveData, omitted], to, true)).toEqual([
      ['aws', 's3', 'cp', record, 's3://private-bucket/current-codle/queue.json', '--no-progress'],
      ['aws', 's3', 'cp', moveData, 's3://private-bucket/current-codle/move-data.json', '--no-progress'],
      ['aws', 's3', 'cp', omitted, 's3://private-bucket/current-codle/move-data-omitted.json', '--no-progress'],
    ]);
  });

  it('is a dry run unless asked to go', () => {
    for (const command of backupCommands([record, moveData], to, false)) expect(command).toContain('--dryrun');
    for (const command of backupCommands([record, moveData], to, true)) expect(command).not.toContain('--dryrun');
  });

  it('never deletes from the bucket, and never moves a file out of this PC', () => {
    for (const go of [false, true])
      for (const command of backupCommands([record, moveData, omitted], to, go)) {
        expect(command.slice(0, 3)).toEqual(['aws', 's3', 'cp']);
        expect(command.some((arg) => arg.includes('delete'))).toBe(false);
      }
  });

  it('refuses two files of one name: the second would replace the first', () => {
    expect(() => backupCommands([record, path.join('elsewhere', 'queue.json')], to, true)).toThrow('two of the files to keep are named queue.json');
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
