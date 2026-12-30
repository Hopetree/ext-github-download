import { useCallback, useRef, useState } from 'preact/hooks';
import { STORAGE_KEYS } from '../shared/constants';
import { AppError } from '../shared/errors';
import { resolveDownloadUrl } from '../shared/github/download-mirror';
import type { DownloadTarget } from '../shared/github/download-targets';
import { repoKey } from '../shared/github/repo-input';
import { refreshSequentially } from '../shared/github/sequential-refresh';
import type { Project } from '../shared/storage/projects-repository';
import { projectRepo } from '../shared/storage/projects-repository';
import { AddProjectForm } from '../shared/ui/add-project-form';
import { ErrorNotice } from '../shared/ui/error-notice';
import { describeError } from '../shared/ui/error-text';
import type { Notice } from '../shared/ui/notice';
import { useServices } from '../shared/ui/services';
import { useStored } from '../shared/ui/use-stored';
import { ProjectCard } from './project-card';
import { idleProjectUi } from './popup-state';
import type { PopupSnapshot, ProjectUi, UiByProject } from './popup-state';
import {
  cachedLatest,
  cachedVersions,
  latestCache,
  listCache,
  loadPopupSnapshot,
} from './popup-state';

const INFO_NOTICE_MS = 8000;
const KEPT_NOTICES = 4;

/**
 * Stored data is shown as it is: nothing is requested when the popup opens. Requests happen
 * only when a project is added (it has no data yet), when a refresh is clicked, and the first
 * time the version picker is opened (there is nothing to show otherwise).
 */
export function PopupApp() {
  const services = useServices();
  const snapshot = useStored(
    () => loadPopupSnapshot(services),
    [
      { storage: services.local, key: STORAGE_KEYS.projects },
      { storage: services.local, key: STORAGE_KEYS.releaseCache },
    ],
  );
  const downloadSettings = useStored(
    () => services.downloadSettings.get(),
    [{ storage: services.local, key: STORAGE_KEYS.downloadSettings }],
  );
  const [uiByProject, setUiByProject] = useState<UiByProject>(() => new Map());
  const [notices, setNotices] = useState<readonly Notice[]>([]);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const nextNoticeId = useRef(0);
  // Callbacks started from a click outlive the render they were created in, so they read the
  // latest snapshot and view state through refs instead of closing over stale values.
  const latestSnapshot = useRef<PopupSnapshot | undefined>(snapshot.value);
  latestSnapshot.current = snapshot.value;
  const latestUi = useRef<UiByProject>(uiByProject);
  latestUi.current = uiByProject;

  const patchUi = useCallback((projectId: string, patch: Partial<ProjectUi>) => {
    setUiByProject((previous) =>
      new Map(previous).set(projectId, { ...(previous.get(projectId) ?? idleProjectUi), ...patch }),
    );
  }, []);

  const dismissNotice = useCallback((noticeId: number) => {
    setNotices((previous) => previous.filter((notice) => notice.id !== noticeId));
  }, []);

  const pushNotice = useCallback(
    (kind: Notice['kind'], text: string, detail?: string) => {
      nextNoticeId.current += 1;
      const noticeId = nextNoticeId.current;
      setNotices((previous) =>
        [...previous, { id: noticeId, kind, text, detail }].slice(-KEPT_NOTICES),
      );
      if (kind === 'info') {
        setTimeout(() => dismissNotice(noticeId), INFO_NOTICE_MS);
      }
    },
    [dismissNotice],
  );

  const reportError = useCallback(
    (error: unknown) => {
      const text = describeError(AppError.from(error));
      pushNotice('error', text.title, text.detail);
    },
    [pushNotice],
  );

  const refreshProjects = useCallback(
    async (projects: readonly Project[]) => {
      if (projects.length === 0) {
        return;
      }
      for (const project of projects) {
        patchUi(project.id, { refreshing: true });
      }
      try {
        await refreshSequentially(projects, {
          refresh: (project) => {
            const current = latestSnapshot.current;
            return services.github.fetchLatestRelease(
              projectRepo(project),
              current ? latestCache(current, project) : undefined,
            );
          },
          onResult: async (project, result) => {
            if (result.status === 'error') {
              patchUi(project.id, { refreshing: false, latestError: result.error });
              return;
            }
            await services.releaseCache.save(repoKey(projectRepo(project)), 'latest', result.cache);
            patchUi(project.id, { refreshing: false, latestError: null });
          },
        });
      } catch (error) {
        reportError(error);
      } finally {
        // Projects skipped after a rate limit never received a result of their own.
        for (const project of projects) {
          patchUi(project.id, { refreshing: false });
        }
      }
    },
    [patchUi, reportError, services.github, services.releaseCache],
  );

  const refreshAll = useCallback(async () => {
    const current = latestSnapshot.current;
    if (!current) {
      return;
    }
    setRefreshingAll(true);
    try {
      await refreshProjects(current.projects);
    } finally {
      setRefreshingAll(false);
    }
  }, [refreshProjects]);

  /** Loads or reloads the version list; also used by the explicit refresh in the picker. */
  const loadVersions = useCallback(
    async (project: Project) => {
      patchUi(project.id, { versions: 'loading', versionsError: null });
      const current = latestSnapshot.current;
      try {
        const result = await services.github.fetchReleases(
          projectRepo(project),
          current ? listCache(current, project) : undefined,
        );
        if (result.status === 'error') {
          patchUi(project.id, { versions: 'closed', versionsError: result.error });
          return;
        }
        await services.releaseCache.save(repoKey(projectRepo(project)), 'list', result.cache);
        patchUi(project.id, { versions: 'open', versionsError: null });
      } catch (error) {
        patchUi(project.id, { versions: 'closed', versionsError: AppError.from(error) });
      }
    },
    [patchUi, services.github, services.releaseCache],
  );

  const toggleVersions = useCallback(
    async (project: Project) => {
      if (latestUi.current.get(project.id)?.versions === 'open') {
        patchUi(project.id, { versions: 'closed' });
        return;
      }
      const current = latestSnapshot.current;
      if (current && listCache(current, project)) {
        // Stored versions are shown as they are; only an explicit refresh asks GitHub.
        patchUi(project.id, { versions: 'open', versionsError: null });
        return;
      }
      await loadVersions(project);
    },
    [loadVersions, patchUi],
  );

  const download = useCallback(
    async (project: Project, target: DownloadTarget) => {
      // Exactly what is shown is downloaded: no hidden request updates the release first.
      patchUi(project.id, { downloading: true });
      try {
        const mirrorTemplate = downloadSettings.value?.mirrorTemplate ?? null;
        const resolved = resolveDownloadUrl(target.url, mirrorTemplate);
        await services.downloadTab.open(resolved.url, {
          allowedOrigins: resolved.mirrorOrigin ? [resolved.mirrorOrigin] : [],
        });
        pushNotice(
          'info',
          resolved.mirrored
            ? `已通过镜像源在新标签页中打开下载：${target.fileName}`
            : `已在新标签页中打开下载：${target.fileName}`,
        );
      } catch (error) {
        reportError(error);
      } finally {
        patchUi(project.id, { downloading: false });
      }
    },
    [downloadSettings.value, patchUi, pushNotice, reportError, services.downloadTab],
  );

  const openOptions = useCallback(async () => {
    try {
      await services.openOptionsPage();
    } catch (error) {
      reportError(error);
    }
  }, [reportError, services.openOptionsPage]);

  const data = snapshot.value;

  return (
    <div class="popup">
      <header class="popup-header">
        <h1>GitHub Releases 下载</h1>
        <span class="actions">
          <button
            type="button"
            class="link"
            disabled={refreshingAll || !data}
            onClick={() => void refreshAll()}
          >
            {refreshingAll ? '刷新中…' : '刷新全部'}
          </button>
          <button type="button" class="link" onClick={() => void openOptions()}>
            管理项目
          </button>
        </span>
      </header>

      {notices.map((notice) => (
        <div
          key={notice.id}
          class={`notice notice-${notice.kind}`}
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          <p class="notice-title">{notice.text}</p>
          {notice.detail ? <p class="notice-detail">{notice.detail}</p> : null}
          <button
            type="button"
            class="link notice-dismiss"
            aria-label="关闭提示"
            onClick={() => dismissNotice(notice.id)}
          >
            关闭
          </button>
        </div>
      ))}

      {snapshot.error ? <ErrorNotice error={snapshot.error} /> : null}

      {data ? (
        data.projects.length === 0 ? (
          <p class="empty">还没有项目。在下面添加一个 GitHub 仓库即可开始。</p>
        ) : (
          <ul class="projects">
            {data.projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                ui={uiByProject.get(project.id) ?? idleProjectUi}
                latest={cachedLatest(data, project)}
                latestFetchedAt={latestCache(data, project)?.fetchedAt ?? null}
                versions={cachedVersions(data, project)}
                onRefresh={(selected) => void refreshProjects([selected])}
                onDownload={(owner, _release, target) => void download(owner, target)}
                onToggleVersions={(selected) => void toggleVersions(selected)}
                onRefreshVersions={(selected) => void loadVersions(selected)}
                onEditFilter={() => void openOptions()}
              />
            ))}
          </ul>
        )
      ) : snapshot.error ? null : (
        <p class="muted">正在读取本地数据…</p>
      )}

      <AddProjectForm onAdded={(project) => void refreshProjects([project])} />
    </div>
  );
}
