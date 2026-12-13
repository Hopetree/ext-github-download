import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { STORAGE_KEYS } from '../shared/constants';
import { AppError } from '../shared/errors';
import type { DownloadTarget } from '../shared/github/download-targets';
import { isCacheFresh } from '../shared/github/release-cache';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import { planLatestDownload } from '../shared/github/latest-download';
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
  projectsNeedingRefresh,
} from './popup-state';

const INFO_NOTICE_MS = 8000;
const KEPT_NOTICES = 4;

export function PopupApp() {
  const services = useServices();
  const snapshot = useStored(
    () => loadPopupSnapshot(services),
    [
      { storage: services.local, key: STORAGE_KEYS.projects },
      { storage: services.local, key: STORAGE_KEYS.releaseCache },
    ],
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
  const opened = useRef(false);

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
            patchUi(project.id, { refreshing: false, latestError: null, latestUnverified: false });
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

  // Refreshes stale caches once the stored data is in; the first render has no snapshot yet.
  const loaded = snapshot.value !== undefined;
  useEffect(() => {
    const current = latestSnapshot.current;
    if (!loaded || !current || opened.current) {
      return;
    }
    opened.current = true;
    void refreshProjects(projectsNeedingRefresh(current, Date.now()));
  }, [loaded, refreshProjects]);

  const toggleVersions = useCallback(
    async (project: Project) => {
      if (latestUi.current.get(project.id)?.versions === 'open') {
        patchUi(project.id, { versions: 'closed' });
        return;
      }
      patchUi(project.id, { versions: 'loading', versionsError: null });
      const current = latestSnapshot.current;
      const cached = current ? listCache(current, project) : undefined;
      try {
        if (!isCacheFresh(cached, Date.now())) {
          const result = await services.github.fetchReleases(projectRepo(project), cached);
          if (result.status === 'error') {
            patchUi(project.id, { versions: 'closed', versionsError: result.error });
            return;
          }
          await services.releaseCache.save(repoKey(projectRepo(project)), 'list', result.cache);
        }
        patchUi(project.id, { versions: 'open', versionsError: null });
      } catch (error) {
        patchUi(project.id, { versions: 'closed', versionsError: AppError.from(error) });
      }
    },
    [patchUi, services.github, services.releaseCache],
  );

  const download = useCallback(
    async (project: Project, shown: ReleaseSummary, wanted: DownloadTarget) => {
      const repo = projectRepo(project);
      const current = latestSnapshot.current;
      const unverified = latestUi.current.get(project.id)?.latestUnverified ?? false;
      const latest = current ? cachedLatest(current, project) : undefined;
      // "Download the latest" is confirmed with GitHub once more; a file the user picked from
      // an older release is downloaded exactly as chosen.
      const confirmLatest = !unverified && latest !== undefined && latest.id === shown.id;
      patchUi(project.id, { downloading: true });

      try {
        let target = wanted;
        if (confirmLatest) {
          const result = await services.github.fetchLatestRelease(
            repo,
            current ? latestCache(current, project) : undefined,
          );
          if (result.status !== 'error') {
            await services.releaseCache.save(repoKey(repo), 'latest', result.cache);
          }
          const outcome = planLatestDownload(repo, shown, wanted, result);
          if (outcome.kind === 'choose-again') {
            pushNotice('info', `最新版本已变为 ${outcome.release.tag}，请重新选择要下载的文件。`);
            return;
          }
          if (outcome.kind === 'unverified') {
            patchUi(project.id, { latestUnverified: true, latestError: outcome.error });
            return;
          }
          target = outcome.target;
          const latestTag = result.status === 'error' ? undefined : result.cache.releases[0]?.tag;
          if (outcome.status === 'updated' && latestTag) {
            pushNotice('info', `最新版本是 ${latestTag}，已改为下载该版本的文件。`);
          }
        }

        await services.downloadTab.open(target.url);
        pushNotice('info', `已在新标签页中打开下载：${target.fileName}`);
      } catch (error) {
        reportError(error);
      } finally {
        patchUi(project.id, { downloading: false });
      }
    },
    [
      patchUi,
      pushNotice,
      reportError,
      services.downloadTab,
      services.github,
      services.releaseCache,
    ],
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
        <h1>ext-github-download</h1>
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
                versions={cachedVersions(data, project)}
                onDownload={(project, release, target) => void download(project, release, target)}
                onToggleVersions={(project) => void toggleVersions(project)}
                onRetry={(project) => void refreshProjects([project])}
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
