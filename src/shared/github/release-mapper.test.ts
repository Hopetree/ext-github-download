import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { ReleaseSummarySchema, toReleaseSummaries, toReleaseSummary } from './release-mapper';

const asset = {
  id: 11,
  name: 'app-1.0.0.zip',
  size: 2048,
  browser_download_url:
    'https://github.com/octocat/Hello-World/releases/download/v1.0.0/app-1.0.0.zip',
};

const release = {
  id: 1,
  tag_name: 'v1.0.0',
  name: 'Release 1.0.0',
  draft: false,
  prerelease: false,
  published_at: '2026-01-02T03:04:05Z',
  assets: [asset],
  body: '# long release notes that the extension does not keep',
  author: { login: 'octocat' },
};

describe('toReleaseSummary', () => {
  it('maps the GitHub field names and keeps only the fields in use', () => {
    expect(toReleaseSummary(release)).toEqual({
      id: 1,
      tag: 'v1.0.0',
      name: 'Release 1.0.0',
      prerelease: false,
      publishedAt: '2026-01-02T03:04:05Z',
      assets: [
        {
          id: 11,
          name: 'app-1.0.0.zip',
          size: 2048,
          downloadUrl:
            'https://github.com/octocat/Hello-World/releases/download/v1.0.0/app-1.0.0.zip',
        },
      ],
    });
  });

  it('keeps a null name and null publish date as null', () => {
    const summary = toReleaseSummary({ ...release, name: null, published_at: null });
    expect(summary.name).toBeNull();
    expect(summary.publishedAt).toBeNull();
  });

  it.each([
    ['a non-object', 'nope'],
    ['a release without a tag', { ...release, tag_name: undefined }],
    ['a release with a missing asset url', { ...release, assets: [{ id: 1, name: 'a.zip' }] }],
    ['a release with an empty asset name', { ...release, assets: [{ ...asset, name: '' }] }],
    ['a release without assets', { ...release, assets: undefined }],
  ])('rejects %s', (_label, input) => {
    expect(() => toReleaseSummary(input)).toThrowError(AppError);
    expect(() => toReleaseSummary(input)).toThrowError(
      expect.objectContaining({ code: 'BAD_RESPONSE' }),
    );
  });
});

describe('toReleaseSummaries', () => {
  it('maps every non-draft release and drops drafts', () => {
    const result = toReleaseSummaries([
      release,
      { ...release, id: 2, tag_name: 'v1.1.0', draft: true },
      { ...release, id: 3, tag_name: 'v2.0.0-rc.1', prerelease: true, assets: [] },
    ]);
    expect(result.map((item) => item.tag)).toEqual(['v1.0.0', 'v2.0.0-rc.1']);
    expect(result[1]?.prerelease).toBe(true);
  });

  it('returns an empty list for a repository without releases', () => {
    expect(toReleaseSummaries([])).toEqual([]);
  });

  it('rejects a payload that is not an array', () => {
    expect(() => toReleaseSummaries({ message: 'Not Found' })).toThrowError(
      expect.objectContaining({ code: 'BAD_RESPONSE' }),
    );
  });

  it('rejects a list in which one release is malformed', () => {
    expect(() => toReleaseSummaries([release, { id: 2 }])).toThrowError(AppError);
  });
});

describe('ReleaseSummarySchema', () => {
  it('accepts exactly the shape produced by the mappers, so it can validate cache reads', () => {
    const summary = toReleaseSummary(release);
    const list = toReleaseSummaries([release, { ...release, id: 2, assets: [] }]);

    expect(v.safeParse(ReleaseSummarySchema, summary).success).toBe(true);
    expect(v.safeParse(v.array(ReleaseSummarySchema), list).success).toBe(true);
    expect(v.safeParse(ReleaseSummarySchema, release).success).toBe(false);
    expect(v.safeParse(ReleaseSummarySchema, { ...summary, tag: 1 }).success).toBe(false);
  });

  it('ignores unknown keys, so extra fields never break a cache read', () => {
    const result = v.safeParse(ReleaseSummarySchema, {
      ...toReleaseSummary(release),
      tag_name: 'v1.0.0',
    });
    expect(result.success).toBe(true);
    expect(result.success && 'tag_name' in result.output).toBe(false);
  });
});
