import { GITHUB_HOST } from '../constants';
import { AppError } from '../errors';

/** Opens a release file in a new background tab so that the browser itself downloads it. */
export interface DownloadTabOpener {
  open(url: string): Promise<void>;
}

/** The part of `chrome.tabs` the opener relies on; small enough to fake in tests. */
export interface TabPort {
  create(url: string): Promise<unknown>;
}

export function createDownloadTabOpener(port: TabPort): DownloadTabOpener {
  return {
    async open(url) {
      // Release data comes from the network; never hand the browser anything but a GitHub file.
      if (!isGithubFileUrl(url)) {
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
