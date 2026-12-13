import type { AppError } from '../shared/errors';
import { isCacheFresh } from '../shared/github/release-cache';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import { repoKey } from '../shared/github/repo-input';
import type { Project } from '../shared/storage/projects-repository';
import { projectRepo } from '../shared/storage/projects-repository';
import type { ReleaseCacheEntry } from '../shared/storage/release-cache-repository';
import type { UiServices } from '../shared/ui/services';

export type VersionsStatus = 'closed' | 'loading' | 'open';

/** Transient per-project view state of the popup; nothing here is persisted. */
export interface ProjectUi {
  readonly refreshing: boolean;
  readonly latestError: AppError | null;
  /** Set after GitHub could not confirm the latest release; the cached one is offered as such. */
  readonly latestUnverified: boolean;
  readonly versions: VersionsStatus;
  readonly versionsError: AppError | null;
  readonly downloading: boolean;
}

export const idleProjectUi: ProjectUi = {
  refreshing: false,
  latestError: null,
  latestUnverified: false,
  versions: 'closed',
  versionsError: null,
  downloading: false,
};

export type UiByProject = ReadonlyMap<string, ProjectUi>;

/** Everything the popup reads from storage; reloaded whenever one of the keys changes. */
export interface PopupSnapshot {
  readonly projects: readonly Project[];
  readonly cache: ReadonlyMap<string, ReleaseCacheEntry>;
}

type SnapshotServices = Pick<UiServices, 'projects' | 'releaseCache'>;

export async function loadPopupSnapshot(services: SnapshotServices): Promise<PopupSnapshot> {
  const [projects, entries] = await Promise.all([
    services.projects.list(),
    services.releaseCache.listEntries(),
  ]);
  return { projects, cache: new Map(Object.entries(entries)) };
}

function cacheEntry(snapshot: PopupSnapshot, project: Project): ReleaseCacheEntry | undefined {
  return snapshot.cache.get(repoKey(projectRepo(project)));
}

export function cachedLatest(
  snapshot: PopupSnapshot,
  project: Project,
): ReleaseSummary | undefined {
  return cacheEntry(snapshot, project)?.latest?.releases[0];
}

export function cachedVersions(
  snapshot: PopupSnapshot,
  project: Project,
): readonly ReleaseSummary[] | undefined {
  return cacheEntry(snapshot, project)?.list?.releases;
}

/** The latest-release cache a request should revalidate with, when there is one. */
export function latestCache(snapshot: PopupSnapshot, project: Project) {
  return cacheEntry(snapshot, project)?.latest;
}

export function listCache(snapshot: PopupSnapshot, project: Project) {
  return cacheEntry(snapshot, project)?.list;
}

/** Projects whose latest-release cache is missing or older than the cache TTL. */
export function projectsNeedingRefresh(snapshot: PopupSnapshot, nowMs: number): readonly Project[] {
  return snapshot.projects.filter(
    (project) => !isCacheFresh(latestCache(snapshot, project), nowMs),
  );
}
