import { SYNC_MESSAGES } from './constants';
import type {
  SaveSyncConfigInput,
  SyncRequestMessage,
  SyncResponse,
  SyncSnapshot,
  SyncStrategy,
} from './types';

export class SyncRequestError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'SyncRequestError';
    this.code = code;
  }
}

function request(message: SyncRequestMessage): Promise<SyncSnapshot> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage<SyncRequestMessage, SyncResponse | undefined>(
      message,
      (response) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          reject(
            new SyncRequestError(
              'runtime_error',
              lastError.message ?? '后台 Service Worker 未响应',
            ),
          );
          return;
        }
        if (!response) {
          reject(new SyncRequestError('runtime_error', '后台没有响应'));
          return;
        }
        if (!response.ok) {
          reject(new SyncRequestError(response.error.code, response.error.message));
          return;
        }
        resolve(response.state);
      },
    );
  });
}

export function getSyncState(): Promise<SyncSnapshot> {
  return request({ type: SYNC_MESSAGES.getState });
}

export function saveSyncConfig(config: SaveSyncConfigInput): Promise<SyncSnapshot> {
  return request({ type: SYNC_MESSAGES.saveConfig, config });
}

export function initializeSync(strategy: SyncStrategy): Promise<SyncSnapshot> {
  return request({ type: SYNC_MESSAGES.initialize, strategy });
}

export function syncNow(): Promise<SyncSnapshot> {
  return request({ type: SYNC_MESSAGES.syncNow });
}

export function disconnectSync(): Promise<SyncSnapshot> {
  return request({ type: SYNC_MESSAGES.disconnect });
}
