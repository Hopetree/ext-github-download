import { describe, expect, it, vi } from 'vitest';
import { GITHUB_API_BASE_URL, GITHUB_API_VERSION, RELEASES_PER_PAGE } from '../constants';
import { GithubClient } from './github-client';
import type { CachedReleases } from './release-cache';

const repo = { owner: 'octocat', repo: 'Hello-World' };
const now = () => new Date('2026-06-01T12:00:00.000Z');

const asset = {
  id: 11,
  name: 'app-1.0.0.zip',
  size: 2048,
  browser_download_url:
    'https://github.com/octocat/Hello-World/releases/download/v1.0.0/app-1.0.0.zip',
};

const release = (id: number, tag: string, extra: Record<string, unknown> = {}) => ({
  id,
  tag_name: tag,
  name: `Release ${tag}`,
  draft: false,
  prerelease: false,
  published_at: '2026-01-02T03:04:05Z',
  assets: [asset],
  ...extra,
});

const cached: CachedReleases = {
  etag: 'W/"abc"',
  fetchedAt: '2026-05-01T00:00:00.000Z',
  releases: [],
};

function json(payload: unknown, headers: Record<string, string> = {}): Response {
  return Response.json(payload, { status: 200, headers });
}

function clientWith(fetchImpl: typeof fetch): GithubClient {
  return new GithubClient({ fetchImpl, now });
}

describe('GithubClient', () => {
  it('maps a 200 from the latest endpoint and stores the ETag', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json(release(1, 'v1.0.0'), { etag: 'W/"latest-1"' }));

    const result = await clientWith(fetchImpl).fetchLatestRelease(repo);

    expect(result).toMatchObject({
      status: 'updated',
      cache: {
        etag: 'W/"latest-1"',
        fetchedAt: '2026-06-01T12:00:00.000Z',
        releases: [{ id: 1, tag: 'v1.0.0', assets: [{ name: 'app-1.0.0.zip' }] }],
      },
    });
  });

  it('requests the latest endpoint with the pinned API version and no credentials', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json(release(1, 'v1.0.0')));

    await clientWith(fetchImpl).fetchLatestRelease(repo);

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(`${GITHUB_API_BASE_URL}/repos/octocat/Hello-World/releases/latest`);
    const headers = new Headers(init?.headers);
    expect(headers.get('accept')).toBe('application/vnd.github+json');
    expect(headers.get('x-github-api-version')).toBe(GITHUB_API_VERSION);
    expect(headers.has('authorization')).toBe(false);
    expect(headers.has('if-none-match')).toBe(false);
    expect(init?.cache).toBe('no-store');
  });

  it('requests one page of the release list with the configured page size', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json([release(1, 'v1.0.0')]));

    await clientWith(fetchImpl).fetchReleases(repo);

    const [url] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(
      `${GITHUB_API_BASE_URL}/repos/octocat/Hello-World/releases?per_page=${RELEASES_PER_PAGE}`,
    );
  });

  it('percent-encodes the owner and repository path segments', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json(release(1, 'v1.0.0')));

    await clientWith(fetchImpl).fetchLatestRelease({ owner: 'a b', repo: 'c/d' });

    const [url] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(`${GITHUB_API_BASE_URL}/repos/a%20b/c%2Fd/releases/latest`);
  });

  it('revalidates with If-None-Match when a cached ETag exists', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 304, headers: { etag: 'W/"abc"' } }));

    const result = await clientWith(fetchImpl).fetchLatestRelease(repo, cached);

    expect(new Headers(fetchImpl.mock.calls[0]?.[1]?.headers).get('if-none-match')).toBe('W/"abc"');
    expect(result).toEqual({
      status: 'not-modified',
      cache: { ...cached, fetchedAt: '2026-06-01T12:00:00.000Z' },
    });
  });

  it('treats a 304 without a cached entry as a bad response', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 304 }));

    const result = await clientWith(fetchImpl).fetchLatestRelease(repo);

    expect(result).toMatchObject({ status: 'error', error: { code: 'BAD_RESPONSE' } });
  });

  it('drops drafts from the release list', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json([release(1, 'v1.0.0'), release(2, 'v1.1.0', { draft: true })]));

    const result = await clientWith(fetchImpl).fetchReleases(repo);

    expect(result.status === 'updated' && result.cache.releases.map((r) => r.tag)).toEqual([
      'v1.0.0',
    ]);
  });

  it.each([
    [404, {}, 'NOT_FOUND'],
    [403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1797145878' }, 'RATE_LIMITED'],
    [429, { 'retry-after': '60' }, 'RATE_LIMITED'],
    [403, { 'x-ratelimit-remaining': '42' }, 'FORBIDDEN'],
    [500, {}, 'HTTP_ERROR'],
  ] as const)('maps HTTP %s (%j) to %s', async (status, headers, code) => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status, headers }));

    const result = await clientWith(fetchImpl).fetchLatestRelease(repo);

    expect(result.status === 'error' && result.error.code).toBe(code);
  });

  it('reports the rate-limit reset time read from the response headers', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1797145878' },
      }),
    );

    const result = await clientWith(fetchImpl).fetchLatestRelease(repo);

    expect(result.status === 'error' && result.error.details).toEqual({
      status: 403,
      resetAt: 1_797_145_878_000,
    });
  });

  it('reports a network failure', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));

    const result = await clientWith(fetchImpl).fetchLatestRelease(repo);

    expect(result).toMatchObject({ status: 'error', error: { code: 'NETWORK' } });
  });

  it('reports a timeout as a network failure with a timeout marker', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new DOMException('The operation was aborted.', 'AbortError'));

    const result = await clientWith(fetchImpl).fetchLatestRelease(repo);

    expect(result).toMatchObject({
      status: 'error',
      error: { code: 'NETWORK', details: { timeout: 'true' } },
    });
  });

  it('reports a payload that is not a release', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json({ message: 'nope' }));

    const result = await clientWith(fetchImpl).fetchLatestRelease(repo);

    expect(result).toMatchObject({ status: 'error', error: { code: 'BAD_RESPONSE' } });
  });

  it('reports a body that is not valid JSON', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('<html>502 Bad Gateway</html>', { status: 200 }));

    const result = await clientWith(fetchImpl).fetchLatestRelease(repo);

    expect(result).toMatchObject({ status: 'error', error: { code: 'BAD_RESPONSE' } });
  });

  it('never throws for a failing request', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(() => {
      throw new Error('sync failure inside fetch');
    });

    await expect(clientWith(fetchImpl).fetchReleases(repo, cached)).resolves.toBeDefined();
  });

  it('calls the global fetch unbound, as browsers require', async () => {
    // Browsers throw "Illegal invocation" when fetch is called with anything but the global
    // object as `this`; Node does not, so this test enforces it explicitly.
    const strictFetch = vi.fn(function (this: unknown) {
      if (this !== undefined) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      return Promise.resolve(json(release(1, 'v1.0.0')));
    });
    vi.stubGlobal('fetch', strictFetch);
    try {
      const result = await new GithubClient({ now }).fetchLatestRelease(repo);

      expect(result.status).toBe('updated');
      expect(strictFetch).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('GithubClient access token', () => {
  const token = 'github_pat_11ABCDEFG0exampleTokenValue';

  function clientWithToken(fetchImpl: typeof fetch, value: string | null): GithubClient {
    return new GithubClient({ fetchImpl, now, getToken: async () => value });
  }

  it('sends the token as a Bearer header on release requests', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json(release(1, 'v1.0.0')));

    await clientWithToken(fetchImpl, token).fetchLatestRelease(repo);

    const headers = new Headers(fetchImpl.mock.calls[0]?.[1]?.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${token}`);
  });

  it('sends no Authorization header without a token', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json(release(1, 'v1.0.0')));

    await clientWithToken(fetchImpl, null).fetchLatestRelease(repo);

    expect(new Headers(fetchImpl.mock.calls[0]?.[1]?.headers).has('authorization')).toBe(false);
  });

  it('falls back to an anonymous request when the token store fails', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json(release(1, 'v1.0.0')));
    const client = new GithubClient({
      fetchImpl,
      now,
      getToken: () => Promise.reject(new Error('storage unavailable')),
    });

    const result = await client.fetchLatestRelease(repo);

    expect(result.status).toBe('updated');
    expect(new Headers(fetchImpl.mock.calls[0]?.[1]?.headers).has('authorization')).toBe(false);
  });

  it('reports a 401 as UNAUTHORIZED so the token can be replaced', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }));

    const result = await clientWithToken(fetchImpl, 'bad-token').fetchLatestRelease(repo);

    expect(result).toMatchObject({ status: 'error', error: { code: 'UNAUTHORIZED' } });
  });

  it('checks a token by asking GitHub for its login', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json({ login: 'octocat' }));

    const check = await clientWith(fetchImpl).verifyToken(token);

    expect(check).toEqual({ ok: true, login: 'octocat' });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://api.github.com/user');
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${token}`);
  });

  it('reports an invalid token without throwing', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }));

    const check = await clientWith(fetchImpl).verifyToken('bad-token');

    expect(check).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });
  });

  it('reports a non-JSON /user answer as BAD_RESPONSE', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('nope', { status: 200 }));

    const check = await clientWith(fetchImpl).verifyToken(token);

    expect(check).toMatchObject({ ok: false, error: { code: 'BAD_RESPONSE' } });
  });
});
