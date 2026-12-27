export interface DataroostErrorLike extends Error {
  code: string;
  details?: Record<string, unknown>;
}

export interface StorageAdapter {
  name: string;
  read(): Promise<unknown>;
  write(state: unknown): Promise<void>;
}

export interface CollectionStats {
  collection?: string;
  mode?: string;
  initialized: boolean;
  cursorSince: number;
  recordCount: number;
  tombstoneCount: number;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
}

export interface LocalRecord {
  id: string;
  payload: unknown;
  deleted: boolean;
  rev: number;
  seq: number;
  updated_at: string;
  updated_by: string;
  pending?: boolean;
  failed?: boolean;
}

export interface LiveRecord {
  id: string;
  payload: unknown;
  rev: number;
  seq: number;
  updated_at: string;
  updated_by: string;
}

export interface SyncSummary {
  pulled: number;
  pushed: number;
  conflicts: number;
  resynced: boolean;
}

export interface InitializeResult {
  collection: string;
  strategy: 'merge' | 'server-wins';
  alreadyInitialized: boolean;
  pulled: number;
  pushed: number;
  conflicts: number;
  localOnlyUploaded: number;
  conflictCopies: number;
}

export interface ConflictEvent {
  type: 'conflict';
  collection: string;
  id: string;
  status: 'conflict' | 'deleted_conflict';
  serverRecord: unknown;
  localPayload?: unknown;
  conflictId?: string;
  at: string;
}

export interface ErrorEvent {
  type: 'error';
  collection?: string;
  error: DataroostErrorLike;
  at: string;
}

export interface SyncedEvent {
  type: 'synced';
  collection: string;
  pulled: number;
  pushed: number;
  conflicts: number;
  resynced: boolean;
  at: string;
}

export interface LocalChangeEvent {
  type: 'local-change';
  collection: string;
  id?: string;
  at: string;
}

export type SyncEvent = ConflictEvent | ErrorEvent | SyncedEvent | LocalChangeEvent;

export interface CollectionHandle {
  initialize(options?: { strategy?: 'merge' | 'server-wins' }): Promise<InitializeResult>;
  sync(): Promise<SyncSummary>;
  put(id: string, payload: unknown): Promise<unknown>;
  delete(id: string): Promise<unknown>;
  get(id: string): Promise<unknown>;
  getRecord(id: string): Promise<LocalRecord | undefined>;
  list(): Promise<LiveRecord[]>;
  listRecords(): Promise<LocalRecord[]>;
  stats(): Promise<CollectionStats>;
  retryFailed(): Promise<void>;
  subscribe(listener: (event: SyncEvent) => void): () => void;
}

export interface DataroostClient {
  collection(name: string): CollectionHandle;
  sync(): Promise<{ collections: Record<string, SyncSummary> }>;
  subscribe(listener: (event: SyncEvent) => void): () => void;
}

export interface ClientOptions {
  baseUrl?: string;
  token: string;
  storage: StorageAdapter;
  collections: Record<string, 'kv' | 'doc'>;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  requestTimeoutMs?: number;
  fetch?: typeof fetch;
}

export interface Adapters {
  chromeStorage(options?: { name?: string; prefix?: string }): StorageAdapter;
  chromeStorageAdapter(options?: { name?: string; prefix?: string }): StorageAdapter;
}

export const adapters: Adapters;

export function createClient(options: ClientOptions): Promise<DataroostClient>;
