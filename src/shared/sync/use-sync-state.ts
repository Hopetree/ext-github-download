import { useCallback, useEffect, useState } from 'preact/hooks';
import { getSyncState } from './client';
import { DATAROOST_STATUS_KEY } from './constants';
import { formatSyncError } from './format';
import type { SyncSnapshot } from './types';

export interface SyncStateController {
  readonly snapshot: SyncSnapshot | undefined;
  readonly error: string | null;
  readonly refresh: () => Promise<void>;
  readonly setSnapshot: (snapshot: SyncSnapshot) => void;
}

/**
 * Reads the sanitized sync state from the background Service Worker and refreshes whenever
 * the status key changes. Pages never create a DataRoost client themselves.
 */
export function useSyncState(): SyncStateController {
  const [snapshot, setSnapshot] = useState<SyncSnapshot | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await getSyncState();
      setSnapshot(next);
      setError(null);
    } catch (caught) {
      setError(formatSyncError(caught));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const listener = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName === 'local' && DATAROOST_STATUS_KEY in changes) {
        void refresh();
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      chrome.storage.onChanged.removeListener(listener);
    };
  }, [refresh]);

  return { snapshot, error, refresh, setSnapshot };
}
