import { useCallback, useRef, useState } from 'preact/hooks';
import type { TargetedDragEvent, TargetedKeyboardEvent, TargetedSubmitEvent } from 'preact';
import { STORAGE_KEYS } from '../shared/constants';
import { AppError } from '../shared/errors';
import { repoKey, repoUrl } from '../shared/github/repo-input';
import { validateTargetPattern } from '../shared/github/target-pattern';
import type { Project } from '../shared/storage/projects-repository';
import { projectFullName, projectRepo } from '../shared/storage/projects-repository';
import { AddProjectForm } from '../shared/ui/add-project-form';
import { ErrorNotice } from '../shared/ui/error-notice';
import { describeError } from '../shared/ui/error-text';
import { formatDate } from '../shared/ui/format';
import type { Notice } from '../shared/ui/notice';
import { useServices } from '../shared/ui/services';
import { useStored } from '../shared/ui/use-stored';
import { DownloadSettingsPanel } from './download-settings-panel';
import { dropDestinationIndex } from './project-order';
import type { DropPlacement } from './project-order';
import { DataRoostSyncPanel } from './sync-panel';

const KEPT_NOTICES = 3;

const SETTINGS_TABS = [
  { id: 'projects', label: '项目' },
  { id: 'download', label: '下载设置' },
  { id: 'sync', label: 'DataRoost 同步' },
  { id: 'github-token', label: 'GitHub 令牌' },
  { id: 'data', label: '数据与权限' },
] as const;

type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];

function dropPlacement(event: TargetedDragEvent<HTMLLIElement>): DropPlacement {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
}

/** Project management: the popup only adds and downloads, removing lives here. */
export function OptionsApp() {
  const services = useServices();
  const projects = useStored(
    () => services.projects.list(),
    [{ storage: services.local, key: STORAGE_KEYS.projects }],
  );
  const auth = useStored(
    () => services.auth.get(),
    [{ storage: services.local, key: STORAGE_KEYS.auth }],
  );
  const [tokenInput, setTokenInput] = useState('');
  const [savingToken, setSavingToken] = useState(false);
  // Pattern inputs keep their text while typing; an entry disappears once it is saved.
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const [patternErrors, setPatternErrors] = useState<Readonly<Record<string, string>>>({});
  const [savingPatternId, setSavingPatternId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    readonly id: string;
    readonly placement: DropPlacement;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>('projects');
  const [notices, setNotices] = useState<readonly Notice[]>([]);
  const nextNoticeId = useRef(0);
  const tabRefs = useRef<Partial<Record<SettingsTab, HTMLButtonElement | null>>>({});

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

  const finishDrag = useCallback(() => {
    setDraggedId(null);
    setDropTarget(null);
  }, []);

  const moveProject = useCallback(
    async (id: string, toIndex: number) => {
      try {
        await services.projects.move(id, toIndex);
      } catch (error) {
        reportError(error);
      }
    },
    [reportError, services.projects],
  );

  const saveToken = useCallback(
    async (event: TargetedSubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (savingToken) {
        return;
      }
      const token = tokenInput.trim();
      if (token === '') {
        pushNotice({ kind: 'error', text: '请输入 GitHub 令牌。' });
        return;
      }
      setSavingToken(true);
      try {
        // The token is checked before it is stored, so a typo cannot silently break requests.
        const check = await services.github.verifyToken(token);
        if (!check.ok) {
          reportError(check.error);
          return;
        }
        await services.auth.save(token, check.login);
        setTokenInput('');
        pushNotice({ kind: 'info', text: `令牌已保存，请求将以 ${check.login} 的身份发出。` });
      } catch (error) {
        reportError(error);
      } finally {
        setSavingToken(false);
      }
    },
    [pushNotice, reportError, savingToken, services.auth, services.github, tokenInput],
  );

  const clearToken = useCallback(async () => {
    try {
      await services.auth.clear();
      pushNotice({ kind: 'info', text: '已清除令牌，之后的请求以匿名方式进行。' });
    } catch (error) {
      reportError(error);
    }
  }, [pushNotice, reportError, services.auth]);

  const setDraft = useCallback((id: string, value: string) => {
    setDrafts((previous) => ({ ...previous, [id]: value }));
  }, []);

  const forgetDraft = useCallback((id: string) => {
    setDrafts((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }, []);

  const setPatternError = useCallback((id: string, message: string | null) => {
    setPatternErrors((previous) => {
      const next = { ...previous };
      if (message === null) {
        delete next[id];
      } else {
        next[id] = message;
      }
      return next;
    });
  }, []);

  const savePattern = useCallback(
    async (event: TargetedSubmitEvent<HTMLFormElement>, project: Project) => {
      event.preventDefault();
      if (savingPatternId !== null) {
        return;
      }
      const draft = drafts[project.id] ?? project.pattern ?? '';
      const check = validateTargetPattern(draft);
      if (!check.ok) {
        setPatternError(project.id, check.message);
        return;
      }
      setPatternError(project.id, null);
      setSavingPatternId(project.id);
      try {
        const saved = await services.projects.setPattern(project.id, check.pattern);
        if (!saved) {
          return; // The project was removed meanwhile.
        }
        forgetDraft(project.id);
        pushNotice({
          kind: 'info',
          text:
            check.pattern === null
              ? `已清除 ${projectFullName(project)} 的匹配规则。`
              : `已保存 ${projectFullName(project)} 的匹配规则：${check.pattern}`,
        });
      } catch (error) {
        reportError(error);
      } finally {
        setSavingPatternId(null);
      }
    },
    [
      drafts,
      forgetDraft,
      pushNotice,
      reportError,
      savingPatternId,
      services.projects,
      setPatternError,
    ],
  );

  const clearPattern = useCallback(
    async (project: Project) => {
      if (savingPatternId !== null) {
        return;
      }
      setPatternError(project.id, null);
      setSavingPatternId(project.id);
      try {
        await services.projects.setPattern(project.id, null);
        forgetDraft(project.id);
        pushNotice({ kind: 'info', text: `已清除 ${projectFullName(project)} 的匹配规则。` });
      } catch (error) {
        reportError(error);
      } finally {
        setSavingPatternId(null);
      }
    },
    [forgetDraft, pushNotice, reportError, savingPatternId, services.projects, setPatternError],
  );

  function onTabKeyDown(event: TargetedKeyboardEvent<HTMLButtonElement>, index: number): void {
    let nextIndex: number;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % SETTINGS_TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = SETTINGS_TABS.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const nextTab = SETTINGS_TABS[nextIndex];
    if (!nextTab) {
      return;
    }
    setActiveTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  }

  return (
    <main class="options">
      <h1>GitHub Releases 下载</h1>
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

      <nav class="settings-tabs" role="tablist" aria-label="设置分类">
        {SETTINGS_TABS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              tabRefs.current[tab.id] = element;
            }}
            type="button"
            role="tab"
            id={`settings-tab-${tab.id}`}
            class={`settings-tab${activeTab === tab.id ? ' is-active' : ''}`}
            aria-selected={activeTab === tab.id}
            aria-controls={`settings-panel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <section
        id="settings-panel-projects"
        class="panel"
        role="tabpanel"
        aria-labelledby="settings-tab-projects"
        hidden={activeTab !== 'projects'}
      >
        <h2>项目</h2>
        <p class="muted">
          拖动项目左侧的手柄（或聚焦手柄后按 ↑ / ↓）可以调整顺序，弹窗中也会按这个顺序显示。
          每个项目可以填一个「匹配规则」（不区分大小写的正则），只显示文件名匹配的发布文件，例如
          <code>\.zip$</code> 只保留 zip 包；留空显示全部文件。规则同时作用于最新版本和版本选择器。
        </p>
        {projects.error ? <ErrorNotice error={projects.error} /> : null}
        {projects.value ? (
          projects.value.length === 0 ? (
            <p class="muted">还没有项目。在下面添加一个 GitHub 仓库即可开始。</p>
          ) : (
            <ul class="project-table">
              {projects.value.map((project, index, list) => {
                const draft = drafts[project.id] ?? project.pattern ?? '';
                const saving = savingPatternId === project.id;
                const placement = dropTarget?.id === project.id ? dropTarget.placement : null;
                const rowClass = [
                  'project-row',
                  draggedId === project.id ? 'project-row-dragging' : '',
                  placement ? `project-row-drop-${placement}` : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <li
                    key={project.id}
                    class={rowClass}
                    onDragOver={(event) => {
                      if (draggedId === null) {
                        return;
                      }
                      if (draggedId === project.id) {
                        if (dropTarget !== null) {
                          setDropTarget(null);
                        }
                        return;
                      }
                      event.preventDefault();
                      if (event.dataTransfer) {
                        event.dataTransfer.dropEffect = 'move';
                      }
                      const nextPlacement = dropPlacement(event);
                      if (dropTarget?.id !== project.id || dropTarget.placement !== nextPlacement) {
                        setDropTarget({ id: project.id, placement: nextPlacement });
                      }
                    }}
                    onDrop={(event) => {
                      if (draggedId === null || draggedId === project.id) {
                        finishDrag();
                        return;
                      }
                      event.preventDefault();
                      const destination = dropDestinationIndex(
                        list,
                        draggedId,
                        project.id,
                        dropPlacement(event),
                      );
                      finishDrag();
                      if (destination !== null) {
                        void moveProject(draggedId, destination);
                      }
                    }}
                  >
                    <div class="project-row-head">
                      <button
                        type="button"
                        class="drag-handle"
                        draggable
                        title="拖动排序，或使用上下方向键移动"
                        aria-label={`排序 ${projectFullName(project)}（拖动或按上下方向键）`}
                        onDragStart={(event) => {
                          event.dataTransfer?.setData('text/plain', project.id);
                          if (event.dataTransfer) {
                            event.dataTransfer.effectAllowed = 'move';
                          }
                          setDraggedId(project.id);
                        }}
                        onDragEnd={finishDrag}
                        onKeyDown={(event) => {
                          if (event.key === 'ArrowUp') {
                            event.preventDefault();
                            void moveProject(project.id, index - 1);
                          } else if (event.key === 'ArrowDown') {
                            event.preventDefault();
                            void moveProject(project.id, index + 1);
                          }
                        }}
                      >
                        ⠿
                      </button>
                      <a
                        href={repoUrl(projectRepo(project))}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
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
                    </div>
                    <form
                      class="pattern-form"
                      onSubmit={(event) => void savePattern(event, project)}
                    >
                      <label class="visually-hidden" for={`pattern-${project.id}`}>
                        文件名匹配正则（{projectFullName(project)}）
                      </label>
                      <input
                        id={`pattern-${project.id}`}
                        class="pattern-input"
                        value={draft}
                        onInput={(event) => setDraft(project.id, event.currentTarget.value)}
                        placeholder="文件名匹配正则，如 \.zip$（留空显示全部文件）"
                        autocomplete="off"
                        spellcheck={false}
                      />
                      <button type="submit" class="link" disabled={saving}>
                        {saving ? '保存中…' : '保存规则'}
                      </button>
                      {project.pattern ? (
                        <button
                          type="button"
                          class="link"
                          disabled={saving}
                          onClick={() => void clearPattern(project)}
                        >
                          清除
                        </button>
                      ) : null}
                    </form>
                    {patternErrors[project.id] ? (
                      <p class="pattern-error" role="alert">
                        {patternErrors[project.id]}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )
        ) : projects.error ? null : (
          <p class="muted">正在读取本地数据…</p>
        )}
        <AddProjectForm onAdded={() => undefined} />
      </section>

      <div
        id="settings-panel-download"
        role="tabpanel"
        aria-labelledby="settings-tab-download"
        hidden={activeTab !== 'download'}
      >
        <DownloadSettingsPanel />
      </div>

      <div
        id="settings-panel-sync"
        role="tabpanel"
        aria-labelledby="settings-tab-sync"
        hidden={activeTab !== 'sync'}
      >
        <DataRoostSyncPanel />
      </div>

      <section
        id="settings-panel-github-token"
        class="panel"
        role="tabpanel"
        aria-labelledby="settings-tab-github-token"
        hidden={activeTab !== 'github-token'}
      >
        <h2>GitHub 令牌（可选）</h2>
        <p class="muted">
          配置一个只读的个人访问令牌后，请求以你的账号身份发出：匿名调用为每小时 60 次，使用令牌后为
          5000 次，且 304 响应不计入额度。推荐创建 fine-grained token，只勾选公开仓库的只读权限。
        </p>
        <form onSubmit={(event) => void saveToken(event)}>
          <div class="add-project-row">
            <label class="visually-hidden" for="token-input">
              GitHub 令牌
            </label>
            <input
              id="token-input"
              type="password"
              value={tokenInput}
              onInput={(event) => setTokenInput(event.currentTarget.value)}
              placeholder="github_pat_… 或 ghp_…"
              autocomplete="off"
              spellcheck={false}
            />
            <button type="submit" disabled={savingToken}>
              {savingToken ? '验证中…' : '保存并验证'}
            </button>
          </div>
        </form>
        <p class="muted">
          {auth.value?.token
            ? `已设置令牌（结尾 …${auth.value.token.slice(-4)}${
                auth.value.login ? `，登录为 ${auth.value.login}` : ''
              }）。`
            : '当前未设置令牌，使用匿名请求。'}
          {auth.value?.token ? (
            <button type="button" class="link" onClick={() => void clearToken()}>
              清除令牌
            </button>
          ) : null}
        </p>
        <p class="muted">
          令牌只保存在扩展本地存储中，只会作为 Authorization 头发送给
          api.github.com，不写入日志，也不与任何其他服务通信。
        </p>
      </section>

      <section
        id="settings-panel-data"
        class="panel"
        role="tabpanel"
        aria-labelledby="settings-tab-data"
        hidden={activeTab !== 'data'}
      >
        <h2>数据与权限</h2>
        <p class="muted">
          项目列表与版本缓存保存在浏览器的扩展本地存储中，不上传到任何服务器。扩展只使用「存储」权限，安装时不会出现权限提示；下载在新标签页中进行，由浏览器自行完成。
        </p>
        <p class="muted">
          打开弹窗不会请求数据；只有添加项目、点击「刷新」或首次展开版本列表时才会请求 GitHub。
        </p>
      </section>
    </main>
  );
}
