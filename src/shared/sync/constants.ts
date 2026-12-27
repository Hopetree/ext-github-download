export const DATAROOST_DEFAULT_BASE_URL = 'http://127.0.0.1:8654';
export const DATAROOST_DEFAULT_COLLECTION = 'ext.github-releases-download.projects';
export const DATAROOST_DEFAULT_INTERVAL_MINUTES = 5;
export const DATAROOST_INTERVAL_OPTIONS_MINUTES = [1, 5, 15, 30, 60, 120, 360, 480, 1440] as const;
export const DATAROOST_MIN_INTERVAL_MINUTES = 1;
export const DATAROOST_MAX_INTERVAL_MINUTES = 1440;
export const DATAROOST_MIN_STORED_INTERVAL_MINUTES = 0.5;

/** Extension-owned key for the DataRoost connection config (includes the token, never logged). */
export const DATAROOST_CONFIG_KEY = 'github-releases-download:dataroost-config';
/** Extension-owned key for the UI-facing sync status summary (never contains the token). */
export const DATAROOST_STATUS_KEY = 'github-releases-download:dataroost-status';
/** Reserved key used by the SDK's chrome.storage adapter. */
export const DATAROOST_SDK_STATE_KEY = 'dataroost:github-releases-download:state';
export const DATAROOST_STATE_NAME = 'github-releases-download';
export const DATAROOST_ALARM_NAME = 'github-releases-download-dataroost-sync';
/**
 * Business document resource IDs follow `<resource-type>-<stable-suffix>`.
 * Resource type `projects` is the project list document; keep this ID stable.
 */
export const DATAROOST_PROJECTS_RECORD_ID = 'projects-main';

export const DATAROOST_COLLECTION_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
export const DATAROOST_TOKEN_PATTERN = /^dr_[A-Za-z0-9_-]+$/;

export const SYNC_MESSAGES = {
  getState: 'github-releases-download:dataroost:get-state',
  saveConfig: 'github-releases-download:dataroost:save-config',
  initialize: 'github-releases-download:dataroost:initialize',
  syncNow: 'github-releases-download:dataroost:sync-now',
  disconnect: 'github-releases-download:dataroost:disconnect',
} as const;
