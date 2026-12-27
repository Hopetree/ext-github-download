/** One to four dot-separated integers, as Chrome requires for `manifest.version`. */
export const CHROME_VERSION_PATTERN = /^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){0,3}$/;

const SHORT_NAME_MAX_LENGTH = 12;

export interface ProjectMetadata {
  /** Name of the directory the project lives in: the one and only project name. */
  readonly directoryName: string;
  readonly packageName: string;
  readonly packageVersion: string;
  /** Display name shown in the browser, independent of the project name. */
  readonly manifestName: string;
  readonly manifestVersion: string;
  readonly manifestShortName: string | null;
  /** Text of the first level-one heading, without the `# `. */
  readonly readmeTitle: string | null;
  readonly changelogTitle: string | null;
  /** Newest `## [x.y.z]` heading of the changelog that is not "Unreleased". */
  readonly changelogLatestVersion: string | null;
  /** `GITHUB_REF_TYPE` when the workflow run was started by pushing a tag. */
  readonly refType: string | null;
  /** `GITHUB_REF_NAME`, e.g. `v1.2.3` for a tag. */
  readonly refName: string | null;
}

/**
 * The only normalization allowed between the directory name and the npm package name:
 * lowercase, and runs of whitespace become single hyphens. Everything else must stay as is.
 */
export function normalizePackageName(directoryName: string): string {
  return directoryName.toLowerCase().replace(/\s+/g, '-');
}

/** Text of the first level-one heading; `null` when the document has none. */
export function firstHeading(markdown: string): string | null {
  const match = /^# (.+?)\s*$/m.exec(markdown);
  return match?.[1] ?? null;
}

/** Newest version heading of a Keep a Changelog document, ignoring `Unreleased`. */
export function latestChangelogVersion(markdown: string): string | null {
  for (const match of markdown.matchAll(/^## \[([^\]\s]+)\][^\n]*$/gm)) {
    const label = match[1];
    if (label && label.toLowerCase() !== 'unreleased') {
      return label;
    }
  }
  return null;
}

/**
 * Every way the project identity can drift apart. Returns human readable problems; an empty
 * list means the project name (directory, npm name, docs), the manifest display name and
 * version, and the pushed tag all agree.
 */
export function findMetadataProblems(metadata: ProjectMetadata): string[] {
  const problems: string[] = [];
  const { manifestVersion } = metadata;

  if (!CHROME_VERSION_PATTERN.test(manifestVersion)) {
    problems.push(
      `manifest version "${manifestVersion}" is not one to four dot-separated integers as Chrome requires`,
    );
  }
  if (manifestVersion !== metadata.packageVersion) {
    problems.push(
      `manifest version ${manifestVersion} differs from package.json version ${metadata.packageVersion}`,
    );
  }
  if (metadata.manifestName.length === 0) {
    problems.push('manifest.json must declare a non-empty display name');
  }
  const expectedPackageName = normalizePackageName(metadata.directoryName);
  if (metadata.packageName !== expectedPackageName) {
    problems.push(
      `package.json name "${metadata.packageName}" differs from the name derived from the directory "${expectedPackageName}"`,
    );
  }
  if (
    metadata.manifestShortName !== null &&
    [...metadata.manifestShortName].length > SHORT_NAME_MAX_LENGTH
  ) {
    problems.push(
      `manifest short_name "${metadata.manifestShortName}" is longer than ${SHORT_NAME_MAX_LENGTH} characters`,
    );
  }
  if (metadata.changelogLatestVersion === null) {
    problems.push('CHANGELOG.md has no version heading of the form "## [x.y.z]"');
  } else if (metadata.changelogLatestVersion !== manifestVersion) {
    problems.push(
      `the newest CHANGELOG.md entry is ${metadata.changelogLatestVersion} but the manifest version is ${manifestVersion}`,
    );
  }
  for (const [file, title] of [
    ['README.md', metadata.readmeTitle],
    ['CHANGELOG.md', metadata.changelogTitle],
  ] as const) {
    if (title === null) {
      problems.push(`${file} has no level-one heading`);
    } else if (!title.includes(metadata.directoryName)) {
      problems.push(
        `the level-one heading of ${file} does not contain the project name "${metadata.directoryName}"`,
      );
    }
  }
  if (metadata.refType === 'tag' && metadata.refName !== `v${manifestVersion}`) {
    problems.push(
      `the pushed tag "${metadata.refName}" does not match the manifest version (v${manifestVersion})`,
    );
  }
  return problems;
}
