import type { DownloadTarget } from './download-targets';

/** A regular expression that selects which files of a release are offered for download. */
export interface TargetFilter {
  /** The expression as the user typed it, trimmed. */
  readonly pattern: string;
  readonly regex: RegExp;
}

/** A filter matches file names, not queries; long expressions are almost always a mistake. */
export const TARGET_PATTERN_MAX_LENGTH = 200;

export type TargetPatternCheck =
  | { readonly ok: true; readonly pattern: string | null }
  | { readonly ok: false; readonly message: string };

/** The files of one release after the project's filter was applied. */
export interface SelectedTargets {
  readonly targets: readonly DownloadTarget[];
  /** How many files the release offers before filtering. */
  readonly total: number;
  /** The filter that was applied, or null when there is none. */
  readonly filter: TargetFilter | null;
  /** True when a pattern is stored but cannot be compiled; all files are shown then. */
  readonly invalid: boolean;
}

/**
 * Validates what the user typed. Blank input means "no filter" and is stored as null.
 * Expressions are matched case-insensitively against file names.
 */
export function validateTargetPattern(input: string): TargetPatternCheck {
  const pattern = input.trim();
  if (pattern === '') {
    return { ok: true, pattern: null };
  }
  if (pattern.length > TARGET_PATTERN_MAX_LENGTH) {
    return { ok: false, message: `正则表达式过长（最多 ${TARGET_PATTERN_MAX_LENGTH} 个字符）。` };
  }
  try {
    new RegExp(pattern, 'i');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `正则表达式无效：${reason}` };
  }
  return { ok: true, pattern };
}

/**
 * Compiles a stored pattern. Returns null when there is none or when the stored text is
 * not a valid expression (e.g. after a manual edit of storage): a broken filter must not
 * hide every file.
 */
export function compileTargetPattern(pattern: string | null | undefined): TargetFilter | null {
  const check = validateTargetPattern(pattern ?? '');
  if (!check.ok || check.pattern === null) {
    return null;
  }
  return { pattern: check.pattern, regex: new RegExp(check.pattern, 'i') };
}

/** Targets whose file name matches the filter; every target when there is no filter. */
export function filterTargets(
  targets: readonly DownloadTarget[],
  filter: TargetFilter | null,
): readonly DownloadTarget[] {
  if (filter === null) {
    return targets;
  }
  return targets.filter((target) => filter.regex.test(target.fileName));
}

/** Applies a project's stored pattern to the files of one release. */
export function selectTargets(
  targets: readonly DownloadTarget[],
  pattern: string | null | undefined,
): SelectedTargets {
  if ((pattern ?? '').trim() === '') {
    return { targets, total: targets.length, filter: null, invalid: false };
  }
  const filter = compileTargetPattern(pattern);
  if (filter === null) {
    return { targets, total: targets.length, filter: null, invalid: true };
  }
  return { targets: filterTargets(targets, filter), total: targets.length, filter, invalid: false };
}
