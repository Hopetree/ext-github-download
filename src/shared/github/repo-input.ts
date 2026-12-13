import { GITHUB_HOST } from '../constants';

/**
 * GitHub login rules: alphanumeric characters or single hyphens, cannot start or end with a
 * hyphen, at most 39 characters.
 */
const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/**
 * GitHub repository rules: letters, digits, `-`, `_` and `.`, at most 100 characters.
 * `.` and `..` are reserved names and never valid repositories.
 */
const REPOSITORY_PATTERN = /^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/;

const SHORTHAND_PATTERN = /^([^/]+)\/([^/]+)$/;
const DOT_GIT_SUFFIX = /\.git$/;

export interface RepoRef {
  readonly owner: string;
  readonly repo: string;
}

export type ParseRepoInputResult =
  | { readonly ok: true; readonly repo: RepoRef }
  | { readonly ok: false; readonly reason: 'empty' | 'malformed' };

/** Case-insensitive identity of a repository, used for de-duplication and cache keys. */
export function repoKey(repo: RepoRef): string {
  return repoFullName(repo).toLowerCase();
}

export function repoFullName(repo: RepoRef): string {
  return `${repo.owner}/${repo.repo}`;
}

/** Absolute https URL of the repository on github.com. */
export function repoUrl(repo: RepoRef): string {
  return `https://${GITHUB_HOST}/${repo.owner}/${repo.repo}`;
}

/**
 * Accepts exactly two forms: `owner/repo` and a github.com repository URL
 * (`https://github.com/owner/repo`, optionally with `.git`, extra path segments,
 * a query or a fragment). Everything else is rejected so that `owner` and `repo`
 * are always safe to embed in an API path.
 */
export function parseRepoInput(rawInput: string): ParseRepoInputResult {
  const input = rawInput.trim();
  if (input.length === 0) {
    return { ok: false, reason: 'empty' };
  }
  const repo = input.includes('://') ? parseUrlForm(input) : parseShorthandForm(input);
  return repo ? { ok: true, repo } : { ok: false, reason: 'malformed' };
}

function parseShorthandForm(input: string): RepoRef | null {
  const match = SHORTHAND_PATTERN.exec(input);
  if (!match) {
    return null;
  }
  return buildRepoRef(match[1] ?? '', stripDotGit(match[2] ?? ''));
}

function parseUrlForm(input: string): RepoRef | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  const isGithubWebUrl =
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    url.hostname === GITHUB_HOST &&
    url.port === '' &&
    url.username === '' &&
    url.password === '';
  if (!isGithubWebUrl) {
    return null;
  }
  const [owner, repo] = url.pathname.split('/').filter((segment) => segment.length > 0);
  if (owner === undefined || repo === undefined) {
    return null;
  }
  return buildRepoRef(owner, stripDotGit(repo));
}

function stripDotGit(repo: string): string {
  return repo.replace(DOT_GIT_SUFFIX, '');
}

function buildRepoRef(owner: string, repo: string): RepoRef | null {
  if (!OWNER_PATTERN.test(owner) || !REPOSITORY_PATTERN.test(repo)) {
    return null;
  }
  return { owner, repo };
}
