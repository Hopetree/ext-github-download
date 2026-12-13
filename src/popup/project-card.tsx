import type { TargetedMouseEvent } from 'preact';
import type { DownloadTarget } from '../shared/github/download-targets';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import { repoUrl } from '../shared/github/repo-input';
import type { Project } from '../shared/storage/projects-repository';
import { projectFullName, projectRepo } from '../shared/storage/projects-repository';
import { ErrorNotice } from '../shared/ui/error-notice';
import { formatDate } from '../shared/ui/format';
import type { ProjectUi } from './popup-state';
import { TargetList } from './target-list';
import { VersionList } from './version-list';

interface ProjectCardProps {
  readonly project: Project;
  readonly ui: ProjectUi;
  readonly latest: ReleaseSummary | undefined;
  readonly versions: readonly ReleaseSummary[] | undefined;
  readonly onDownload: (project: Project, release: ReleaseSummary, target: DownloadTarget) => void;
  readonly onToggleVersions: (project: Project) => void;
  readonly onRetry: (project: Project) => void;
}

export function ProjectCard({
  project,
  ui,
  latest,
  versions,
  onDownload,
  onToggleVersions,
  onRetry,
}: ProjectCardProps) {
  const repo = projectRepo(project);
  const busy = ui.downloading;

  return (
    <li class="project">
      <div class="section-header">
        <a class="project-name" href={repoUrl(repo)} target="_blank" rel="noopener noreferrer">
          {projectFullName(project)}
        </a>
        <span class="actions">
          {ui.refreshing ? <span class="muted">更新中…</span> : null}
          <button
            type="button"
            class="link"
            aria-expanded={ui.versions === 'open'}
            disabled={ui.versions === 'loading'}
            onClick={(event: TargetedMouseEvent<HTMLButtonElement>) => {
              event.preventDefault();
              onToggleVersions(project);
            }}
          >
            {ui.versions === 'loading' ? '读取版本…' : '选择版本'}
          </button>
        </span>
      </div>

      {latest ? (
        <div class="release">
          <p class="release-line">
            <span class="release-label">最新版本</span>
            <span class="release-tag">{latest.tag}</span>
            {latest.prerelease ? <span class="tag">预发布</span> : null}
            <span class="muted">{formatDate(latest.publishedAt)}</span>
          </p>
          {ui.latestError ? (
            <ErrorNotice
              error={ui.latestError}
              note={
                ui.latestUnverified
                  ? '未能确认下面这个版本是否仍为最新。再次点击即可下载它。'
                  : '下面显示的是之前缓存的版本。'
              }
            />
          ) : null}
          <TargetList
            repo={repo}
            release={latest}
            disabled={busy}
            onDownload={(target, release) => onDownload(project, release, target)}
          />
        </div>
      ) : ui.latestError ? (
        <div class="release">
          <ErrorNotice error={ui.latestError} />
          <p class="actions">
            <button
              type="button"
              onClick={(event: TargetedMouseEvent<HTMLButtonElement>) => {
                event.preventDefault();
                onRetry(project);
              }}
            >
              重试
            </button>
          </p>
        </div>
      ) : (
        <p class="muted">{ui.refreshing ? '正在获取最新版本…' : '等待获取最新版本…'}</p>
      )}

      {ui.versionsError ? <ErrorNotice error={ui.versionsError} /> : null}
      {ui.versions === 'open' && versions ? (
        <VersionList
          repo={repo}
          versions={versions}
          disabled={busy}
          onDownload={(target, release) => onDownload(project, release, target)}
        />
      ) : null}
    </li>
  );
}
