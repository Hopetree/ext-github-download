import { describe, expect, it } from 'vitest';
import type { DownloadTarget } from './download-targets';
import {
  TARGET_PATTERN_MAX_LENGTH,
  compileTargetPattern,
  filterTargets,
  selectTargets,
  validateTargetPattern,
} from './target-pattern';

const asset = (fileName: string): DownloadTarget => ({
  kind: 'asset',
  fileName,
  url: `https://github.com/octocat/Hello-World/releases/download/v1.0.0/${fileName}`,
  size: 10,
});

const release = [
  asset('main.js'),
  asset('manifest.json'),
  asset('ob-code-preview.zip'),
  asset('styles.css'),
];

describe('validateTargetPattern', () => {
  it('treats a blank input as no filter', () => {
    expect(validateTargetPattern('')).toEqual({ ok: true, pattern: null });
    expect(validateTargetPattern('   ')).toEqual({ ok: true, pattern: null });
  });

  it('trims and keeps a valid expression', () => {
    expect(validateTargetPattern('  \\.zip$  ')).toEqual({ ok: true, pattern: '\\.zip$' });
  });

  it('rejects an expression that does not compile and says why', () => {
    const check = validateTargetPattern('(');
    expect(check.ok).toBe(false);
    if (!check.ok) {
      expect(check.message).toContain('正则表达式无效');
    }
  });

  it('rejects an expression longer than the limit', () => {
    const check = validateTargetPattern('a'.repeat(TARGET_PATTERN_MAX_LENGTH + 1));
    expect(check).toMatchObject({ ok: false });
  });
});

describe('compileTargetPattern', () => {
  it('returns null without a pattern or with a broken one', () => {
    expect(compileTargetPattern(null)).toBeNull();
    expect(compileTargetPattern(undefined)).toBeNull();
    expect(compileTargetPattern('   ')).toBeNull();
    expect(compileTargetPattern('[')).toBeNull();
  });

  it('compiles case-insensitively', () => {
    const filter = compileTargetPattern('^\\.ZIP$');

    expect(filter?.pattern).toBe('^\\.ZIP$');
    expect(filter?.regex.flags).toBe('i');
  });
});

describe('filterTargets', () => {
  it('keeps only the files whose name matches', () => {
    const filter = compileTargetPattern('\\.zip$');

    expect(filterTargets(release, filter).map((target) => target.fileName)).toEqual([
      'ob-code-preview.zip',
    ]);
  });

  it('matches file names ignoring case', () => {
    expect(filterTargets(release, compileTargetPattern('MANIFEST')).map((t) => t.fileName)).toEqual(
      ['manifest.json'],
    );
  });

  it('returns everything when there is no filter', () => {
    expect(filterTargets(release, null)).toEqual(release);
  });

  it('matches source archives of a release without assets by their generated name', () => {
    const sources: DownloadTarget[] = [
      {
        kind: 'source',
        fileName: 'clsx-v2.1.1.zip',
        url: 'https://github.com/lukeed/clsx/archive/refs/tags/v2.1.1.zip',
        size: null,
      },
      {
        kind: 'source',
        fileName: 'clsx-v2.1.1.tar.gz',
        url: 'https://github.com/lukeed/clsx/archive/refs/tags/v2.1.1.tar.gz',
        size: null,
      },
    ];

    expect(filterTargets(sources, compileTargetPattern('\\.zip$'))).toEqual([sources[0]]);
  });
});

describe('selectTargets', () => {
  it('reports how many files were kept out of how many', () => {
    const selected = selectTargets(release, '\\.zip$');

    expect(selected.targets.map((target) => target.fileName)).toEqual(['ob-code-preview.zip']);
    expect(selected.total).toBe(4);
    expect(selected.filter?.pattern).toBe('\\.zip$');
    expect(selected.invalid).toBe(false);
  });

  it('shows every file and flags an unusable stored pattern', () => {
    const selected = selectTargets(release, '(');

    expect(selected.targets).toEqual(release);
    expect(selected.total).toBe(4);
    expect(selected.filter).toBeNull();
    expect(selected.invalid).toBe(true);
  });

  it('applies no filter when the project has none', () => {
    const selected = selectTargets(release, null);

    expect(selected).toEqual({ targets: release, total: 4, filter: null, invalid: false });
  });

  it('can keep nothing when the expression matches no file', () => {
    const selected = selectTargets(release, '\\.apk$');

    expect(selected.targets).toEqual([]);
    expect(selected.total).toBe(4);
    expect(selected.filter?.pattern).toBe('\\.apk$');
  });
});
