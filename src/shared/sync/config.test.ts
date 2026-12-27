import { describe, expect, it } from 'vitest';
import { DATAROOST_DEFAULT_BASE_URL } from './constants';
import {
  defaultSyncConfig,
  isSyncConfigured,
  normalizeStoredSyncConfig,
  validateSyncConfigInput,
} from './config';

const existing = {
  baseUrl: DATAROOST_DEFAULT_BASE_URL,
  token: 'dr_existing_token-123',
  collection: 'ext.github-releases-download.projects',
  intervalMinutes: 5,
};

describe('validateSyncConfigInput', () => {
  it('accepts a token, collection and interval within range', () => {
    expect(
      validateSyncConfigInput(
        {
          baseUrl: DATAROOST_DEFAULT_BASE_URL,
          collection: ' ext.projects ',
          intervalMinutes: 0.5,
          token: ' dr_new_token ',
        },
        defaultSyncConfig(),
      ),
    ).toEqual({
      baseUrl: DATAROOST_DEFAULT_BASE_URL,
      token: 'dr_new_token',
      collection: 'ext.projects',
      intervalMinutes: 0.5,
    });
  });

  it('keeps the stored token when the token field is left blank', () => {
    const result = validateSyncConfigInput(
      {
        collection: existing.collection,
        intervalMinutes: 15,
      },
      existing,
    );
    expect(result).toEqual({ ...existing, intervalMinutes: 15 });
  });

  it('requires a token when none is stored yet', () => {
    expect(() =>
      validateSyncConfigInput(
        { collection: existing.collection, intervalMinutes: 5 },
        { ...existing, token: '' },
      ),
    ).toThrow(/请填写 DataRoost 客户端 Token/);
  });

  it('rejects an unsupported baseUrl', () => {
    expect(() =>
      validateSyncConfigInput(
        {
          baseUrl: 'http://192.168.1.20:8654',
          collection: existing.collection,
          intervalMinutes: 5,
          token: existing.token,
        },
        existing,
      ),
    ).toThrow(/默认 DataRoost 地址/);
  });

  it.each([
    ['missing prefix', 'abc_123'],
    ['contains whitespace', 'dr_abc 123'],
  ])('rejects a malformed token (%s)', (_label, token) => {
    expect(() =>
      validateSyncConfigInput(
        { collection: existing.collection, intervalMinutes: 5, token },
        defaultSyncConfig(),
      ),
    ).toThrow(/Token 格式不正确/);
  });

  it.each(['Ext.Bad', 'has space', '', 'a'.repeat(65)])(
    'rejects an invalid collection name "%s"',
    (collection) => {
      expect(() =>
        validateSyncConfigInput(
          { collection, intervalMinutes: 5, token: existing.token },
          defaultSyncConfig(),
        ),
      ).toThrow(/集合名必须匹配/);
    },
  );

  it.each([0, 0.4, 61, Number.NaN])('rejects interval %s', (intervalMinutes) => {
    expect(() =>
      validateSyncConfigInput(
        { collection: existing.collection, intervalMinutes, token: existing.token },
        defaultSyncConfig(),
      ),
    ).toThrow(/同步间隔必须在/);
  });
});

describe('normalizeStoredSyncConfig', () => {
  it('returns defaults for missing or damaged data', () => {
    expect(normalizeStoredSyncConfig(undefined)).toEqual(defaultSyncConfig());
    expect(normalizeStoredSyncConfig('not-an-object')).toEqual(defaultSyncConfig());
    expect(normalizeStoredSyncConfig({ collection: 'Bad Name', intervalMinutes: 999 })).toEqual(
      defaultSyncConfig(),
    );
  });

  it('keeps valid stored fields and drops an invalid token', () => {
    expect(
      normalizeStoredSyncConfig({
        baseUrl: `${DATAROOST_DEFAULT_BASE_URL}/`,
        token: 'not-a-token',
        collection: 'ext.custom.projects',
        intervalMinutes: 15,
      }),
    ).toEqual({
      baseUrl: DATAROOST_DEFAULT_BASE_URL,
      token: '',
      collection: 'ext.custom.projects',
      intervalMinutes: 15,
    });
  });
});

describe('isSyncConfigured', () => {
  it('requires a token in the documented format', () => {
    expect(isSyncConfigured(existing)).toBe(true);
    expect(isSyncConfigured({ ...existing, token: '' })).toBe(false);
    expect(isSyncConfigured({ ...existing, token: 'bad_token' })).toBe(false);
  });
});
