import { useState } from 'preact/hooks';
import { RELEASES_PER_PAGE } from '../shared/constants';
import type { DownloadTarget } from '../shared/github/download-targets';
import { listDownloadTargets } from '../shared/github/download-targets';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import { repoUrl } from '../shared/github/repo-input';
import type { RepoRef } from '../shared/github/repo-input';
import { selectTargets } from '../shared/github/target-pattern';
import { formatDate } from '../shared/ui/format';
import { TargetList } from './target-list';

interface VersionListProps {
  readonly repo: RepoRef;
  readonly versions: readonly ReleaseSummary[];
  /** The project's file-name pattern; applied to every version. */
  readonly pattern: string | null;
  readonly disabled: boolean;
  readonly refreshing: boolean;
  /** Asks GitHub for the newest list; the only way the stored list is updated. */
  readonly onRefresh: () => void;
  readonly onDownload: (target: DownloadTarget, release: ReleaseSummary) => void;
}

/** The stored releases, newest first; a version expands into its download buttons. */
export function VersionList({
  repo,
  versions,
  pattern,
  disabled,
  refreshing,
  onRefresh,
  onDownload,
}: VersionListProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set());

  function toggle(releaseId: number): void {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(releaseId)) {
        next.delete(releaseId);
      } else {
        next.add(releaseId);
      }
      return next;
    });
  }

  return (
    <div class="versions">
      <div class="version-header">
        <span class="muted">已缓存的版本列表，共 {versions.length} 个</span>
        <button type="button" class="link" disabled={refreshing} onClick={onRefresh}>
          {refreshing ? '刷新中…' : '刷新版本列表'}
        </button>
      </div>
      {versions.length === 0 ? (
        <p class="muted">该仓库还没有发布版本。</p>
      ) : (
        <ul class="version-list">
          {versions.map((version) => {
            const isOpen = expanded.has(version.id);
            const selection = selectTargets(listDownloadTargets(repo, version), pattern);
            return (
              <li key={version.id} class="version">
                <button
                  type="button"
                  class="version-toggle"
                  aria-expanded={isOpen}
                  onClick={() => toggle(version.id)}
                >
                  <span class="release-tag">{version.tag}</span>
                  {version.prerelease ? <span class="tag">预发布</span> : null}
                  <span class="muted">{formatDate(version.publishedAt)}</span>
                </button>
                {isOpen ? (
                  selection.targets.length > 0 ? (
                    <TargetList
                      targets={selection.targets}
                      release={version}
                      disabled={disabled}
                      onDownload={onDownload}
                    />
                  ) : (
                    <p class="filter-empty muted">
                      没有匹配「{selection.filter?.pattern}」的文件（共 {selection.total} 个）。
                    </p>
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {versions.length >= RELEASES_PER_PAGE ? (
        <p class="hint">
          仅显示最近的 {RELEASES_PER_PAGE} 个版本，
          <a href={`${repoUrl(repo)}/releases`} target="_blank" rel="noopener noreferrer">
            在 GitHub 查看全部
          </a>
          。
        </p>
      ) : null}
    </div>
  );
}
