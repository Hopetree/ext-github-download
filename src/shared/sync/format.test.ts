import { describe, expect, it } from 'vitest';
import {
  describeSyncError,
  formatSyncError,
  syncIntervalLabel,
  syncStateLabel,
  syncStateTone,
  syncTriggerLabel,
} from './format';

describe('sync labels', () => {
  it('describes every state and trigger', () => {
    expect(syncStateLabel('unconfigured')).toBe('未配置');
    expect(syncStateLabel('syncing')).toBe('同步中…');
    expect(syncStateLabel('needs_init')).toBe('待初始化');
    expect(syncStateTone('synced')).toBe('ok');
    expect(syncStateTone('error')).toBe('error');
    expect(syncTriggerLabel('local-change')).toBe('项目变更');
    expect(syncTriggerLabel(null)).toBe('—');
  });

  it('formats sub-minute and minute intervals', () => {
    expect(syncIntervalLabel(0.5)).toBe('每 30 秒');
    expect(syncIntervalLabel(5)).toBe('每 5 分钟');
    expect(syncIntervalLabel(0)).toBe('—');
  });
});

describe('describeSyncError', () => {
  it.each([
    ['auth_error', /重新|新的 Token/],
    ['forbidden', /白名单/],
    ['strategy_required', /合并/],
    ['network_error', /127\.0\.0\.1:8654/],
  ])('explains %s in user-facing Chinese', (code, pattern) => {
    expect(describeSyncError({ code, message: 'raw' })).toMatch(pattern);
  });

  it('reads a code from an arbitrary error and falls back to its message', () => {
    const error = Object.assign(new Error('custom failure'), { code: 'invalid_config' });
    expect(formatSyncError(error)).toBe('custom failure');
    expect(formatSyncError(new Error('mystery'))).toBe('mystery');
  });
});
