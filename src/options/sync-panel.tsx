import { useEffect, useState } from 'preact/hooks';
import type { TargetedSubmitEvent } from 'preact';
import { disconnectSync, initializeSync, saveSyncConfig, syncNow } from '../shared/sync/client';
import {
  DATAROOST_DEFAULT_BASE_URL,
  DATAROOST_DEFAULT_COLLECTION,
  DATAROOST_DEFAULT_INTERVAL_MINUTES,
} from '../shared/sync/constants';
import {
  describeSyncError,
  syncIntervalLabel,
  syncStateLabel,
  syncStateTone,
  syncTriggerLabel,
  toSyncErrorInfo,
} from '../shared/sync/format';
import type { SyncSnapshot, SyncStrategy } from '../shared/sync/types';
import { useSyncState } from '../shared/sync/use-sync-state';
import { formatDate, formatTime } from '../shared/ui/format';

function formatSyncTime(iso: string | null): string {
  if (iso === null) {
    return '—';
  }
  const millis = Date.parse(iso);
  if (Number.isNaN(millis)) {
    return '—';
  }
  return `${formatDate(iso)} ${formatTime(millis)}`;
}

export function DataRoostSyncPanel() {
  const { snapshot, error: stateError, refresh, setSnapshot } = useSyncState();
  const [collection, setCollection] = useState(DATAROOST_DEFAULT_COLLECTION);
  const [intervalMinutes, setIntervalMinutes] = useState(
    String(DATAROOST_DEFAULT_INTERVAL_MINUTES),
  );
  const [token, setToken] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!snapshot || dirty) {
      return;
    }
    setCollection(snapshot.collection);
    setIntervalMinutes(String(snapshot.intervalMinutes));
  }, [snapshot, dirty]);

  async function runAction(
    label: string,
    action: () => Promise<SyncSnapshot>,
    successMessage: string,
    onSuccess?: () => void,
  ): Promise<void> {
    if (busy !== null) {
      return;
    }
    setBusy(label);
    setActionError(null);
    setMessage(null);
    try {
      const next = await action();
      setSnapshot(next);
      onSuccess?.();
      setMessage(successMessage);
    } catch (caught) {
      const info = toSyncErrorInfo(caught);
      // Only show input/validation errors; sync failures are reflected by the status pill.
      if (info.code === 'invalid_config' || info.code === 'invalid_request') {
        setActionError(info.message);
      }
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  function onSubmit(event: TargetedSubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    void runAction(
      'save',
      () =>
        saveSyncConfig({
          baseUrl: DATAROOST_DEFAULT_BASE_URL,
          collection: collection.trim(),
          intervalMinutes: Number(intervalMinutes),
          token: token.trim() || undefined,
        }),
      'DataRoost 配置已保存。',
      () => {
        setToken('');
        setDirty(false);
      },
    );
  }

  function onInitialize(strategy: SyncStrategy): void {
    if (
      strategy === 'server-wins' &&
      !window.confirm(
        '“以服务器为准”会丢弃本地项目列表与该集合的未推送修改，完全采用服务器数据。确定继续吗？',
      )
    ) {
      return;
    }
    void runAction(
      `init-${strategy}`,
      () => initializeSync(strategy),
      strategy === 'merge' ? '已按合并策略完成首次接入。' : '已按服务器数据完成首次接入。',
    );
  }

  function onDisconnect(): void {
    if (
      !window.confirm(
        '断开连接会清除 DataRoost 地址、Token 与同步配置，并停止后台定时同步；本地项目列表会保留。确定继续吗？',
      )
    ) {
      return;
    }
    void runAction('disconnect', disconnectSync, '已断开 DataRoost 连接并清除配置。', () => {
      setToken('');
      setDirty(false);
    });
  }

  const working = busy !== null;
  const configured = snapshot?.configured ?? false;
  const state = snapshot?.state ?? 'unconfigured';
  const conflictCount = snapshot?.conflictCopies.length ?? 0;
  const showConflict = conflictCount > 0 || (snapshot?.lastConflict ?? null) !== null;

  return (
    <section class="panel" aria-busy={working}>
      <h2>DataRoost 同步</h2>
      <p class="muted">
        将项目列表（仓库、顺序与匹配规则）作为 doc 集合中的 <code>projects</code> 记录双向同步到
        DataRoost；GitHub 令牌与 Release 缓存不会上传。
      </p>

      {snapshot ? (
        <div class="sync-status">
          <div class="sync-status-head">
            <span
              class={`sync-pill sync-pill-${syncStateTone(state)}`}
              title={snapshot.lastError ? describeSyncError(snapshot.lastError) : undefined}
            >
              <span class="sync-pill-dot" aria-hidden="true"></span>
              {syncStateLabel(state)}
            </span>
            {configured ? (
              <span class="muted">
                {syncIntervalLabel(snapshot.intervalMinutes)} · 集合 {snapshot.collection}
              </span>
            ) : (
              <span class="muted">尚未配置 Token</span>
            )}
          </div>
          {configured ? (
            <p class="muted">
              {snapshot.lastSyncAt
                ? `最近同步：${formatSyncTime(snapshot.lastSyncAt)}（${syncTriggerLabel(snapshot.lastTrigger)}）`
                : '尚未同步'}
              {snapshot.scheduled ? ' · 定时任务已启用' : ' · 定时任务未启用'}
            </p>
          ) : null}
          {snapshot.stats ? (
            <p class="muted">
              同步统计：记录 {snapshot.stats.recordCount} · 待推送 {snapshot.stats.pendingCount} ·
              失败 {snapshot.stats.failedCount} · 游标 seq {snapshot.stats.cursorSince}
            </p>
          ) : null}
        </div>
      ) : (
        <div class="sync-status">
          <div class="sync-status-head">
            <span class="sync-pill sync-pill-muted" title={stateError ?? undefined}>
              <span class="sync-pill-dot" aria-hidden="true"></span>
              {stateError ? '同步不可用' : '读取中…'}
            </span>
          </div>
        </div>
      )}

      {state === 'needs_init' ? (
        <div class="notice notice-warning" role="status">
          <p class="notice-title">需要选择首次接入策略</p>
          <p class="notice-detail">
            本地与服务器都已有项目数据。选择「合并（推荐）」会保留两侧数据并生成冲突副本；
            「以服务器为准」会丢弃本地项目列表与未推送修改。
          </p>
          <div class="sync-actions">
            <button
              type="button"
              class="primary"
              disabled={working}
              onClick={() => onInitialize('merge')}
            >
              初始化 · 合并（推荐）
            </button>
            <button type="button" disabled={working} onClick={() => onInitialize('server-wins')}>
              初始化 · 以服务器为准
            </button>
          </div>
        </div>
      ) : null}

      {showConflict && snapshot ? (
        <div class="notice notice-warning" role="status">
          <p class="notice-title">存在冲突副本</p>
          {conflictCount > 0 ? (
            <p class="notice-detail">
              冲突副本记录：{snapshot.conflictCopies.join('、')}。请在 DataRoost
              管理台核对该集合内容。
            </p>
          ) : null}
          {snapshot.lastConflict ? (
            <p class="notice-detail">
              最近冲突：{snapshot.lastConflict.id}
              {snapshot.lastConflict.conflictId ? ` → ${snapshot.lastConflict.conflictId}` : ''}（
              {formatSyncTime(snapshot.lastConflict.at)}）
            </p>
          ) : null}
        </div>
      ) : null}

      {actionError ? (
        <p class="sync-action-error" role="alert">
          {actionError}
        </p>
      ) : null}
      {message ? (
        <div class="notice notice-info" role="status">
          <p class="notice-detail">{message}</p>
        </div>
      ) : null}

      <form class="sync-form" aria-busy={working} onSubmit={onSubmit}>
        <div class="sync-form-grid">
          <div class="sync-field sync-field-wide">
            <label for="dataroost-base-url">服务地址</label>
            <input id="dataroost-base-url" value={DATAROOST_DEFAULT_BASE_URL} readOnly />
          </div>
          <div class="sync-field">
            <label for="dataroost-collection">集合名（doc 模式）</label>
            <input
              id="dataroost-collection"
              value={collection}
              onInput={(event) => {
                setCollection(event.currentTarget.value);
                setDirty(true);
              }}
              placeholder="ext.github-releases-download.projects"
              autocomplete="off"
              spellcheck={false}
            />
          </div>
          <div class="sync-field">
            <label for="dataroost-interval">同步间隔（分钟）</label>
            <input
              id="dataroost-interval"
              type="number"
              min="0.5"
              max="60"
              step="0.5"
              value={intervalMinutes}
              onInput={(event) => {
                setIntervalMinutes(event.currentTarget.value);
                setDirty(true);
              }}
            />
          </div>
          <div class="sync-field sync-field-wide">
            <label for="dataroost-token">客户端 Token</label>
            <input
              id="dataroost-token"
              type="password"
              value={token}
              onInput={(event) => {
                setToken(event.currentTarget.value);
                setDirty(true);
              }}
              placeholder={snapshot?.hasToken ? '已保存 Token；留空表示不更换' : 'dr_...'}
              autocomplete="off"
              spellcheck={false}
            />
          </div>
        </div>
        <p class="muted sync-hint">
          集合名需匹配 <code>{'^[a-z0-9][a-z0-9._-]{0,63}$'}</code>
          ，模式创建后不可修改。当前扩展仅申请了默认地址 <code>
            {DATAROOST_DEFAULT_BASE_URL}
          </code>{' '}
          的访问权限。Token 只保存在 chrome.storage.local 的独立配置项中，不会出现在状态、日志或 URL
          中。
        </p>
        <div class="sync-actions">
          <button type="submit" class="primary" disabled={working}>
            {busy === 'save' ? '保存并连接中…' : '保存并连接'}
          </button>
          {configured ? (
            <button
              type="button"
              disabled={working}
              onClick={() => void runAction('sync', syncNow, 'DataRoost 同步完成。')}
            >
              {busy === 'sync' ? '同步中…' : '立即同步'}
            </button>
          ) : null}
          {snapshot?.hasToken ? (
            <button type="button" class="danger-link" disabled={working} onClick={onDisconnect}>
              断开并清除配置
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
