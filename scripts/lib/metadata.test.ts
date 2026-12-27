import { describe, expect, it } from 'vitest';
import {
  CHROME_VERSION_PATTERN,
  firstHeading,
  findMetadataProblems,
  latestChangelogVersion,
  normalizePackageName,
} from './metadata.ts';
import type { ProjectMetadata } from './metadata.ts';

const consistent: ProjectMetadata = {
  directoryName: 'ext-github-download',
  packageName: 'ext-github-download',
  packageVersion: '1.2.3',
  manifestName: 'GitHub Releases 下载',
  manifestVersion: '1.2.3',
  manifestShortName: null,
  readmeTitle: 'ext-github-download',
  changelogTitle: 'ext-github-download 更新日志',
  changelogLatestVersion: '1.2.3',
  refType: null,
  refName: null,
};

describe('findMetadataProblems', () => {
  it('accepts a project whose identity is the same everywhere', () => {
    expect(findMetadataProblems(consistent)).toEqual([]);
    expect(findMetadataProblems({ ...consistent, refType: 'branch', refName: 'main' })).toEqual([]);
    expect(findMetadataProblems({ ...consistent, refType: 'tag', refName: 'v1.2.3' })).toEqual([]);
  });

  it('rejects a tag that does not match the manifest version', () => {
    expect(findMetadataProblems({ ...consistent, refType: 'tag', refName: 'v1.2.4' })).toEqual([
      expect.stringContaining('"v1.2.4" does not match the manifest version (v1.2.3)'),
    ]);
  });

  it('rejects a package.json version that differs from the manifest', () => {
    expect(findMetadataProblems({ ...consistent, packageVersion: '1.2.2' })).toEqual([
      expect.stringContaining('manifest version 1.2.3 differs from package.json version 1.2.2'),
    ]);
  });

  it('rejects a missing manifest display name', () => {
    expect(findMetadataProblems({ ...consistent, manifestName: '' })).toEqual([
      expect.stringContaining('non-empty display name'),
    ]);
  });

  it('allows only the documented normalization between directory name and npm name', () => {
    expect(normalizePackageName('ext-github-download')).toBe('ext-github-download');
    expect(normalizePackageName('My Tool')).toBe('my-tool');
    expect(normalizePackageName('下载 工具')).toBe('下载-工具');

    expect(
      findMetadataProblems({
        ...consistent,
        directoryName: 'My Tool',
        packageName: 'MyTool',
        readmeTitle: 'My Tool',
        changelogTitle: 'My Tool 更新日志',
      }),
    ).toEqual([
      expect.stringContaining('differs from the name derived from the directory "my-tool"'),
    ]);
  });

  it('rejects a short_name longer than Chrome allows', () => {
    expect(findMetadataProblems({ ...consistent, manifestShortName: 'ext-gh-dl' })).toEqual([]);
    expect(
      findMetadataProblems({ ...consistent, manifestShortName: 'ext-github-download' }),
    ).toEqual([expect.stringContaining('longer than 12 characters')]);
  });

  it('rejects a changelog whose newest entry is not the manifest version', () => {
    expect(findMetadataProblems({ ...consistent, changelogLatestVersion: '1.2.2' })).toEqual([
      expect.stringContaining('newest CHANGELOG.md entry is 1.2.2'),
    ]);
    expect(findMetadataProblems({ ...consistent, changelogLatestVersion: null })).toEqual([
      expect.stringContaining('has no version heading'),
    ]);
  });

  it('rejects documents whose title lost the project name', () => {
    expect(findMetadataProblems({ ...consistent, readmeTitle: '# Readme' })).toEqual([
      expect.stringContaining('README.md'),
    ]);
    expect(findMetadataProblems({ ...consistent, readmeTitle: '# GitHub Releases 下载' })).toEqual([
      expect.stringContaining('README.md'),
    ]);
    expect(findMetadataProblems({ ...consistent, changelogTitle: null })).toEqual([
      'CHANGELOG.md has no level-one heading',
    ]);
  });

  it('reports every problem at once', () => {
    const problems = findMetadataProblems({
      ...consistent,
      manifestVersion: 'two',
      packageVersion: '2.0.0',
      refType: 'tag',
      refName: 'v9.9.9',
    });

    expect(problems.length).toBeGreaterThanOrEqual(4);
  });
});

describe('CHROME_VERSION_PATTERN', () => {
  it.each(['1', '1.0', '1.0.0', '1.0.0.0', '0.0.1', '65535.65535.65535.65535'])(
    'accepts %s',
    (version) => {
      expect(CHROME_VERSION_PATTERN.test(version)).toBe(true);
    },
  );

  it.each([
    '01.0.0',
    '1.0.0.0.0',
    '1.0.0-',
    'v1.0.0',
    '1.0.0-beta',
    '1..0',
    '',
    ' 1.0.0',
    '1.0.0 ',
  ])('rejects "%s"', (version) => {
    expect(CHROME_VERSION_PATTERN.test(version)).toBe(false);
  });
});

describe('firstHeading', () => {
  it('returns the text of the first level-one heading', () => {
    expect(firstHeading('# ext-github-download\n\n## Install\n')).toBe('ext-github-download');
  });

  it('ignores deeper headings and returns null without a level-one heading', () => {
    expect(firstHeading('## only deeper\n### headings')).toBeNull();
    expect(firstHeading('')).toBeNull();
  });
});

describe('latestChangelogVersion', () => {
  const changelog = [
    '# ext-github-download 更新日志',
    '',
    '## [Unreleased]',
    '',
    '## [1.2.3] - 2026-12-13',
    '- fix',
    '',
    '## [1.2.2] - 2026-12-01',
  ].join('\n');

  it('skips Unreleased and returns the newest version heading', () => {
    expect(latestChangelogVersion(changelog)).toBe('1.2.3');
  });

  it('accepts headings with a link instead of a date', () => {
    expect(
      latestChangelogVersion('## [2.0.0](https://github.com/a/b/compare/v1.0.0...v2.0.0)'),
    ).toBe('2.0.0');
  });

  it('returns null when there is no released version', () => {
    expect(latestChangelogVersion('## [Unreleased]\n- nothing yet')).toBeNull();
    expect(latestChangelogVersion('')).toBeNull();
  });
});
