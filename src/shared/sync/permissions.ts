import { syncBaseUrlOriginPattern } from './config';

/** Checks whether the extension currently has host permission for the base URL origin. */
export async function hasOriginPermission(baseUrl: string): Promise<boolean> {
  const pattern = syncBaseUrlOriginPattern(baseUrl);
  if (!pattern) {
    return false;
  }
  try {
    return await chrome.permissions.contains({ origins: [pattern] });
  } catch {
    return false;
  }
}

/**
 * Ensures the origin permission is granted. For non-default DataRoost origins this asks
 * the user via chrome.permissions.request; call it from a user gesture in the options page.
 */
export async function requestOriginPermission(baseUrl: string): Promise<boolean> {
  const pattern = syncBaseUrlOriginPattern(baseUrl);
  if (!pattern) {
    return false;
  }
  try {
    if (await chrome.permissions.contains({ origins: [pattern] })) {
      return true;
    }
    return await chrome.permissions.request({ origins: [pattern] });
  } catch {
    return false;
  }
}
