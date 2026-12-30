import { describe, expect, it, vi } from 'vitest';
import { createDownloadTabOpener, isGithubFileUrl } from './download-tab';

const file = 'https://github.com/octocat/Hello-World/releases/download/v1.0.0/app.zip';

describe('isGithubFileUrl', () => {
  it.each([
    ['https://github.com/a/b/releases/download/v1/a.zip', true],
    ['https://github.com/a/b/archive/refs/tags/v1.zip', true],
    ['http://github.com/a/b/releases/download/v1/a.zip', false],
    ['https://www.github.com/a/b/releases/download/v1/a.zip', false],
    ['https://github.com.evil.example/a/b/releases/download/v1/a.zip', false],
    ['https://github.com:8443/a/b/releases/download/v1/a.zip', false],
    ['https://user:pass@github.com/a/b/releases/download/v1/a.zip', false],
    ['https://release-assets.githubusercontent.com/a/file.zip', false],
    ['javascript:alert(1)', false],
    ['file:///Users/me/a.zip', false],
    ['not a url', false],
  ])('classifies %s as %s', (value, expected) => {
    expect(isGithubFileUrl(value)).toBe(expected);
  });
});

describe('createDownloadTabOpener', () => {
  it('opens the file in a new tab through the port', async () => {
    const port = { create: vi.fn(async () => undefined) };

    await createDownloadTabOpener(port).open(file);

    expect(port.create).toHaveBeenCalledExactlyOnceWith(file);
  });

  it('refuses to open anything that is not a GitHub file', async () => {
    const port = { create: vi.fn(async () => undefined) };

    await expect(
      createDownloadTabOpener(port).open('https://evil.example/a.zip'),
    ).rejects.toMatchObject({ code: 'DOWNLOAD_FAILED' });
    expect(port.create).not.toHaveBeenCalled();
  });

  it('opens a configured mirror URL only when its exact origin is allowed', async () => {
    const port = { create: vi.fn(async () => undefined) };
    const mirrorUrl = `https://mirror.example/${file}`;
    const opener = createDownloadTabOpener(port);

    await opener.open(mirrorUrl, { allowedOrigins: ['https://mirror.example'] });
    expect(port.create).toHaveBeenCalledExactlyOnceWith(mirrorUrl);

    await expect(
      opener.open('https://other.example/file.zip', {
        allowedOrigins: ['https://mirror.example'],
      }),
    ).rejects.toMatchObject({ code: 'DOWNLOAD_FAILED' });
    await expect(
      opener.open('https://user:pass@mirror.example/file.zip', {
        allowedOrigins: ['https://mirror.example'],
      }),
    ).rejects.toMatchObject({ code: 'DOWNLOAD_FAILED' });
  });

  it('reports a tab the browser would not open as DOWNLOAD_FAILED and keeps the cause', async () => {
    const cause = new Error('No window in this context');
    const port = { create: () => Promise.reject(cause) };

    const error = await createDownloadTabOpener(port)
      .open(file)
      .catch((thrown: unknown) => thrown);

    expect(error).toMatchObject({ code: 'DOWNLOAD_FAILED', details: { url: file } });
    expect((error as { cause?: unknown }).cause).toBe(cause);
  });
});
