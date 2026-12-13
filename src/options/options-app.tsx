import { useCallback, useRef, useState } from 'preact/hooks';
import { STORAGE_KEYS } from '../shared/constants';
import { AppError } from '../shared/errors';
import { repoKey, repoUrl } from '../shared/github/repo-input';
import type { Project } from '../shared/storage/projects-repository';
import { projectFullName, projectRepo } from '../shared/storage/projects-repository';
import { AddProjectForm } from '../shared/ui/add-project-form';
import { ErrorNotice } from '../shared/ui/error-notice';
import { describeError } from '../shared/ui/error-text';
import { formatDate } from '../shared/ui/format';
import type { Notice } from '../shared/ui/notice';
import { useServices } from '../shared/ui/services';
import { useStored } from '../shared/ui/use-stored';

const KEPT_NOTICES = 3;

/** Project management: the popup only adds and downloads, removing lives here. */
export function OptionsApp() {
  const services = useServices();
  const projects = useStored(
    () => services.projects.list(),
    [{ storage: services.local, key: STORAGE_KEYS.projects }],
  );
  const [notices, setNotices] = useState<readonly Notice[]>([]);
  const nextNoticeId = useRef(0);

  const pushNotice = useCallback((notice: Omit<Notice, 'id'>) => {
    nextNoticeId.current += 1;
    const noticeId = nextNoticeId.current;
    setNotices((previous) => [...previous, { ...notice, id: noticeId }].slice(-KEPT_NOTICES));
  }, []);

  const reportError = useCallback(
    (error: unknown) => {
      const text = describeError(AppError.from(error));
      pushNotice({ kind: 'error', text: text.title, detail: text.detail });
    },
    [pushNotice],
  );

  const removeProject = useCallback(
    async (project: Project) => {
      try {
        const removed = await services.projects.remove(project.id);
        if (!removed) {
          return; // Already gone, e.g. after a double click.
        }
        pushNotice({ kind: 'info', text: `已移除 ${projectFullName(project)}。` });
        // The cached releases of a removed project are of no use anymore.
        const remaining = await services.projects.list();
        await services.releaseCache
          .retainOnly(remaining.map((item) => repoKey(projectRepo(item))))
          .catch((error: unknown) => {
            // The cache is disposable; a leftover entry only costs storage space.
            console.error('Could not prune the release cache', error);
          });
      } catch (error) {
        reportError(error);
      }
    },
    [pushNotice, reportError, services.projects, services.releaseCache],
  );

  return (
    <main class="options">
      <h1>ext-github-download</h1>
      <p class="muted">
        集中管理 GitHub 项目，并在弹窗中一键下载最新或指定版本的 Release 包（在新标签页中下载）。
      </p>

      {notices.map((notice) => (
        <div
          key={notice.id}
          class={`notice notice-${notice.kind}`}
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          <p class="notice-title">{notice.text}</p>
          {notice.detail ? <p class="notice-detail">{notice.detail}</p> : null}
        </div>
      ))}

      <section class="panel">
        <h2>项目</h2>
        {projects.error ? <ErrorNotice error={projects.error} /> : null}
        {projects.value ? (
          projects.value.length === 0 ? (
            <p class="muted">还没有项目。在下面添加一个 GitHub 仓库即可开始。</p>
          ) : (
            <ul class="project-table">
              {projects.value.map((project) => (
                <li key={project.id} class="project-row">
                  <a href={repoUrl(projectRepo(project))} target="_blank" rel="noopener noreferrer">
                    {projectFullName(project)}
                  </a>
                  <span class="muted">添加于 {formatDate(project.addedAt)}</span>
                  <button
                    type="button"
                    class="danger-link"
                    aria-label={`移除 ${projectFullName(project)}`}
                    onClick={() => void removeProject(project)}
                  >
                    移除
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : projects.error ? null : (
          <p class="muted">正在读取本地数据…</p>
        )}
        <AddProjectForm onAdded={() => undefined} />
      </section>

      <section class="panel">
        <h2>数据与权限</h2>
        <p class="muted">
          项目列表与各项目的版本缓存保存在浏览器的扩展本地存储中，不上传到任何服务器，也不包含任何
          GitHub
          凭据。为此扩展只使用「存储」权限，安装时不会出现权限提示；下载在新标签页中进行，由浏览器自行完成。
        </p>
        <p class="muted">GitHub 接口以匿名方式调用，每个 IP 每小时 60 次。</p>
      </section>
    </main>
  );
}
