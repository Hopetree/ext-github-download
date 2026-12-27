import type { SYNC_MESSAGES } from './constants';

export interface SyncConfig {
  readonly baseUrl: string;
  /** DataRoost client token (`dr_...`); stored only in DATAROOST_CONFIG_KEY. */
  readonly token: string;
  readonly collection: string;
  readonly intervalMinutes: number;
}

export interface PublicSyncConfig {
  readonly baseUrl: string;
  readonly collection: string;
  readonly intervalMinutes: number;
}

export const SYNC_STATES = [
  'unconfigured',
  'idle',
  'syncing',
  'synced',
  'needs_init',
  'error',
] as const;

export type SyncState = (typeof SYNC_STATES)[number];

export const SYNC_TRIGGERS = [
  'install',
  'startup',
  'timer',
  'manual',
  'config',
  'local-change',
] as const;

export type SyncTrigger = (typeof SYNC_TRIGGERS)[number];

export type SyncStrategy = 'merge' | 'server-wins';

export interface SyncErrorInfo {
  readonly code: string;
  readonly message: string;
}

export interface SyncSummary {
  readonly pulled: number;
  readonly pushed: number;
  readonly conflicts: number;
  readonly resynced: boolean;
}

export interface SyncStats {
  readonly initialized: boolean;
  readonly cursorSince: number;
  readonly recordCount: number;
  readonly tombstoneCount: number;
  readonly pendingCount: number;
  readonly failedCount: number;
  readonly lastSyncedAt: string | null;
}

export interface SyncConflictInfo {
  readonly id: string;
  readonly status: string;
  readonly conflictId: string | null;
  readonly at: string;
}

/** Persisted under DATAROOST_STATUS_KEY. Must never include the token. */
export interface StoredSyncStatus {
  readonly state: SyncState;
  readonly lastSyncAt: string | null;
  readonly lastTrigger: SyncTrigger | null;
  readonly lastSummary: SyncSummary | null;
  readonly stats: SyncStats | null;
  readonly lastError: SyncErrorInfo | null;
  readonly conflictCopies: readonly string[];
  readonly lastConflict: SyncConflictInfo | null;
  readonly timerTriggerCount: number;
  readonly lastTimerTriggerAt: string | null;
  readonly updatedAt: string | null;
}

/** Sanitized state returned to popup / options through runtime messages. */
export interface SyncSnapshot extends StoredSyncStatus, PublicSyncConfig {
  readonly configured: boolean;
  readonly hasToken: boolean;
  readonly scheduled: boolean;
  readonly hostPermissionGranted: boolean;
}

export interface SaveSyncConfigInput {
  readonly baseUrl?: string;
  readonly collection: string;
  readonly intervalMinutes: number;
  /** Omit or leave empty to keep the already stored token. */
  readonly token?: string;
}

export type SyncRequestMessage =
  | { readonly type: typeof SYNC_MESSAGES.getState }
  | {
      readonly type: typeof SYNC_MESSAGES.saveConfig;
      readonly config: SaveSyncConfigInput;
    }
  | {
      readonly type: typeof SYNC_MESSAGES.initialize;
      readonly strategy: SyncStrategy;
    }
  | { readonly type: typeof SYNC_MESSAGES.syncNow }
  | { readonly type: typeof SYNC_MESSAGES.disconnect };

export type SyncResponse =
  | { readonly ok: true; readonly state: SyncSnapshot }
  | { readonly ok: false; readonly error: SyncErrorInfo };
