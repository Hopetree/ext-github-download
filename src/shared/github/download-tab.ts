import { GITHUB_HOST } from '../constants';
import { AppError } from '../errors';

export interface DownloadTabOpenOptions {
  /** Extra exact origins explicitly allowed for a configured download mirror. */
  readonly allowedOrigins?: readonly string[];
}

/** Opens a release file in a new background tab so that the browser itself downloads it. */
export interface DownloadTabOpener {
  open(url: string, options?: DownloadTabOpenOptions): Promise<void>;
}

/** The part of `chrome.tabs` the opener relies on; small enough to fake in tests. */
export interface TabPort {
  create(url: string): Promise<unknown>;
}

export function createDownloadTabOpener(port: TabPort): DownloadTabOpener {
  return {
    async open(url, options) {
      // Release data comes from the network; only GitHub files or an explicitly configured
      // mirror origin may be handed to the browser.
      if (!isGithubFileUrl(url) && !isAllowedMirrorUrl(url, options?.allowedOrigins ?? [])) {
        throw new AppError('DOWNLOAD_FAILED', 'Refusing to open a file not hosted on GitHub', {
          url,
        });
      }
      try {
        await port.create(url);
      } catch (error) {
        throw new AppError(
          'DOWNLOAD_FAILED',
          'Could not open the download in a new tab',
          { url },
          { cause: error },
        );
      }
    },
  };
}

function isAllowedMirrorUrl(value: string, allowedOrigins: readonly string[]): boolean {
  if (allowedOrigins.length === 0) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    url.username === '' &&
    url.password === '' &&
    allowedOrigins.includes(url.origin)
  );
}

/** `https://github.com/…` without embedded credentials, a port or another scheme. */
export function isGithubFileUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.hostname === GITHUB_HOST &&
    url.port === '' &&
    url.username === '' &&
    url.password === ''
  );
}
