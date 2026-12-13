import type { TargetedMouseEvent } from 'preact';
import { listDownloadTargets } from '../shared/github/download-targets';
import type { DownloadTarget } from '../shared/github/download-targets';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import type { RepoRef } from '../shared/github/repo-input';
import { formatSize } from '../shared/ui/format';

interface TargetListProps {
  readonly repo: RepoRef;
  readonly release: ReleaseSummary;
  readonly disabled: boolean;
  readonly onDownload: (target: DownloadTarget, release: ReleaseSummary) => void;
}

/** One download button per file a release offers. */
export function TargetList({ repo, release, disabled, onDownload }: TargetListProps) {
  const targets = listDownloadTargets(repo, release);
  return (
    <ul class="targets">
      {targets.map((target) => (
        <li key={`${target.kind}:${target.fileName}`} class="target">
          <button
            type="button"
            class={targets.length === 1 ? 'primary target-button' : 'target-button'}
            disabled={disabled}
            title={describeTarget(target)}
            onClick={(event: TargetedMouseEvent<HTMLButtonElement>) => {
              event.preventDefault();
              onDownload(target, release);
            }}
          >
            {describeTarget(target)}
          </button>
          {target.size === null ? null : (
            <span class="target-size muted">{formatSize(target.size)}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function describeTarget(target: DownloadTarget): string {
  return target.kind === 'source'
    ? `源码包（${target.url.endsWith('.tar.gz') ? 'tar.gz' : 'zip'}）`
    : target.fileName;
}
