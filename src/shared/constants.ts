export const GITHUB_HOST = 'github.com';
export const GITHUB_API_BASE_URL = 'https://api.github.com';

/**
 * Pinned GitHub REST API version. Requests without this header fall back to an older
 * version with a scheduled end of support, so the version is requested explicitly.
 */
export const GITHUB_API_VERSION = '2026-03-10';

/** GitHub returns at most 100 releases per page; the version picker shows the newest page. */
export const RELEASES_PER_PAGE = 100;

/** Unauthenticated GitHub REST API limit is 60 requests per hour, so requests time out early. */
export const GITHUB_REQUEST_TIMEOUT_MS = 20_000;

/**
 * Anonymous requests count against the hourly GitHub rate limit even when GitHub answers
 * `304 Not Modified` (measured), so a cached release list is not revalidated more often
 * than this.
 */
export const RELEASE_CACHE_TTL_MS = 30 * 60 * 1000;

/** Every persisted document carries this version; see `document-store.ts` for the migration path. */
export const STORAGE_SCHEMA_VERSION = 1;

export const STORAGE_KEYS = {
  projects: 'projects',
  releaseCache: 'releaseCache',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];
