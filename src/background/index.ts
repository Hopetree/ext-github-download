import { adapters, createClient } from '../../vendor/dataroost-sync.esm.js';
import type {
  CollectionHandle,
  CollectionStats,
  DataroostClient,
  SyncEvent,
} from '../../vendor/dataroost-sync.esm.js';
import { STORAGE_KEYS } from '../shared/constants';
import {
  defaultProjectsDocument,
  parseProjectsDocument,
  projectsDocumentsEqual,
} from '../shared/storage/projects-repository';
import type { ProjectsDocument } from '../shared/storage/projects-repository';
import {
  DATAROOST_ALARM_NAME,
  DATAROOST_CONFIG_KEY,
  DATAROOST_MIN_INTERVAL_MINUTES,
  DATAROOST_PROJECTS_RECORD_ID,
  DATAROOST_SDK_STATE_KEY,
  DATAROOST_STATE_NAME,
  DATAROOST_STATUS_KEY,
  SYNC_MESSAGES,
} from '../shared/sync/constants';
import {
  isSyncConfigured,
  normalizeStoredSyncConfig,
  syncBaseUrlOriginPattern,
  validateSyncConfigInput,
} from '../shared/sync/config';
import { isSyncErrorInfo, toSyncErrorInfo } from '../shared/sync/format';
import { hasOriginPermission } from '../shared/sync/permissions';
import { SYNC_STATES, SYNC_TRIGGERS } from '../shared/sync/types';
import type {
  SaveSyncConfigInput,
  StoredSyncStatus,
  SyncConfig,
  SyncConflictInfo,
  SyncSnapshot,
  SyncState,
  SyncStats,
  SyncStrategy,
  SyncSummary,
  SyncTrigger,
} from '../shared/sync/types';

const LOCAL_PUSH_DEBOUNCE_MS = 800;

let clientPromise: Promise<DataroostClient> | null = null;
let syncChain: Promise<unknown> = Promise.resolve();
let localPushTimer: ReturnType<typeof setTimeout> | null = null;

function codeError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSyncState(value: unknown): value is SyncState {
  return typeof value === 'string' && (SYNC_STATES as readonly string[]).includes(value);
}

function isSyncTrigger(value: unknown): value is SyncTrigger {
  return typeof value === 'string' && (SYNC_TRIGGERS as readonly string[]).includes(value);
}

function readNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function parseSyncSummary(value: unknown): SyncSummary | null {
  if (!isRecord(value)) {
    return null;
  }
  return {
    pulled: readNumber(value.pulled),
    pushed: readNumber(value.pushed),
    conflicts: readNumber(value.conflicts),
    resynced: value.resynced === true,
  };
}

function parseSyncStats(value: unknown): SyncStats | null {
  if (!isRecord(value)) {
    return null;
  }
  return {
    initialized: value.initialized === true,
    cursorSince: readNumber(value.cursorSince),
    recordCount: readNumber(value.recordCount),
    tombstoneCount: readNumber(value.tombstoneCount),
    pendingCount: readNumber(value.pendingCount),
    failedCount: readNumber(value.failedCount),
    lastSyncedAt: typeof value.lastSyncedAt === 'string' ? value.lastSyncedAt : null,
  };
}

function parseSyncConflict(value: unknown): SyncConflictInfo | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.at !== 'string') {
    return null;
  }
  return {
    id: value.id,
    status: typeof value.status === 'string' ? value.status : 'conflict',
    conflictId: typeof value.conflictId === 'string' ? value.conflictId : null,
    at: value.at,
  };
}

function defaultStoredStatus(state: SyncState): StoredSyncStatus {
  return {
    state,
    lastSyncAt: null,
    lastTrigger: null,
    lastSummary: null,
    stats: null,
    lastError: null,
    conflictCopies: [],
    lastConflict: null,
    timerTriggerCount: 0,
    lastTimerTriggerAt: null,
    updatedAt: new Date().toISOString(),
  };
}

async function readStoredStatus(): Promise<StoredSyncStatus | null> {
  const stored = await chrome.storage.local.get<Record<string, unknown>>(DATAROOST_STATUS_KEY);
  const raw = stored[DATAROOST_STATUS_KEY];
  if (!isRecord(raw) || !isSyncState(raw.state)) {
    return null;
  }
  return {
    state: raw.state,
    lastSyncAt: typeof raw.lastSyncAt === 'string' ? raw.lastSyncAt : null,
    lastTrigger: isSyncTrigger(raw.lastTrigger) ? raw.lastTrigger : null,
    lastSummary: parseSyncSummary(raw.lastSummary),
    stats: parseSyncStats(raw.stats),
    lastError: isSyncErrorInfo(raw.lastError)
      ? { code: raw.lastError.code, message: raw.lastError.message }
      : null,
    conflictCopies: Array.isArray(raw.conflictCopies)
      ? raw.conflictCopies.filter((item): item is string => typeof item === 'string')
      : [],
    lastConflict: parseSyncConflict(raw.lastConflict),
    timerTriggerCount: readNumber(raw.timerTriggerCount),
    lastTimerTriggerAt: typeof raw.lastTimerTriggerAt === 'string' ? raw.lastTimerTriggerAt : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

async function writeStoredStatus(status: StoredSyncStatus): Promise<void> {
  await chrome.storage.local.set({ [DATAROOST_STATUS_KEY]: status });
}

async function readConfig(): Promise<SyncConfig> {
  const stored = await chrome.storage.local.get<Record<string, unknown>>(DATAROOST_CONFIG_KEY);
  return normalizeStoredSyncConfig(stored[DATAROOST_CONFIG_KEY]);
}

async function getStateSnapshot(): Promise<SyncSnapshot> {
  const config = await readConfig();
  const configured = isSyncConfigured(config);
  const stored = await readStoredStatus();
  const hostPermissionGranted = await hasOriginPermission(config.baseUrl);
  if (!configured) {
    return {
      configured: false,
      hasToken: config.token.length > 0,
      baseUrl: config.baseUrl,
      collection: config.collection,
      intervalMinutes: config.intervalMinutes,
      state: 'unconfigured',
      scheduled: false,
      hostPermissionGranted,
      lastSyncAt: null,
      lastTrigger: null,
      lastSummary: null,
      stats: null,
      lastError: null,
      conflictCopies: [],
      lastConflict: null,
      timerTriggerCount: stored?.timerTriggerCount ?? 0,
      lastTimerTriggerAt: stored?.lastTimerTriggerAt ?? null,
      updatedAt: stored?.updatedAt ?? null,
    };
  }
  const status = stored ?? defaultStoredStatus('idle');
  let scheduled: boolean;
  try {
    scheduled = Boolean(await chrome.alarms.get(DATAROOST_ALARM_NAME));
  } catch {
    scheduled = false;
  }
  return {
    configured: true,
    hasToken: true,
    baseUrl: config.baseUrl,
    collection: config.collection,
    intervalMinutes: config.intervalMinutes,
    scheduled,
    hostPermissionGranted,
    state: status.state === 'unconfigured' ? 'idle' : status.state,
    lastSyncAt: status.lastSyncAt,
    lastTrigger: status.lastTrigger,
    lastSummary: status.lastSummary,
    stats: status.stats,
    lastError: status.lastError,
    conflictCopies: status.conflictCopies,
    lastConflict: status.lastConflict,
    timerTriggerCount: status.timerTriggerCount,
    lastTimerTriggerAt: status.lastTimerTriggerAt,
    updatedAt: status.updatedAt,
  };
}

async function getHandle(config: SyncConfig): Promise<CollectionHandle> {
  if (!clientPromise) {
    clientPromise = createClient({
      baseUrl: config.baseUrl,
      token: config.token,
      storage: adapters.chromeStorage({ name: DATAROOST_STATE_NAME }),
      collections: { [config.collection]: 'doc' },
      maxRetries: 1,
      retryBaseDelayMs: 400,
    });
    clientPromise = clientPromise.catch((error: unknown) => {
      clientPromise = null;
      throw error;
    });
  }
  const client = await clientPromise;
  return client.collection(config.collection);
}

function resetClient(): void {
  clientPromise = null;
}

async function readLocalProjectsDocument(): Promise<ProjectsDocument> {
  const stored = await chrome.storage.local.get<Record<string, unknown>>(STORAGE_KEYS.projects);
  const raw = stored[STORAGE_KEYS.projects];
  if (raw === undefined) {
    return defaultProjectsDocument();
  }
  const parsed = parseProjectsDocument(raw);
  if (!parsed) {
    throw codeError(
      'invalid_local_projects',
      'Local projects document does not match the stored schema',
    );
  }
  return parsed;
}

async function seedLocalProjects(handle: CollectionHandle): Promise<void> {
  const local = await readLocalProjectsDocument();
  if (local.items.length === 0) {
    return;
  }
  const record = await handle.getRecord(DATAROOST_PROJECTS_RECORD_ID);
  const current = record && !record.deleted ? parseProjectsDocument(record.payload) : null;
  if (current && projectsDocumentsEqual(current, local)) {
    return;
  }
  await handle.put(DATAROOST_PROJECTS_RECORD_ID, local);
}

async function applyRemoteProjects(handle: CollectionHandle): Promise<void> {
  const payload = await handle.get(DATAROOST_PROJECTS_RECORD_ID);
  if (payload === undefined) {
    return;
  }
  const remote = parseProjectsDocument(payload);
  if (!remote) {
    throw codeError(
      'invalid_remote_payload',
      'The projects record in DataRoost does not match the projects schema',
    );
  }
  const stored = await chrome.storage.local.get<Record<string, unknown>>(STORAGE_KEYS.projects);
  const rawLocal = stored[STORAGE_KEYS.projects];
  const local =
    rawLocal === undefined ? defaultProjectsDocument() : parseProjectsDocument(rawLocal);
  if (local && projectsDocumentsEqual(local, remote)) {
    return;
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.projects]: remote });
}

function toSyncStats(stats: CollectionStats): SyncStats {
  return {
    initialized: stats.initialized,
    cursorSince: stats.cursorSince,
    recordCount: stats.recordCount,
    tombstoneCount: stats.tombstoneCount,
    pendingCount: stats.pendingCount,
    failedCount: stats.failedCount,
    lastSyncedAt: stats.lastSyncedAt,
  };
}

interface CollectedEvents {
  readonly conflicts: SyncConflictInfo[];
  readonly errors: unknown[];
  readonly stop: () => void;
}

function collectEvents(handle: CollectionHandle): CollectedEvents {
  const conflicts: SyncConflictInfo[] = [];
  const errors: unknown[] = [];
  const unsubscribe = handle.subscribe((event: SyncEvent) => {
    if (event.type === 'conflict') {
      conflicts.push({
        id: event.id,
        status: event.status,
        conflictId: event.conflictId ?? null,
        at: event.at,
      });
    } else if (event.type === 'error') {
      errors.push(event.error);
    }
  });
  return { conflicts, errors, stop: unsubscribe };
}

interface TimerState {
  readonly timerTriggerCount: number;
  readonly lastTimerTriggerAt: string | null;
}

function nextTimerState(trigger: SyncTrigger, previous: StoredSyncStatus | null): TimerState {
  if (trigger === 'timer') {
    return {
      timerTriggerCount: (previous?.timerTriggerCount ?? 0) + 1,
      lastTimerTriggerAt: new Date().toISOString(),
    };
  }
  return {
    timerTriggerCount: previous?.timerTriggerCount ?? 0,
    lastTimerTriggerAt: previous?.lastTimerTriggerAt ?? null,
  };
}

async function writeFailureStatus(
  trigger: SyncTrigger,
  error: unknown,
  timerState?: TimerState,
): Promise<void> {
  const info = toSyncErrorInfo(error);
  if (info.code === 'auth_error') {
    resetClient();
  }
  const previous = await readStoredStatus();
  const state: SyncState =
    info.code === 'strategy_required' || info.code === 'not_initialized' ? 'needs_init' : 'error';
  const base = previous ?? defaultStoredStatus(state);
  const timer = timerState ?? {
    timerTriggerCount: previous?.timerTriggerCount ?? 0,
    lastTimerTriggerAt: previous?.lastTimerTriggerAt ?? null,
  };
  await writeStoredStatus({
    ...base,
    ...timer,
    state,
    lastTrigger: trigger,
    lastError: info,
    updatedAt: new Date().toISOString(),
  });
}

async function performSync(trigger: SyncTrigger, pushLocal = false): Promise<SyncSnapshot> {
  const config = await readConfig();
  if (!isSyncConfigured(config)) {
    await writeStoredStatus(defaultStoredStatus('unconfigured'));
    return getStateSnapshot();
  }
  const previous = await readStoredStatus();
  const timerState = nextTimerState(trigger, previous);
  try {
    if (!(await hasOriginPermission(config.baseUrl))) {
      throw codeError(
        'permission_required',
        `Missing host permission for DataRoost origin ${config.baseUrl}`,
      );
    }
    const handle = await getHandle(config);
    const beforeStats = await handle.stats();
    let localToPush: ProjectsDocument | null = null;
    if (beforeStats.initialized) {
      // Local business storage is updated whenever remote data is applied. If it differs from
      // the SDK record, it is a local edit that was not pushed yet (e.g. while offline or
      // without host permission), so push it before syncing.
      const local = await readLocalProjectsDocument();
      const record = await handle.getRecord(DATAROOST_PROJECTS_RECORD_ID);
      const current = record && !record.deleted ? parseProjectsDocument(record.payload) : null;
      const differs =
        current !== null ? !projectsDocumentsEqual(current, local) : local.items.length > 0;
      if (differs) {
        localToPush = local;
      } else if (pushLocal) {
        return getStateSnapshot();
      }
    }
    await writeStoredStatus({
      ...(previous ?? defaultStoredStatus('idle')),
      ...timerState,
      state: 'syncing',
      lastTrigger: trigger,
      lastError: null,
      updatedAt: new Date().toISOString(),
    });
    if (localToPush) {
      await handle.put(DATAROOST_PROJECTS_RECORD_ID, localToPush);
    }
    const events = collectEvents(handle);
    let summary: SyncSummary;
    try {
      if (!beforeStats.initialized) {
        await seedLocalProjects(handle);
        const initialized = await handle.initialize();
        summary = {
          pulled: initialized.pulled,
          pushed: initialized.pushed,
          conflicts: initialized.conflicts,
          resynced: false,
        };
      } else {
        const synced = await handle.sync();
        summary = {
          pulled: synced.pulled,
          pushed: synced.pushed,
          conflicts: synced.conflicts,
          resynced: synced.resynced,
        };
      }
    } finally {
      events.stop();
    }
    await applyRemoteProjects(handle);
    const [afterStats, live] = await Promise.all([handle.stats(), handle.list()]);
    const conflictCopies = live
      .map((record) => record.id)
      .filter((id) => id.includes('~conflict~'));
    const eventError = events.errors[0];
    const now = new Date().toISOString();
    const lastConflict = events.conflicts.at(-1) ?? previous?.lastConflict ?? null;
    await writeStoredStatus({
      state: eventError === undefined ? 'synced' : 'error',
      lastSyncAt: now,
      lastTrigger: trigger,
      lastSummary: summary,
      stats: toSyncStats(afterStats),
      lastError: eventError === undefined ? null : toSyncErrorInfo(eventError),
      conflictCopies,
      lastConflict,
      ...timerState,
      updatedAt: now,
    });
    return getStateSnapshot();
  } catch (error) {
    await writeFailureStatus(trigger, error, timerState);
    throw error;
  }
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = syncChain.then(task, task);
  syncChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function triggerQueuedSync(trigger: SyncTrigger): Promise<SyncSnapshot> {
  const config = await readConfig();
  if (!isSyncConfigured(config)) {
    return getStateSnapshot();
  }
  try {
    return await enqueue(() => performSync(trigger));
  } catch {
    return getStateSnapshot();
  }
}

async function ensureAlarmForConfig(config: SyncConfig, force: boolean): Promise<void> {
  if (!isSyncConfigured(config)) {
    try {
      await chrome.alarms.clear(DATAROOST_ALARM_NAME);
    } catch {
      // The alarms API may be unavailable while the extension is reloading.
    }
    return;
  }
  if (force) {
    try {
      await chrome.alarms.clear(DATAROOST_ALARM_NAME);
    } catch {
      // Recreating below overwrites an existing alarm anyway.
    }
  }
  const existing = await chrome.alarms.get(DATAROOST_ALARM_NAME);
  if (force || !existing) {
    // Never schedule below the browser's minimum alarm period, even for legacy config values.
    const periodInMinutes = Math.max(DATAROOST_MIN_INTERVAL_MINUTES, config.intervalMinutes);
    await chrome.alarms.create(DATAROOST_ALARM_NAME, {
      delayInMinutes: periodInMinutes,
      periodInMinutes,
    });
  }
}

async function saveConfig(input: SaveSyncConfigInput): Promise<SyncSnapshot> {
  const existing = await readConfig();
  const next = validateSyncConfigInput(input, existing);
  const sameEndpoint = existing.baseUrl === next.baseUrl && existing.collection === next.collection;
  await chrome.storage.local.set({ [DATAROOST_CONFIG_KEY]: next });
  resetClient();
  if (!sameEndpoint || !isSyncConfigured(existing)) {
    await chrome.storage.local.remove(DATAROOST_SDK_STATE_KEY);
    await writeStoredStatus(defaultStoredStatus('idle'));
  }
  await ensureAlarmForConfig(next, true);
  try {
    return await enqueue(() => performSync('config'));
  } catch {
    return getStateSnapshot();
  }
}

async function initializeWithStrategy(strategy: SyncStrategy): Promise<SyncSnapshot> {
  const config = await readConfig();
  if (!isSyncConfigured(config)) {
    throw codeError('config_missing', '尚未配置 DataRoost 客户端 Token');
  }
  await ensureAlarmForConfig(config, false);
  return enqueue(async () => {
    try {
      if (!(await hasOriginPermission(config.baseUrl))) {
        throw codeError(
          'permission_required',
          `Missing host permission for DataRoost origin ${config.baseUrl}`,
        );
      }
      const handle = await getHandle(config);
      const stats = await handle.stats();
      if (!stats.initialized) {
        await seedLocalProjects(handle);
        const events = collectEvents(handle);
        try {
          await handle.initialize({ strategy });
        } finally {
          events.stop();
        }
      }
    } catch (error) {
      await writeFailureStatus('manual', error);
      throw error;
    }
    return performSync('manual');
  });
}

async function disconnect(): Promise<SyncSnapshot> {
  if (localPushTimer !== null) {
    clearTimeout(localPushTimer);
    localPushTimer = null;
  }
  return enqueue(async () => {
    try {
      await chrome.alarms.clear(DATAROOST_ALARM_NAME);
    } catch {
      // Ignore alarm cleanup failures; the config is cleared below.
    }
    await chrome.storage.local.remove([DATAROOST_CONFIG_KEY, DATAROOST_SDK_STATE_KEY]);
    resetClient();
    await writeStoredStatus(defaultStoredStatus('unconfigured'));
    return getStateSnapshot();
  });
}

function scheduleLocalProjectsPush(): void {
  if (localPushTimer !== null) {
    clearTimeout(localPushTimer);
  }
  localPushTimer = setTimeout(() => {
    localPushTimer = null;
    void (async () => {
      const config = await readConfig();
      if (!isSyncConfigured(config)) {
        return;
      }
      try {
        await enqueue(() => performSync('local-change', true));
      } catch {
        // Failure status is stored by performSync.
      }
    })();
  }, LOCAL_PUSH_DEBOUNCE_MS);
}

async function handleMessage(message: unknown): Promise<{ state: SyncSnapshot }> {
  if (!isRecord(message) || typeof message.type !== 'string') {
    throw codeError('invalid_request', '未知消息');
  }
  switch (message.type) {
    case SYNC_MESSAGES.getState:
      return { state: await getStateSnapshot() };
    case SYNC_MESSAGES.saveConfig: {
      const config = message.config;
      if (!isRecord(config)) {
        throw codeError('invalid_request', '保存配置缺少 config');
      }
      const input: SaveSyncConfigInput = {
        baseUrl: typeof config.baseUrl === 'string' ? config.baseUrl : undefined,
        collection: typeof config.collection === 'string' ? config.collection : '',
        intervalMinutes:
          typeof config.intervalMinutes === 'number'
            ? config.intervalMinutes
            : Number(config.intervalMinutes),
        token: typeof config.token === 'string' ? config.token : undefined,
      };
      return { state: await saveConfig(input) };
    }
    case SYNC_MESSAGES.initialize: {
      if (message.strategy !== 'merge' && message.strategy !== 'server-wins') {
        throw codeError('invalid_request', '初始化策略无效');
      }
      return { state: await initializeWithStrategy(message.strategy) };
    }
    case SYNC_MESSAGES.syncNow: {
      const config = await readConfig();
      if (!isSyncConfigured(config)) {
        throw codeError('config_missing', '尚未配置 DataRoost 客户端 Token');
      }
      await ensureAlarmForConfig(config, false);
      return { state: await enqueue(() => performSync('manual')) };
    }
    case SYNC_MESSAGES.disconnect:
      return { state: await disconnect() };
    default:
      throw codeError('invalid_request', `未知消息类型: ${message.type}`);
  }
}

// All listeners are registered synchronously at the top level so MV3 can wake the worker.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== DATAROOST_ALARM_NAME) {
    return;
  }
  void triggerQueuedSync('timer');
});

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    try {
      const config = await readConfig();
      await ensureAlarmForConfig(config, false);
      if (isSyncConfigured(config)) {
        await triggerQueuedSync('install');
      } else {
        await writeStoredStatus(defaultStoredStatus('unconfigured'));
      }
    } catch (error) {
      console.error('[DataRoost] onInstalled failed', toSyncErrorInfo(error));
    }
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void (async () => {
    try {
      const config = await readConfig();
      await ensureAlarmForConfig(config, false);
      if (isSyncConfigured(config)) {
        await triggerQueuedSync('startup');
      } else {
        await writeStoredStatus(defaultStoredStatus('unconfigured'));
      }
    } catch (error) {
      console.error('[DataRoost] onStartup failed', toSyncErrorInfo(error));
    }
  })();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') {
    return;
  }
  if (STORAGE_KEYS.projects in changes) {
    scheduleLocalProjectsPush();
  }
});

chrome.permissions.onRemoved.addListener((removed) => {
  void (async () => {
    try {
      const config = await readConfig();
      if (!isSyncConfigured(config)) {
        return;
      }
      const pattern = syncBaseUrlOriginPattern(config.baseUrl);
      if (!pattern || !(removed.origins ?? []).includes(pattern)) {
        return;
      }
      resetClient();
      const previous = await readStoredStatus();
      const base = previous ?? defaultStoredStatus('error');
      await writeStoredStatus({
        ...base,
        state: 'error',
        lastError: {
          code: 'permission_required',
          message: `Missing host permission for DataRoost origin ${config.baseUrl}`,
        },
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error('[DataRoost] permission removal handling failed', toSyncErrorInfo(error));
    }
  })();
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  handleMessage(message)
    .then((result) => {
      sendResponse({ ok: true, ...result });
    })
    .catch((error: unknown) => {
      sendResponse({ ok: false, error: toSyncErrorInfo(error) });
    });
  return true;
});

async function bootOnWake(): Promise<void> {
  try {
    const config = await readConfig();
    await ensureAlarmForConfig(config, false);
    const stored = await readStoredStatus();
    if (!isSyncConfigured(config)) {
      if (!stored || stored.state !== 'unconfigured') {
        await writeStoredStatus(defaultStoredStatus('unconfigured'));
      }
    } else if (!stored) {
      await writeStoredStatus(defaultStoredStatus('idle'));
    }
  } catch (error) {
    console.error('[DataRoost] boot failed', toSyncErrorInfo(error));
  }
}

void bootOnWake();
