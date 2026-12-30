import { describe, expect, it } from 'vitest';
import {
  DOWNLOAD_MIRROR_PRESETS,
  applyMirrorTemplate,
  mirrorOriginForTemplate,
  resolveDownloadUrl,
  validateMirrorTemplate,
} from './download-mirror';

const original = 'https://github.com/octocat/Hello-World/releases/download/v1.0.0/app.zip';

describe('validateMirrorTemplate', () => {
  it('normalizes a prefix into a template containing {url}', () => {
    expect(validateMirrorTemplate(' https://mirror.example/ ')).toEqual({
      ok: true,
      template: 'https://mirror.example/{url}',
    });
    expect(validateMirrorTemplate('https://mirror.example/proxy')).toEqual({
      ok: true,
      template: 'https://mirror.example/proxy/{url}',
    });
  });

  it('accepts a template with {url} in the path or query string', () => {
    expect(validateMirrorTemplate('https://mirror.example/?url={url}')).toEqual({
      ok: true,
      template: 'https://mirror.example/?url={url}',
    });
  });

  it.each([
    '',
    'ftp://mirror.example/',
    'https://user:pass@mirror.example/',
    'not a url',
    'https://mirror.example/has space/',
  ])('rejects invalid template "%s"', (value) => {
    expect(validateMirrorTemplate(value).ok).toBe(false);
  });
});

describe('applyMirrorTemplate', () => {
  it('prepends a prefix template and replaces {url} in a query template', () => {
    expect(applyMirrorTemplate(original, 'https://mirror.example/{url}')).toBe(
      `https://mirror.example/${original}`,
    );
    expect(applyMirrorTemplate(original, 'https://mirror.example/?url={url}')).toBe(
      `https://mirror.example/?url=${original}`,
    );
  });

  it('returns null for unusable templates', () => {
    expect(applyMirrorTemplate(original, 'javascript:alert(1)//{url}')).toBeNull();
    expect(applyMirrorTemplate(original, 'https://user:pass@mirror.example/{url}')).toBeNull();
  });
});

describe('resolveDownloadUrl', () => {
  it('returns the original GitHub URL when no mirror is configured', () => {
    expect(resolveDownloadUrl(original, null)).toEqual({
      url: original,
      mirrored: false,
      mirrorOrigin: null,
    });
  });

  it('applies every preset and returns its origin', () => {
    for (const preset of DOWNLOAD_MIRROR_PRESETS) {
      const resolved = resolveDownloadUrl(original, preset.template);
      expect(resolved.mirrored).toBe(true);
      expect(resolved.url).toBe(`${preset.template.replace('{url}', original)}`);
      expect(resolved.mirrorOrigin).toBe(new URL(preset.template).origin);
    }
  });

  it('does not mirror non-GitHub URLs', () => {
    expect(
      resolveDownloadUrl('https://example.com/file.zip', 'https://mirror.example/{url}'),
    ).toEqual({ url: 'https://example.com/file.zip', mirrored: false, mirrorOrigin: null });
  });
});

describe('mirrorOriginForTemplate', () => {
  it('extracts the origin even when {url} is in the query string', () => {
    expect(mirrorOriginForTemplate('https://mirror.example/?url={url}')).toBe(
      'https://mirror.example',
    );
    expect(mirrorOriginForTemplate('http://192.168.1.2:8080/{url}')).toBe(
      'http://192.168.1.2:8080',
    );
    expect(mirrorOriginForTemplate('invalid')).toBeNull();
  });
});
