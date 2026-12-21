import type { TargetedMouseEvent } from 'preact';
import type { DownloadTarget } from '../shared/github/download-targets';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import { formatSize } from '../shared/ui/format';

interface TargetListProps {
  /** The files to offer; already filtered by the project's pattern when it has one. */
  readonly targets: readonly DownloadTarget[];
  readonly release: ReleaseSummary;
  readonly disabled: boolean;
  readonly onDownload: (target: DownloadTarget, release: ReleaseSummary) => void;
}

/** One download button per file of a release that passed the project's filter. */
export function TargetList({ targets, release, disabled, onDownload }: TargetListProps) {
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
