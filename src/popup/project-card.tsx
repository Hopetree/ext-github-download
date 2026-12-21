import type { TargetedMouseEvent } from 'preact';
import type { DownloadTarget } from '../shared/github/download-targets';
import { listDownloadTargets } from '../shared/github/download-targets';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import { repoUrl } from '../shared/github/repo-input';
import { selectTargets } from '../shared/github/target-pattern';
import type { Project } from '../shared/storage/projects-repository';
import { projectFullName, projectRepo } from '../shared/storage/projects-repository';
import { ErrorNotice } from '../shared/ui/error-notice';
import { formatAge, formatDate } from '../shared/ui/format';
import type { ProjectUi } from './popup-state';
import { TargetList } from './target-list';
import { VersionList } from './version-list';

interface ProjectCardProps {
  readonly project: Project;
  readonly ui: ProjectUi;
  readonly latest: ReleaseSummary | undefined;
  /** When GitHub last confirmed the shown release; null when it was never requested. */
  readonly latestFetchedAt: string | null;
  readonly versions: readonly ReleaseSummary[] | undefined;
  readonly onRefresh: (project: Project) => void;
  readonly onDownload: (project: Project, release: ReleaseSummary, target: DownloadTarget) => void;
  readonly onToggleVersions: (project: Project) => void;
  readonly onRefreshVersions: (project: Project) => void;
  /** Opens the options page, where the project's file-name pattern is edited. */
  readonly onEditFilter: () => void;
}

export function ProjectCard({
  project,
  ui,
  latest,
  latestFetchedAt,
  versions,
  onRefresh,
  onDownload,
  onToggleVersions,
  onRefreshVersions,
  onEditFilter,
}: ProjectCardProps) {
  const repo = projectRepo(project);
  const busy = ui.downloading;
  const selection = selectTargets(latest ? listDownloadTargets(repo, latest) : [], project.pattern);

  return (
    <li class="project">
      <div class="section-header">
        <a class="project-name" href={repoUrl(repo)} target="_blank" rel="noopener noreferrer">
          {projectFullName(project)}
        </a>
        <span class="actions">
          <button
            type="button"
            class="link"
            disabled={ui.refreshing}
            onClick={(event: TargetedMouseEvent<HTMLButtonElement>) => {
              event.preventDefault();
              onRefresh(project);
            }}
          >
            {ui.refreshing ? '刷新中…' : '刷新'}
          </button>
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
            <span class="release-date muted">{formatDate(latest.publishedAt)}</span>
            {latestFetchedAt ? (
              <span class="release-updated muted">
                · 更新于 {formatAge(latestFetchedAt, Date.now())}
              </span>
            ) : null}
          </p>
          {ui.latestError ? (
            <ErrorNotice error={ui.latestError} note="下面显示的是上次获取到的数据。" />
          ) : null}
          {selection.invalid ? (
            <p class="filter-line filter-invalid">
              <span>匹配规则无效（{project.pattern}），已显示全部文件。</span>
              <button type="button" class="link" onClick={onEditFilter}>
                修改匹配规则
              </button>
            </p>
          ) : selection.filter ? (
            <p class="filter-line muted">
              <span>
                匹配 <code>{selection.filter.pattern}</code>：显示 {selection.targets.length}/
                {selection.total} 个文件
              </span>
            </p>
          ) : null}
          {selection.targets.length > 0 ? (
            <TargetList
              targets={selection.targets}
              release={latest}
              disabled={busy}
              onDownload={(target, release) => onDownload(project, release, target)}
            />
          ) : (
            <p class="filter-empty muted">
              <span>
                没有匹配「{selection.filter?.pattern}」的文件（共 {selection.total} 个）。
              </span>
              <button type="button" class="link" onClick={onEditFilter}>
                修改匹配规则
              </button>
            </p>
          )}
        </div>
      ) : ui.latestError ? (
        <div class="release">
          <ErrorNotice error={ui.latestError} note="点「刷新」重试。" />
        </div>
      ) : (
        <p class="muted">
          {ui.refreshing ? '正在获取最新版本…' : '尚未获取过数据，点「刷新」获取。'}
        </p>
      )}

      {ui.versionsError ? <ErrorNotice error={ui.versionsError} /> : null}
      {ui.versions !== 'closed' && versions ? (
        <VersionList
          repo={repo}
          versions={versions}
          pattern={project.pattern}
          disabled={busy}
          refreshing={ui.versions === 'loading'}
          onRefresh={() => onRefreshVersions(project)}
          onDownload={(target, release) => onDownload(project, release, target)}
        />
      ) : null}
    </li>
  );
}
