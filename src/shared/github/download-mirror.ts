import { isGithubFileUrl } from './download-tab';

export interface DownloadMirrorPreset {
  readonly id: string;
  readonly label: string;
  /** `{url}` is replaced with the full GitHub download URL. */
  readonly template: string;
}

export const DOWNLOAD_MIRROR_PRESETS: readonly DownloadMirrorPreset[] = [
  { id: 'gh-proxy', label: 'gh-proxy.com', template: 'https://gh-proxy.com/{url}' },
  { id: 'gh-proxy-org', label: 'gh-proxy.org', template: 'https://gh-proxy.org/{url}' },
  { id: 'ghproxy-net', label: 'ghproxy.net', template: 'https://ghproxy.net/{url}' },
  { id: 'ghfast', label: 'ghfast.top', template: 'https://ghfast.top/{url}' },
];

export const DOWNLOAD_MIRROR_URL_PLACEHOLDER = '{url}';

export type MirrorTemplateValidation =
  | { readonly ok: true; readonly template: string }
  | { readonly ok: false; readonly message: string };

/**
 * Accepts a mirror prefix (`https://mirror.example/`) or a template containing `{url}`
 * (`https://mirror.example/?url={url}`). Prefixes are normalized to templates.
 */
export function validateMirrorTemplate(input: string): MirrorTemplateValidation {
  const trimmed = input.trim();
  if (trimmed === '') {
    return { ok: false, message: '请输入镜像地址或包含 {url} 的镜像模板。' };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, message: '镜像地址不能包含空白字符。' };
  }
  const template = trimmed.includes(DOWNLOAD_MIRROR_URL_PLACEHOLDER)
    ? trimmed
    : `${trimmed.replace(/\/+$/, '')}/${DOWNLOAD_MIRROR_URL_PLACEHOLDER}`;
  if (!/^https?:\/\//i.test(template)) {
    return { ok: false, message: '镜像地址必须以 http:// 或 https:// 开头。' };
  }
  const sample = 'https://github.com/octocat/Hello-World/releases/download/v1.0.0/app.zip';
  try {
    const url = new URL(template.replaceAll(DOWNLOAD_MIRROR_URL_PLACEHOLDER, sample));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { ok: false, message: '镜像地址必须以 http:// 或 https:// 开头。' };
    }
    if (url.username !== '' || url.password !== '') {
      return { ok: false, message: '镜像地址不能包含用户名或密码。' };
    }
  } catch {
    return { ok: false, message: '镜像地址格式不正确。' };
  }
  return { ok: true, template };
}

export function applyMirrorTemplate(originalUrl: string, template: string): string | null {
  const candidate = template.replaceAll(DOWNLOAD_MIRROR_URL_PLACEHOLDER, originalUrl);
  try {
    const url = new URL(candidate);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username !== '' ||
      url.password !== ''
    ) {
      return null;
    }
  } catch {
    return null;
  }
  return candidate;
}

export interface ResolvedDownloadUrl {
  readonly url: string;
  readonly mirrored: boolean;
  /** Origin to allow in the download tab opener when a mirror was applied. */
  readonly mirrorOrigin: string | null;
}

export function resolveDownloadUrl(
  originalUrl: string,
  mirrorTemplate: string | null,
): ResolvedDownloadUrl {
  if (mirrorTemplate === null || !isGithubFileUrl(originalUrl)) {
    return { url: originalUrl, mirrored: false, mirrorOrigin: null };
  }
  const mirroredUrl = applyMirrorTemplate(originalUrl, mirrorTemplate);
  if (mirroredUrl === null) {
    return { url: originalUrl, mirrored: false, mirrorOrigin: null };
  }
  const mirrorOrigin = mirrorOriginForTemplate(mirrorTemplate);
  return { url: mirroredUrl, mirrored: mirrorOrigin !== null, mirrorOrigin };
}

export function mirrorOriginForTemplate(template: string | null): string | null {
  if (template === null) {
    return null;
  }
  const prefix = template.split(DOWNLOAD_MIRROR_URL_PLACEHOLDER)[0] ?? '';
  try {
    const url = new URL(prefix);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}
