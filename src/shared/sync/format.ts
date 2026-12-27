import type { SyncErrorInfo, SyncState, SyncTrigger } from './types';

export function syncStateLabel(state: SyncState): string {
  switch (state) {
    case 'unconfigured':
      return '未配置';
    case 'idle':
      return '等待同步';
    case 'syncing':
      return '同步中…';
    case 'synced':
      return '已同步';
    case 'needs_init':
      return '待初始化';
    case 'error':
      return '同步异常';
  }
}

export function syncStateTone(state: SyncState): 'ok' | 'warn' | 'error' | 'busy' | 'muted' {
  switch (state) {
    case 'synced':
      return 'ok';
    case 'needs_init':
    case 'idle':
      return 'warn';
    case 'error':
      return 'error';
    case 'syncing':
      return 'busy';
    case 'unconfigured':
      return 'muted';
  }
}

export function syncTriggerLabel(trigger: SyncTrigger | null): string {
  if (trigger === null) {
    return '—';
  }
  const labels: Record<SyncTrigger, string> = {
    install: '安装',
    startup: '启动',
    timer: '定时触发',
    manual: '手动同步',
    config: '配置保存',
    'local-change': '项目变更',
  };
  return labels[trigger];
}

/** Local timestamp as YYYY-MM-DD HH:mm:ss; `—` when missing or invalid. */
export function formatSyncDateTime(iso: string | null): string {
  if (iso === null) {
    return '—';
  }
  const millis = Date.parse(iso);
  if (Number.isNaN(millis)) {
    return '—';
  }
  const date = new Date(millis);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

export function syncIntervalLabel(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return '—';
  }
  if (minutes < 1) {
    return `每 ${Math.round(minutes * 60)} 秒`;
  }
  return `每 ${minutes} 分钟`;
}

export function isSyncErrorInfo(value: unknown): value is SyncErrorInfo {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record.code === 'string' && typeof record.message === 'string';
}

export function toSyncErrorInfo(error: unknown): SyncErrorInfo {
  if (isSyncErrorInfo(error)) {
    return { code: error.code, message: error.message };
  }
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return {
      code: typeof code === 'string' ? code : 'error',
      message: error.message,
    };
  }
  return { code: 'error', message: String(error) };
}

export function describeSyncError(error: SyncErrorInfo): string {
  switch (error.code) {
    case 'auth_error':
      return 'DataRoost Token 无效、已过期或被吊销（401）。请在下方填写新的 Token 并保存。';
    case 'permission_required':
      return '缺少访问当前 DataRoost 服务地址的站点权限，同步已暂停；请在下方重新授权。本地项目功能不受影响。';
    case 'forbidden':
      return 'Token 未被允许访问该集合（403）。请在 DataRoost 管理台检查客户端的集合白名单。';
    case 'collection_mode_mismatch':
      return '该集合已存在且不是 doc 模式（409），集合模式创建后不可修改。请改用新的集合名，或到管理台确认集合模式。';
    case 'strategy_required':
      return '本地与服务器都已有项目数据，请显式选择首次接入策略：合并（推荐）或以服务器为准。';
    case 'not_initialized':
      return '集合尚未初始化，请先选择首次接入策略。';
    case 'network_error':
      return '无法连接 DataRoost。请确认服务已在 http://127.0.0.1:8654 启动，且扩展有该地址的访问权限。';
    case 'timeout':
      return '连接 DataRoost 超时，请确认服务状态后重试。';
    case 'protocol_mismatch':
      return '扩展内置 SDK 与 DataRoost 服务协议版本不兼容，请升级 SDK 或服务端。';
    case 'payload_too_large':
      return '项目数据超过 DataRoost 单条载荷上限（默认 512 KiB），请减少项目数量或缩短匹配规则。';
    case 'invalid_payload':
      return '项目数据不是合法的 JSON 载荷，未同步。';
    case 'invalid_remote_payload':
      return 'DataRoost 中的项目文档格式无效，已保留本地项目数据。请在管理台检查记录 projects-main 的内容。';
    case 'invalid_local_projects':
      return '扩展本地项目数据格式无效，暂未同步到 DataRoost。';
    case 'config_missing':
      return '尚未配置 DataRoost 连接，请先填写 Token 并保存配置。';
    case 'invalid_config':
      return error.message;
    case 'storage_error':
      return '写入扩展本地同步状态失败，请重新加载扩展后重试。';
    default:
      return error.message || `DataRoost 同步失败（${error.code}）`;
  }
}

export function formatSyncError(error: unknown): string {
  return describeSyncError(toSyncErrorInfo(error));
}
