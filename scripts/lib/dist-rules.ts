/**
 * Rules a built `dist/` must satisfy before it may be loaded or packaged. They encode the
 * acceptance rules of this project: every file the manifest points at exists, no remote
 * code, nothing that violates the extension CSP, no catch-all permissions, and every
 * extension API the code calls is covered by a declared permission.
 */

/** Files of a build output, keyed by `/`-separated path relative to its root. */
export type FileMap = ReadonlyMap<string, Uint8Array>;

const manifestSchema = {
  manifest_version: 3,
};

export function findDistProblems(files: FileMap): string[] {
  const problems: string[] = [];
  const manifestBytes = files.get('manifest.json');
  if (!manifestBytes) {
    return ['manifest.json is missing from the build output'];
  }

  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as Record<string, unknown>;
  } catch (error) {
    return [
      `manifest.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    ];
  }
  if (manifest.manifest_version !== manifestSchema.manifest_version) {
    problems.push(`manifest_version must be ${manifestSchema.manifest_version}`);
  }
  if (typeof manifest.name !== 'string' || typeof manifest.version !== 'string') {
    problems.push('manifest.json must declare a string "name" and "version"');
  }

  for (const referenced of manifestLocalPaths(manifest)) {
    if (!isLocalPath(referenced)) {
      problems.push(`manifest.json references a remote file: ${referenced}`);
    } else if (!files.has(normalizePath(referenced))) {
      problems.push(
        `manifest.json references a file that is not in the build output: ${referenced}`,
      );
    }
  }

  problems.push(...checkPermissions(manifest));
  const scripts: Array<[path: string, source: string]> = [];
  for (const [path, bytes] of files) {
    if (path.endsWith('.html')) {
      problems.push(...checkHtml(path, new TextDecoder().decode(bytes), files));
    } else if (path.endsWith('.js')) {
      const source = new TextDecoder().decode(bytes);
      scripts.push([path, source]);
      problems.push(...checkScript(path, source));
    }
  }
  problems.push(...checkApiPermissions(manifest, scripts));
  return problems;
}

/**
 * Chrome does not expose an extension API until its permission is granted. Measured on
 * Chrome 158: without the "storage" permission `chrome.storage` is `undefined`, and code
 * that calls it throws. Such an API must therefore be declared in the manifest.
 */
const APIS_GATED_BY_PERMISSION: ReadonlyArray<readonly [namespace: string, permission: string]> = [
  ['storage', 'storage'],
];

function checkApiPermissions(
  manifest: Record<string, unknown>,
  scripts: readonly (readonly [path: string, source: string])[],
): string[] {
  const problems: string[] = [];
  const required = permissionList(manifest.permissions);
  for (const [namespace, permission] of APIS_GATED_BY_PERMISSION) {
    const usedIn = scripts
      .filter(([, source]) => new RegExp(`\\bchrome\\.${namespace}\\.`).test(source))
      .map(([path]) => path);
    if (usedIn.length === 0 || required.includes(permission)) {
      continue;
    }
    problems.push(
      `scripts call chrome.${namespace} (${usedIn.join(', ')}) but manifest.json does not declare the "${permission}" permission as a required permission`,
    );
  }
  return problems;
}

function permissionList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** Every local or remote file path a manifest can point at. */
export function manifestLocalPaths(manifest: Record<string, unknown>): string[] {
  const paths: string[] = [];
  const strings = (list: unknown): string[] =>
    Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];

  const background = asRecord(manifest.background);
  if (typeof background?.service_worker === 'string') {
    paths.push(background.service_worker);
  }
  for (const key of ['action', 'browser_action', 'page_action', 'sidebar_action']) {
    const entry = asRecord(manifest[key]);
    const popup = entry?.default_popup ?? entry?.default_panel;
    if (typeof popup === 'string') {
      paths.push(popup);
    }
    if (entry?.default_icon !== undefined) {
      paths.push(...iconPaths(entry.default_icon));
    }
  }
  if (manifest.icons !== undefined) {
    paths.push(...iconPaths(manifest.icons));
  }
  for (const key of ['options_ui', 'options_page']) {
    const options = manifest[key];
    if (typeof options === 'string') {
      paths.push(options);
    } else if (typeof asRecord(options)?.page === 'string') {
      paths.push((options as { page: string }).page);
    }
  }
  if (typeof manifest.devtools_page === 'string') {
    paths.push(manifest.devtools_page);
  }
  for (const script of Array.isArray(manifest.content_scripts) ? manifest.content_scripts : []) {
    const record = asRecord(script);
    paths.push(...strings(record?.js), ...strings(record?.css));
  }
  for (const resource of Array.isArray(manifest.web_accessible_resources)
    ? manifest.web_accessible_resources
    : []) {
    if (typeof resource === 'string') {
      paths.push(resource);
    } else {
      paths.push(...strings(asRecord(resource)?.resources));
    }
  }
  const overrides = asRecord(manifest.chrome_url_overrides);
  if (overrides) {
    paths.push(...strings(Object.values(overrides)));
  }
  paths.push(...strings(asRecord(manifest.sandbox)?.pages));
  return paths;
}

const BROAD_MATCH_PATTERNS = new Set(['<all_urls>', '*://*/*', 'http://*/*', 'https://*/*']);
/** Optional host permissions may declare the http/https wildcard range for user-driven requests. */
const ALLOWED_OPTIONAL_HOST_PATTERNS = new Set(['http://*/*', 'https://*/*']);

function checkPermissions(manifest: Record<string, unknown>): string[] {
  const problems: string[] = [];
  for (const key of [
    'permissions',
    'optional_permissions',
    'host_permissions',
    'optional_host_permissions',
  ]) {
    const list = manifest[key];
    if (!Array.isArray(list)) {
      continue;
    }
    for (const permission of list) {
      if (typeof permission !== 'string' || !BROAD_MATCH_PATTERNS.has(permission)) {
        continue;
      }
      if (key === 'optional_host_permissions' && ALLOWED_OPTIONAL_HOST_PATTERNS.has(permission)) {
        continue;
      }
      problems.push(
        `manifest.json must not request the catch-all pattern "${permission}" (${key})`,
      );
    }
  }
  return problems;
}

function checkHtml(path: string, html: string, files: FileMap): string[] {
  const problems: string[] = [];
  for (const [tag, attributes] of matchTags(html, 'script')) {
    const src = attributeValue(attributes, 'src');
    if (src === null) {
      problems.push(
        `${path}: ${tag} has no src attribute; inline scripts violate the extension CSP`,
      );
    } else if (!isLocalPath(src)) {
      problems.push(`${path}: <script> loads remote code from ${src}`);
    } else if (!files.has(normalizePath(joinPath(path, src)))) {
      problems.push(`${path}: <script> references a file that is not in the build output: ${src}`);
    }
  }
  for (const [, attributes] of matchTags(html, 'link')) {
    const href = attributeValue(attributes, 'href');
    if (href !== null && !isLocalPath(href)) {
      problems.push(`${path}: <link> loads a remote resource from ${href}`);
    } else if (href !== null && !files.has(normalizePath(joinPath(path, href)))) {
      problems.push(`${path}: <link> references a file that is not in the build output: ${href}`);
    }
  }
  return problems;
}

/** Each pattern is exclusive, so one offence is reported once. */
const FORBIDDEN_SCRIPT_PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/\beval\s*\(/, 'calls eval()'],
  [/\bnew\s+Function\s*\(/, 'creates a function from a string with new Function()'],
  [/(?<!new\s)\bFunction\s*\(\s*["'`]/, 'creates a function from a string literal'],
  [/\bimport\s*\(\s*["'`]https?:\/\//, 'dynamically imports a remote module'],
  [/\bfrom\s*["'`]https?:\/\//, 'imports a remote module'],
];

function checkScript(path: string, source: string): string[] {
  const problems: string[] = [];
  for (const [pattern, description] of FORBIDDEN_SCRIPT_PATTERNS) {
    if (pattern.test(source)) {
      problems.push(`${path}: ${description}`);
    }
  }
  return problems;
}

function iconPaths(icons: unknown): string[] {
  if (typeof icons === 'string') {
    return [icons];
  }
  return Object.values(asRecord(icons) ?? {}).filter(
    (item): item is string => typeof item === 'string',
  );
}

function matchTags(html: string, tagName: string): Array<[string, string]> {
  const tags: Array<[string, string]> = [];
  const pattern = new RegExp(`<${tagName}\\b([^>]*)>`, 'gi');
  for (const match of html.matchAll(pattern)) {
    tags.push([match[0], match[1] ?? '']);
  }
  return tags;
}

function attributeValue(attributes: string, name: string): string | null {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(attributes);
  if (!match) {
    return null;
  }
  return match[2] ?? match[3] ?? '';
}

/** `a`, `./a` and `/a` are local; `http(s)://…`, `//host/…` and other schemes are not. */
function isLocalPath(path: string): boolean {
  return !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path);
}

function normalizePath(path: string): string {
  const segments: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment === '..') {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return segments.join('/');
}

/** Resolves a reference as a browser would for a document at `base`. */
function joinPath(base: string, reference: string): string {
  if (reference.startsWith('/')) {
    return reference;
  }
  const baseDirectory = base.includes('/') ? base.slice(0, base.lastIndexOf('/')) : '';
  return baseDirectory ? `${baseDirectory}/${reference}` : reference;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
