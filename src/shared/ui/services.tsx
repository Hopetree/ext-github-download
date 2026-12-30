import { createContext } from 'preact';
import type { ComponentChildren } from 'preact';
import { useContext, useState } from 'preact/hooks';
import { createDownloadTabOpener } from '../github/download-tab';
import type { DownloadTabOpener } from '../github/download-tab';
import { GithubClient } from '../github/github-client';
import { AuthRepository } from '../storage/auth-repository';
import { DownloadSettingsRepository } from '../storage/download-settings-repository';
import { createLocalKeyValueStorage } from '../storage/key-value-storage';
import type { KeyValueStorage } from '../storage/key-value-storage';
import { ProjectsRepository } from '../storage/projects-repository';
import { ReleaseCacheRepository } from '../storage/release-cache-repository';

/** Everything an extension page needs to reach the browser, storage and GitHub. */
export interface UiServices {
  readonly projects: ProjectsRepository;
  readonly releaseCache: ReleaseCacheRepository;
  /** The optional GitHub access token. */
  readonly auth: AuthRepository;
  /** Local-only download preferences such as the optional mirror source. */
  readonly downloadSettings: DownloadSettingsRepository;
  readonly github: GithubClient;
  /** Opens a release file in a new tab so that the browser downloads it. */
  readonly downloadTab: DownloadTabOpener;
  /** Persistent storage, exposed for change subscriptions. */
  readonly local: KeyValueStorage;
  readonly openOptionsPage: () => Promise<void>;
}

export function createUiServices(): UiServices {
  const local = createLocalKeyValueStorage();
  const auth = new AuthRepository(local);
  return {
    projects: new ProjectsRepository(local),
    releaseCache: new ReleaseCacheRepository(local),
    auth,
    downloadSettings: new DownloadSettingsRepository(local),
    github: new GithubClient({ getToken: () => auth.getToken() }),
    downloadTab: createDownloadTabOpener({
      // Opened in the background so the popup stays open for the next download.
      create: (url) => chrome.tabs.create({ url, active: false }),
    }),
    local,
    openOptionsPage: () => chrome.runtime.openOptionsPage(),
  };
}

export const ServicesContext = createContext<UiServices | null>(null);

/**
 * Creates the services while rendering, inside the error boundary: if a browser API the
 * extension relies on is missing, the boundary shows an explanation instead of an empty page.
 */
export function ServicesProvider({ children }: { readonly children: ComponentChildren }) {
  const [services] = useState(createUiServices);
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): UiServices {
  const services = useContext(ServicesContext);
  if (services === null) {
    throw new Error('UiServices were not provided');
  }
  return services;
}
