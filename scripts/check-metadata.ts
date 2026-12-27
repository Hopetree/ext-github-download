import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { findMetadataProblems, firstHeading, latestChangelogVersion } from './lib/metadata.ts';
import type { ProjectMetadata } from './lib/metadata.ts';

/**
 * Fails unless the project identity is consistent everywhere: directory name, npm name,
 * README and CHANGELOG titles (project name), manifest display name and version, the newest
 * CHANGELOG entry — and, when the workflow was started by pushing a tag, the tag itself.
 *
 * The manifest (`public/manifest.json`) is the single source for the display name and
 * version; nothing is hard-coded here or in the workflow.
 */
const root = resolve(import.meta.dirname, '..');

function readText(relativePath: string): string | null {
  try {
    return readFileSync(resolve(root, relativePath), 'utf8');
  } catch {
    return null;
  }
}

function readJson(relativePath: string): Record<string, unknown> | null {
  const text = readText(relativePath);
  if (text === null) {
    return null;
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function main(): number {
  const packageJson = readJson('package.json');
  const manifest = readJson('public/manifest.json');
  const readme = readText('README.md');
  const changelog = readText('CHANGELOG.md');

  const problems: string[] = [];
  if (!packageJson) {
    problems.push('package.json is missing or not valid JSON');
  }
  if (!manifest) {
    problems.push('public/manifest.json is missing or not valid JSON');
  }
  if (readme === null) {
    problems.push('README.md is missing');
  }
  if (changelog === null) {
    problems.push('CHANGELOG.md is missing');
  }

  if (packageJson && manifest) {
    const metadata: ProjectMetadata = {
      directoryName: basename(root),
      packageName: text(packageJson.name),
      packageVersion: text(packageJson.version),
      manifestName: text(manifest.name),
      manifestVersion: text(manifest.version),
      manifestShortName: typeof manifest.short_name === 'string' ? manifest.short_name : null,
      readmeTitle: readme === null ? null : firstHeading(readme),
      changelogTitle: changelog === null ? null : firstHeading(changelog),
      changelogLatestVersion: changelog === null ? null : latestChangelogVersion(changelog),
      refType: process.env.GITHUB_REF_TYPE ?? null,
      refName: process.env.GITHUB_REF_NAME ?? null,
    };
    problems.push(...findMetadataProblems(metadata));
  }

  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`check-metadata: ${problem}`);
    }
    console.error(`check-metadata: ${problems.length} problem(s) found`);
    return 1;
  }

  const projectName = basename(root);
  const displayName = text(manifest?.name);
  const version = text(manifest?.version);
  const ref =
    process.env.GITHUB_REF_TYPE === 'tag' ? `tag ${process.env.GITHUB_REF_NAME}` : 'not a tag';
  console.log(
    `check-metadata: project "${projectName}" (display name "${displayName}") version ${version} is consistent everywhere (${ref})`,
  );
  return 0;
}

process.exitCode = main();
