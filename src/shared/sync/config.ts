import {
  DATAROOST_COLLECTION_PATTERN,
  DATAROOST_DEFAULT_BASE_URL,
  DATAROOST_DEFAULT_COLLECTION,
  DATAROOST_DEFAULT_INTERVAL_MINUTES,
  DATAROOST_MAX_INTERVAL_MINUTES,
  DATAROOST_MIN_INTERVAL_MINUTES,
  DATAROOST_TOKEN_PATTERN,
} from './constants';
import type { SaveSyncConfigInput, SyncConfig } from './types';

export class SyncConfigError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'SyncConfigError';
    this.code = code;
  }
}

export function defaultSyncConfig(): SyncConfig {
  return {
    baseUrl: DATAROOST_DEFAULT_BASE_URL,
    token: '',
    collection: DATAROOST_DEFAULT_COLLECTION,
    intervalMinutes: DATAROOST_DEFAULT_INTERVAL_MINUTES,
  };
}

export function isSyncConfigured(config: SyncConfig): boolean {
  return DATAROOST_TOKEN_PATTERN.test(config.token);
}

export function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

/** Keeps a readable default when stored configuration is missing or damaged. */
export function normalizeStoredSyncConfig(raw: unknown): SyncConfig {
  const defaults = defaultSyncConfig();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return defaults;
  }
  const record = raw as Record<string, unknown>;
  const baseUrlRaw = typeof record.baseUrl === 'string' ? normalizeBaseUrl(record.baseUrl) : '';
  const baseUrl = baseUrlRaw === DATAROOST_DEFAULT_BASE_URL ? baseUrlRaw : defaults.baseUrl;
  const token = typeof record.token === 'string' ? record.token.trim() : '';
  const collectionRaw = typeof record.collection === 'string' ? record.collection.trim() : '';
  const collection = DATAROOST_COLLECTION_PATTERN.test(collectionRaw)
    ? collectionRaw
    : defaults.collection;
  const intervalRaw =
    typeof record.intervalMinutes === 'number'
      ? record.intervalMinutes
      : Number(record.intervalMinutes);
  const intervalMinutes =
    Number.isFinite(intervalRaw) &&
    intervalRaw >= DATAROOST_MIN_INTERVAL_MINUTES &&
    intervalRaw <= DATAROOST_MAX_INTERVAL_MINUTES
      ? intervalRaw
      : defaults.intervalMinutes;
  return {
    baseUrl,
    token: DATAROOST_TOKEN_PATTERN.test(token) ? token : '',
    collection,
    intervalMinutes,
  };
}

/**
 * Validates form input and returns the complete config. A blank token keeps the stored one,
 * so the options page never needs to send an existing token back to the UI.
 */
export function validateSyncConfigInput(
  input: SaveSyncConfigInput,
  existing: SyncConfig,
): SyncConfig {
  const baseUrl = normalizeBaseUrl(input.baseUrl ?? DATAROOST_DEFAULT_BASE_URL);
  if (baseUrl !== DATAROOST_DEFAULT_BASE_URL) {
    throw new SyncConfigError(
      'invalid_config',
      `当前扩展仅获授权访问默认 DataRoost 地址 ${DATAROOST_DEFAULT_BASE_URL}（host_permissions 仅包含该来源）。`,
    );
  }
  const rawToken = typeof input.token === 'string' ? input.token.trim() : '';
  const token = rawToken === '' ? existing.token : rawToken;
  if (token === '') {
    throw new SyncConfigError('invalid_config', '请填写 DataRoost 客户端 Token（以 dr_ 开头）。');
  }
  if (!DATAROOST_TOKEN_PATTERN.test(token)) {
    throw new SyncConfigError('invalid_config', 'Token 格式不正确，应为 dr_ 开头的字符串。');
  }
  const collection = input.collection.trim();
  if (!DATAROOST_COLLECTION_PATTERN.test(collection)) {
    throw new SyncConfigError(
      'invalid_config',
      '集合名必须匹配 ^[a-z0-9][a-z0-9._-]{0,63}$（小写字母、数字、点、下划线、连字符）。',
    );
  }
  const intervalMinutes = Number(input.intervalMinutes);
  if (
    !Number.isFinite(intervalMinutes) ||
    intervalMinutes < DATAROOST_MIN_INTERVAL_MINUTES ||
    intervalMinutes > DATAROOST_MAX_INTERVAL_MINUTES
  ) {
    throw new SyncConfigError(
      'invalid_config',
      `同步间隔必须在 ${DATAROOST_MIN_INTERVAL_MINUTES} 到 ${DATAROOST_MAX_INTERVAL_MINUTES} 分钟之间。`,
    );
  }
  return { baseUrl, token, collection, intervalMinutes };
}
