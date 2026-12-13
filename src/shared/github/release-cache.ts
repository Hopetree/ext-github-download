import * as v from 'valibot';
import { RELEASE_CACHE_TTL_MS } from '../constants';
import { IsoTimestampSchema } from '../storage/schema-primitives';
import { ReleaseSummarySchema } from './release-mapper';

/**
 * One cached GitHub release query (latest release, or the release list) together with the
 * `ETag` used to revalidate it and the time of the last confirmation by GitHub.
 */
export const CachedReleasesSchema = v.object({
  etag: v.nullable(v.string()),
  fetchedAt: IsoTimestampSchema,
  releases: v.array(ReleaseSummarySchema),
});

export type CachedReleases = v.InferOutput<typeof CachedReleasesSchema>;

/**
 * Anonymous GitHub requests count against the rate limit even when GitHub answers
 * `304 Not Modified`, so cached data is only revalidated after this age.
 */
export function isCacheFresh(
  cache: CachedReleases | null | undefined,
  nowMs: number,
): cache is CachedReleases {
  if (!cache) {
    return false;
  }
  const age = nowMs - Date.parse(cache.fetchedAt);
  // A negative age means the clock moved backwards after caching; revalidate instead of
  // trusting the entry for as long as it takes the clock to catch up.
  return age >= 0 && age < RELEASE_CACHE_TTL_MS;
}
