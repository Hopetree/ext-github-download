import * as v from 'valibot';
import { AppError } from '../errors';

/** Fields of a GitHub REST release asset that the extension relies on. */
const GithubAssetSchema = v.object({
  id: v.number(),
  name: v.pipe(v.string(), v.minLength(1)),
  size: v.number(),
  browser_download_url: v.pipe(v.string(), v.url()),
});

/** Fields of a GitHub REST release that the extension relies on. */
const GithubReleaseSchema = v.object({
  id: v.number(),
  tag_name: v.pipe(v.string(), v.minLength(1)),
  name: v.nullable(v.string()),
  draft: v.boolean(),
  prerelease: v.boolean(),
  published_at: v.nullable(v.string()),
  assets: v.array(GithubAssetSchema),
});

/** A release asset as stored and rendered by the extension. */
export const AssetSummarySchema = v.object({
  id: v.number(),
  name: v.pipe(v.string(), v.minLength(1)),
  size: v.number(),
  downloadUrl: v.pipe(v.string(), v.url()),
});

/** A release as stored and rendered by the extension. */
export const ReleaseSummarySchema = v.object({
  id: v.number(),
  tag: v.pipe(v.string(), v.minLength(1)),
  name: v.nullable(v.string()),
  prerelease: v.boolean(),
  publishedAt: v.nullable(v.string()),
  assets: v.array(AssetSummarySchema),
});

export type AssetSummary = v.InferOutput<typeof AssetSummarySchema>;
export type ReleaseSummary = v.InferOutput<typeof ReleaseSummarySchema>;

interface ParsedRelease {
  summary: ReleaseSummary;
  draft: boolean;
}

/** Converts the payload of `GET /repos/{owner}/{repo}/releases/latest`. */
export function toReleaseSummary(input: unknown): ReleaseSummary {
  return parseGithubRelease(input).summary;
}

/** Converts the payload of `GET /repos/{owner}/{repo}/releases`; drafts are never shown. */
export function toReleaseSummaries(input: unknown): ReleaseSummary[] {
  if (!Array.isArray(input)) {
    throw new AppError('BAD_RESPONSE', 'Expected an array of GitHub releases');
  }
  return input
    .map(parseGithubRelease)
    .filter((release) => !release.draft)
    .map((release) => release.summary);
}

function parseGithubRelease(input: unknown): ParsedRelease {
  const result = v.safeParse(GithubReleaseSchema, input);
  if (!result.success) {
    throw new AppError('BAD_RESPONSE', 'Unexpected GitHub release payload', {
      issueCount: result.issues.length,
    });
  }
  const release = result.output;
  return {
    draft: release.draft,
    summary: {
      id: release.id,
      tag: release.tag_name,
      name: release.name,
      prerelease: release.prerelease,
      publishedAt: release.published_at,
      assets: release.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        downloadUrl: asset.browser_download_url,
      })),
    },
  };
}
