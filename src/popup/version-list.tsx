import { useState } from 'preact/hooks';
import { RELEASES_PER_PAGE } from '../shared/constants';
import type { DownloadTarget } from '../shared/github/download-targets';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import { repoUrl } from '../shared/github/repo-input';
import type { RepoRef } from '../shared/github/repo-input';
import { formatDate } from '../shared/ui/format';
import { TargetList } from './target-list';

interface VersionListProps {
  readonly repo: RepoRef;
  readonly versions: readonly ReleaseSummary[];
  readonly disabled: boolean;
  readonly onDownload: (target: DownloadTarget, release: ReleaseSummary) => void;
}

/** Every published release, newest first; a version expands into its download buttons. */
export function VersionList({ repo, versions, disabled, onDownload }: VersionListProps) {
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
      {versions.length === 0 ? (
        <p class="muted">该仓库还没有发布版本。</p>
      ) : (
        <ul class="version-list">
          {versions.map((version) => {
            const isOpen = expanded.has(version.id);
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
                  <TargetList
                    repo={repo}
                    release={version}
                    disabled={disabled}
                    onDownload={onDownload}
                  />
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
