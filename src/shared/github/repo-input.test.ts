import { describe, expect, it } from 'vitest';
import { GITHUB_HOST } from '../constants';
import { parseRepoInput, repoFullName, repoKey } from './repo-input';

describe('parseRepoInput', () => {
  it('accepts the owner/repo shorthand', () => {
    expect(parseRepoInput('octocat/Hello-World')).toEqual({
      ok: true,
      repo: { owner: 'octocat', repo: 'Hello-World' },
    });
  });

  it('trims surrounding whitespace', () => {
    expect(parseRepoInput('  octocat/Hello-World \n')).toEqual({
      ok: true,
      repo: { owner: 'octocat', repo: 'Hello-World' },
    });
  });

  it.each([
    'https://github.com/octocat/Hello-World',
    'http://github.com/octocat/Hello-World',
    'https://github.com/octocat/Hello-World/',
    'https://github.com/octocat/Hello-World.git',
    'https://github.com/octocat/Hello-World.git/',
    'https://github.com/octocat/Hello-World/releases/tag/v1.0.0',
    'https://github.com/octocat/Hello-World/tree/main/packages/core',
    'https://github.com/octocat/Hello-World?tab=readme-ov-file',
    'https://github.com/octocat/Hello-World#readme',
    'https://github.com/octocat/Hello-World/releases/latest?x=1#top',
  ])('accepts the github.com URL form %s', (input) => {
    expect(parseRepoInput(input)).toEqual({
      ok: true,
      repo: { owner: 'octocat', repo: 'Hello-World' },
    });
  });

  it('strips a .git suffix from the shorthand form as well', () => {
    expect(parseRepoInput('octocat/Hello-World.git')).toEqual({
      ok: true,
      repo: { owner: 'octocat', repo: 'Hello-World' },
    });
  });

  it('reports empty input separately from malformed input', () => {
    expect(parseRepoInput('   ')).toEqual({ ok: false, reason: 'empty' });
  });

  it.each([
    'https://gitlab.com/octocat/Hello-World',
    `https://${GITHUB_HOST}.example.com/octocat/Hello-World`,
    'https://github.com:8443/octocat/Hello-World',
    'https://user@github.com/octocat/Hello-World',
    'https://user:secret@github.com/octocat/Hello-World',
    'ssh://git@github.com/octocat/Hello-World.git',
    'git@github.com:octocat/Hello-World.git',
    'github.com/octocat/Hello-World',
    'github:octocat/Hello-World',
    'file:///octocat/Hello-World',
    'ftp://github.com/octocat/Hello-World',
  ])('rejects non-github.com locations: %s', (input) => {
    expect(parseRepoInput(input)).toEqual({ ok: false, reason: 'malformed' });
  });

  it.each([
    'octocat',
    'octocat/',
    '/octocat/Hello-World',
    'octocat/Hello-World/extra',
    'octocat/Hello-World extra',
    'Octo Cat/Hello-World',
    'octocat/Hello World',
    'octocat/Hello%20World',
    '文件/仓库',
    'octocat/文件仓库',
    '-octocat/Hello-World',
    'octocat-/Hello-World',
    'octo--cat/Hello-World',
    `${'a'.repeat(40)}/Hello-World`,
    `octocat/${'r'.repeat(101)}`,
    'octocat/.',
    'octocat/..',
    'octocat/../other',
    '../../etc/passwd',
    'https://github.com/octocat',
    'https://github.com/octocat/',
    'https://github.com/octocat/Octo Cat',
    'https://github.com/-octocat/Hello-World',
  ])('rejects names outside GitHub naming rules: %s', (input) => {
    expect(parseRepoInput(input)).toEqual({ ok: false, reason: 'malformed' });
  });

  it('accepts names at the documented length limits', () => {
    expect(parseRepoInput(`${'a'.repeat(39)}/${'r'.repeat(100)}`).ok).toBe(true);
    expect(parseRepoInput('a-b-c/d.e_f-g').ok).toBe(true);
  });
});

describe('repoKey', () => {
  it('is the case-insensitive identity used for de-duplication', () => {
    expect(repoKey({ owner: 'OctoCat', repo: 'Hello-World' })).toBe('octocat/hello-world');
    expect(repoKey({ owner: 'octocat', repo: 'hello-world' })).toBe('octocat/hello-world');
  });
});

describe('repoFullName', () => {
  it('keeps the case as typed by the user', () => {
    expect(repoFullName({ owner: 'OctoCat', repo: 'Hello-World' })).toBe('OctoCat/Hello-World');
  });
});
