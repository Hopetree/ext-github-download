import { AppError } from '../errors';
import {
  GITHUB_API_BASE_URL,
  GITHUB_API_VERSION,
  GITHUB_REQUEST_TIMEOUT_MS,
  RELEASES_PER_PAGE,
} from '../constants';
import { classifyFailure, toAppError } from './rate-limit';
import type { CachedReleases } from './release-cache';
import { toReleaseSummaries, toReleaseSummary } from './release-mapper';
import type { RepoRef } from './repo-input';

export type FetchReleasesResult =
  | { readonly status: 'updated'; readonly cache: CachedReleases }
  | { readonly status: 'not-modified'; readonly cache: CachedReleases }
  | { readonly status: 'error'; readonly error: AppError };

export interface GithubClientDeps {
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => Date;
}

/**
 * Read-only client for the public GitHub REST API. It is called from extension pages
 * only, without credentials, so no secret is ever stored or sent.
 */
/**
 * Wrapper around the global fetch. Storing `fetch` itself and calling it as a class member
 * passes the client as `this`, which browsers reject with "Illegal invocation".
 */
const fetchFromBrowser: typeof fetch = (input, init) => fetch(input, init);

export class GithubClient {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;

  constructor(deps: GithubClientDeps = {}) {
    this.fetchImpl = deps.fetchImpl ?? fetchFromBrowser;
    this.now = deps.now ?? (() => new Date());
  }

  /** `GET /repos/{owner}/{repo}/releases/latest` — the release GitHub labels "Latest". */
  fetchLatestRelease(repo: RepoRef, cached?: CachedReleases): Promise<FetchReleasesResult> {
    return this.request(repo, '/releases/latest', cached, (json) => [toReleaseSummary(json)]);
  }

  /** `GET /repos/{owner}/{repo}/releases` — the newest page of published releases. */
  fetchReleases(repo: RepoRef, cached?: CachedReleases): Promise<FetchReleasesResult> {
    return this.request(
      repo,
      `/releases?per_page=${RELEASES_PER_PAGE}`,
      cached,
      toReleaseSummaries,
    );
  }

  private async request(
    repo: RepoRef,
    path: string,
    cached: CachedReleases | undefined,
    map: (json: unknown) => CachedReleases['releases'],
  ): Promise<FetchReleasesResult> {
    const url = `${GITHUB_API_BASE_URL}/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}${path}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GITHUB_REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': GITHUB_API_VERSION,
          ...(cached?.etag ? { 'If-None-Match': cached.etag } : {}),
        },
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch (error) {
      return { status: 'error', error: toTransportError(error) };
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 304) {
      return cached
        ? {
            status: 'not-modified',
            cache: { ...cached, fetchedAt: this.now().toISOString() },
          }
        : {
            status: 'error',
            error: new AppError('BAD_RESPONSE', 'GitHub answered 304 without a cached entry'),
          };
    }
    if (!response.ok) {
      return {
        status: 'error',
        error: toAppError(
          classifyFailure(response.status, response.headers, this.now().getTime()),
          response.status,
        ),
      };
    }

    try {
      const releases = map(await response.json());
      return {
        status: 'updated',
        cache: {
          etag: response.headers.get('etag'),
          fetchedAt: this.now().toISOString(),
          releases,
        },
      };
    } catch (error) {
      return { status: 'error', error: toBodyError(error) };
    }
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
  );
}

function toTransportError(error: unknown): AppError {
  if (isAbortError(error)) {
    return new AppError(
      'NETWORK',
      'GitHub request timed out',
      { timeout: 'true' },
      { cause: error },
    );
  }
  const message =
    error instanceof Error && error.message ? error.message : 'Could not reach GitHub';
  return new AppError('NETWORK', message, {}, { cause: error });
}

/** Failures while reading a response body that already arrived with a 2xx status. */
function toBodyError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (isAbortError(error)) {
    return toTransportError(error);
  }
  if (error instanceof SyntaxError) {
    return new AppError('BAD_RESPONSE', 'GitHub response is not valid JSON', {}, { cause: error });
  }
  return toTransportError(error);
}
