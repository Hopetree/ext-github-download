import { useEffect, useState } from 'preact/hooks';
import type { TargetedSubmitEvent } from 'preact';
import { disconnectSync, initializeSync, saveSyncConfig, syncNow } from '../shared/sync/client';
import {
  DATAROOST_COLLECTION_PATTERN,
  DATAROOST_DEFAULT_BASE_URL,
  DATAROOST_DEFAULT_COLLECTION,
  DATAROOST_DEFAULT_INTERVAL_MINUTES,
  DATAROOST_INTERVAL_OPTIONS_MINUTES,
  DATAROOST_TOKEN_PATTERN,
} from '../shared/sync/constants';
import {
  isAllowedSyncInterval,
  normalizeBaseUrl,
  syncBaseUrlOriginPattern,
} from '../shared/sync/config';
import {
  describeSyncError,
  formatSyncDateTime,
  syncIntervalLabel,
  syncStateLabel,
  syncStateTone,
  syncTriggerLabel,
  toSyncErrorInfo,
} from '../shared/sync/format';
import { requestOriginPermission } from '../shared/sync/permissions';
import type { SyncSnapshot, SyncStrategy } from '../shared/sync/types';
import { useSyncState } from '../shared/sync/use-sync-state';

export function DataRoostSyncPanel() {
  const { snapshot, error: stateError, refresh, setSnapshot } = useSyncState();
  const [baseUrl, setBaseUrl] = useState(DATAROOST_DEFAULT_BASE_URL);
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
    setBaseUrl(snapshot.baseUrl);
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

  function validateForm(): { baseUrl: string; interval: number } | null {
    const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
    if (!syncBaseUrlOriginPattern(normalizedBaseUrl)) {
      setActionError(
        '服务地址必须是 http:// 或 https:// 的协议、主机和端口，不能包含路径、查询、片段或凭据。',
      );
      return null;
    }
    if (!DATAROOST_COLLECTION_PATTERN.test(collection.trim())) {
      setActionError(
        '集合名必须匹配 ^[a-z0-9][a-z0-9._-]{0,63}$（小写字母、数字、点、下划线、连字符）。',
      );
      return null;
    }
    const interval = Number(intervalMinutes);
    if (!Number.isFinite(interval) || !isAllowedSyncInterval(interval)) {
      setActionError('请从下拉列表中选择同步间隔。');
      return null;
    }
    const trimmedToken = token.trim();
    if (trimmedToken === '') {
      if (!snapshot?.hasToken) {
        setActionError('请填写 DataRoost 客户端 Token（以 dr_ 开头）。');
        return null;
      }
    } else if (!DATAROOST_TOKEN_PATTERN.test(trimmedToken)) {
      setActionError('Token 格式不正确，应为 dr_ 开头的字符串。');
      return null;
    }
    return { baseUrl: normalizedBaseUrl, interval };
  }

  async function onSubmit(event: TargetedSubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy !== null) {
      return;
    }
    setActionError(null);
    setMessage(null);
    const checked = validateForm();
    if (!checked) {
      return;
    }
    setBusy('save');
    try {
      // chrome.permissions.request must be triggered by this user gesture before any request.
      const granted = await requestOriginPermission(checked.baseUrl);
      if (!granted) {
        setActionError(
          `未授权访问 ${syncBaseUrlOriginPattern(checked.baseUrl) ?? checked.baseUrl}，同步已暂停；本地项目功能不受影响。请重新授权或改用默认地址。`,
        );
        await refresh();
        return;
      }
      const next = await saveSyncConfig({
        baseUrl: checked.baseUrl,
        collection: collection.trim(),
        intervalMinutes: checked.interval,
        token: token.trim() || undefined,
      });
      setSnapshot(next);
      setToken('');
      setDirty(false);
      setMessage('DataRoost 配置已保存。');
    } catch (caught) {
      const info = toSyncErrorInfo(caught);
      if (info.code === 'invalid_config' || info.code === 'invalid_request') {
        setActionError(info.message);
      }
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function onGrantPermission(): Promise<void> {
    if (busy !== null || !snapshot) {
      return;
    }
    setBusy('permission');
    setActionError(null);
    setMessage(null);
    try {
      const granted = await requestOriginPermission(snapshot.baseUrl);
      if (!granted) {
        setActionError(
          `未授权访问 ${syncBaseUrlOriginPattern(snapshot.baseUrl) ?? snapshot.baseUrl}，同步保持暂停；本地项目功能不受影响。`,
        );
        await refresh();
        return;
      }
      setMessage('已授权站点权限，正在重试同步。');
      try {
        setSnapshot(await syncNow());
      } catch (caught) {
        const info = toSyncErrorInfo(caught);
        if (info.code === 'invalid_config' || info.code === 'invalid_request') {
          setActionError(info.message);
        }
        await refresh();
      }
    } finally {
      setBusy(null);
    }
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
  const currentInterval = Number(intervalMinutes);
  const legacyInterval =
    Number.isFinite(currentInterval) && !isAllowedSyncInterval(currentInterval)
      ? currentInterval
      : null;
  const initializedLabel = snapshot?.stats?.initialized
    ? '已完成'
    : state === 'needs_init'
      ? '待初始化'
      : '未完成';
  const hostPermissionLabel = snapshot?.hostPermissionGranted ? '已授权' : '未授权';
  const lastSyncText = snapshot?.lastSyncAt
    ? `${formatSyncDateTime(snapshot.lastSyncAt)}（${syncTriggerLabel(snapshot.lastTrigger)}）`
    : '尚未同步';
  const timerSyncText = snapshot?.scheduled
    ? `已设置 · ${syncIntervalLabel(Math.max(1, snapshot.intervalMinutes))} · 已触发 ${snapshot.timerTriggerCount} 次 · 上次触发 ${formatSyncDateTime(snapshot.lastTimerTriggerAt)}`
    : `未设置 · 已触发 ${snapshot?.timerTriggerCount ?? 0} 次 · 上次触发 ${formatSyncDateTime(snapshot?.lastTimerTriggerAt ?? null)}`;
  const queueText = `待同步 ${snapshot?.stats?.pendingCount ?? 0} 条 · 失败 ${snapshot?.stats?.failedCount ?? 0} 条 · 冲突 ${snapshot?.lastSummary?.conflicts ?? 0} 个`;
  const summaryText = snapshot?.lastSummary
    ? `拉取 ${snapshot.lastSummary.pulled} · 推送 ${snapshot.lastSummary.pushed} · 冲突 ${snapshot.lastSummary.conflicts} · 重同步 ${snapshot.lastSummary.resynced ? '是' : '否'}`
    : '无';
  const recordsText = snapshot?.stats
    ? `${snapshot.stats.recordCount} / ${snapshot.stats.tombstoneCount}`
    : '—';

  return (
    <section class="panel" aria-busy={working}>
      <h2>DataRoost 同步</h2>
      <p class="muted">
        将项目列表（仓库、顺序与匹配规则）作为 doc 集合中的 <code>projects-main</code>{' '}
        记录双向同步到 DataRoost；GitHub 令牌与 Release 缓存不会上传。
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
            <span class="muted">初始化：{initializedLabel}</span>
          </div>
          <div class="sync-details">
            <p>
              <span class="sync-detail-label">服务地址：</span>
              {snapshot.baseUrl}（站点权限：{hostPermissionLabel}）
            </p>
            <p>
              <span class="sync-detail-label">集合：</span>
              {snapshot.collection}（doc）
            </p>
            <p>
              <span class="sync-detail-label">最近同步：</span>
              {lastSyncText}
            </p>
            <p>
              <span class="sync-detail-label">定时同步：</span>
              {timerSyncText}
            </p>
            <p>
              <span class="sync-detail-label">本地队列：</span>
              {queueText}
            </p>
            <p>
              <span class="sync-detail-label">最近同步结果：</span>
              {summaryText}
            </p>
            <p>
              <span class="sync-detail-label">SDK 本地记录 / 墓碑：</span>
              {recordsText}
            </p>
            <p>
              <span class="sync-detail-label">更新时间：</span>
              {formatSyncDateTime(snapshot.updatedAt)}
            </p>
            {snapshot.lastError ? (
              <p class="sync-last-error">
                <span class="sync-detail-label">最近错误：</span>
                {snapshot.lastError.code} · {describeSyncError(snapshot.lastError)}
              </p>
            ) : null}
          </div>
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

      {configured && snapshot && !snapshot.hostPermissionGranted ? (
        <div class="notice notice-warning" role="status">
          <p class="notice-title">需要授权访问 DataRoost 地址</p>
          <p class="notice-detail">
            未授权访问 {snapshot.baseUrl}，同步已暂停；本地项目功能不受影响。授权后会自动重试同步。
          </p>
          <div class="sync-actions">
            <button
              type="button"
              class="primary"
              disabled={working}
              onClick={() => void onGrantPermission()}
            >
              {busy === 'permission' ? '请求授权中…' : '重新授权站点权限'}
            </button>
          </div>
        </div>
      ) : null}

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
              {formatSyncDateTime(snapshot.lastConflict.at)}）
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

      <form class="sync-form" aria-busy={working} onSubmit={(event) => void onSubmit(event)}>
        <div class="sync-form-grid">
          <div class="sync-field sync-field-wide">
            <label for="dataroost-base-url">服务地址</label>
            <input
              id="dataroost-base-url"
              value={baseUrl}
              onInput={(event) => {
                setBaseUrl(event.currentTarget.value);
                setDirty(true);
              }}
              placeholder={DATAROOST_DEFAULT_BASE_URL}
              autocomplete="off"
              spellcheck={false}
            />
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
            <label for="dataroost-interval">同步间隔</label>
            <select
              id="dataroost-interval"
              value={intervalMinutes}
              onChange={(event) => {
                setIntervalMinutes(event.currentTarget.value);
                setDirty(true);
              }}
            >
              {DATAROOST_INTERVAL_OPTIONS_MINUTES.map((minutes) => (
                <option key={minutes} value={String(minutes)}>
                  {syncIntervalLabel(minutes)}
                </option>
              ))}
              {legacyInterval !== null ? (
                <option value={String(legacyInterval)}>
                  {syncIntervalLabel(legacyInterval)}（旧值，请重新选择）
                </option>
              ) : null}
            </select>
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
        {legacyInterval !== null ? (
          <p class="sync-legacy-warning" role="status">
            当前同步间隔 {legacyInterval}{' '}
            分钟不在可选列表中，请重新选择后保存；未重新保存前会保留原配置，后台至少按 1
            分钟周期运行。
          </p>
        ) : null}
        <p class="muted sync-hint">
          集合名需匹配 <code>{'^[a-z0-9][a-z0-9._-]{0,63}$'}</code>
          ，模式创建后不可修改。默认地址 <code>{DATAROOST_DEFAULT_BASE_URL}</code>{' '}
          已常驻授权；填写其他 http/https 地址时会在保存前按需申请该站点的权限。Token 只保存在
          chrome.storage.local 的独立配置项中，不会出现在状态、日志或 URL 中。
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
