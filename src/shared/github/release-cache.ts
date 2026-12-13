import * as v from 'valibot';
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
