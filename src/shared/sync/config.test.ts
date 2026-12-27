import { describe, expect, it } from 'vitest';
import { DATAROOST_DEFAULT_BASE_URL } from './constants';
import {
  defaultSyncConfig,
  isAllowedSyncInterval,
  isSyncConfigured,
  normalizeStoredSyncConfig,
  syncBaseUrlOriginPattern,
  validateSyncConfigInput,
} from './config';

const existing = {
  baseUrl: DATAROOST_DEFAULT_BASE_URL,
  token: 'dr_existing_token-123',
  collection: 'ext.github-releases-download.projects',
  intervalMinutes: 5,
};

describe('validateSyncConfigInput', () => {
  it('accepts a token, collection and an interval from the dropdown options', () => {
    expect(
      validateSyncConfigInput(
        {
          baseUrl: DATAROOST_DEFAULT_BASE_URL,
          collection: ' ext.projects ',
          intervalMinutes: 15,
          token: ' dr_new_token ',
        },
        defaultSyncConfig(),
      ),
    ).toEqual({
      baseUrl: DATAROOST_DEFAULT_BASE_URL,
      token: 'dr_new_token',
      collection: 'ext.projects',
      intervalMinutes: 15,
    });
    expect(
      validateSyncConfigInput(
        { collection: 'ext.projects', intervalMinutes: 1440, token: existing.token },
        defaultSyncConfig(),
      ).intervalMinutes,
    ).toBe(1440);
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

  it('accepts a custom http/https baseUrl and derives its origin permission pattern', () => {
    expect(
      validateSyncConfigInput(
        {
          baseUrl: 'https://dataroost.example.lan:8654/',
          collection: existing.collection,
          intervalMinutes: 5,
          token: existing.token,
        },
        existing,
      ).baseUrl,
    ).toBe('https://dataroost.example.lan:8654');
    expect(syncBaseUrlOriginPattern('http://192.168.1.20:8654')).toBe('http://192.168.1.20:8654/*');
    expect(syncBaseUrlOriginPattern('https://dataroost.lan')).toBe('https://dataroost.lan/*');
  });

  it.each([
    'ftp://127.0.0.1:8654',
    'http://127.0.0.1:8654/path',
    'http://user:pass@127.0.0.1:8654',
    'not a url',
  ])('rejects an invalid baseUrl "%s"', (baseUrl) => {
    expect(() =>
      validateSyncConfigInput(
        { baseUrl, collection: existing.collection, intervalMinutes: 5, token: existing.token },
        existing,
      ),
    ).toThrow(/服务地址必须是/);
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

  it.each([0, 0.5, 2, 61, 1441, Number.NaN])(
    'rejects interval %s outside the dropdown options',
    (intervalMinutes) => {
      expect(() =>
        validateSyncConfigInput(
          { collection: existing.collection, intervalMinutes, token: existing.token },
          defaultSyncConfig(),
        ),
      ).toThrow(/请从列表中选择同步间隔/);
    },
  );
});

describe('sync interval and URL helpers', () => {
  it('accepts only the documented dropdown intervals for new saves', () => {
    expect(isAllowedSyncInterval(1)).toBe(true);
    expect(isAllowedSyncInterval(1440)).toBe(true);
    expect(isAllowedSyncInterval(2)).toBe(false);
    expect(isAllowedSyncInterval(0.5)).toBe(false);
  });

  it('returns null for URLs with unsupported origins or paths', () => {
    expect(syncBaseUrlOriginPattern('http://[:')).toBeNull();
    expect(syncBaseUrlOriginPattern('file:///tmp/db')).toBeNull();
    expect(syncBaseUrlOriginPattern('http://127.0.0.1:8654/api')).toBeNull();
  });
});

describe('normalizeStoredSyncConfig', () => {
  it('returns defaults for missing or damaged data', () => {
    expect(normalizeStoredSyncConfig(undefined)).toEqual(defaultSyncConfig());
    expect(normalizeStoredSyncConfig('not-an-object')).toEqual(defaultSyncConfig());
    expect(normalizeStoredSyncConfig({ collection: 'Bad Name', intervalMinutes: 9999 })).toEqual(
      defaultSyncConfig(),
    );
  });

  it('preserves custom stored baseUrl and legacy intervals not in the dropdown', () => {
    expect(
      normalizeStoredSyncConfig({
        baseUrl: 'https://dataroost.example.lan:8654/',
        token: 'not-a-token',
        collection: 'ext.custom.projects',
        intervalMinutes: 2,
      }),
    ).toEqual({
      baseUrl: 'https://dataroost.example.lan:8654',
      token: '',
      collection: 'ext.custom.projects',
      intervalMinutes: 2,
    });
    expect(
      normalizeStoredSyncConfig({
        baseUrl: `${DATAROOST_DEFAULT_BASE_URL}/`,
        token: existing.token,
        collection: 'ext.custom.projects',
        intervalMinutes: 15,
      }),
    ).toEqual({
      baseUrl: DATAROOST_DEFAULT_BASE_URL,
      token: existing.token,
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
