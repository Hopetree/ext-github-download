import { describe, expect, it } from 'vitest';
import { findDistProblems, manifestLocalPaths } from './dist-rules.ts';

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text);

function manifestOf(files: Map<string, Uint8Array>): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(files.get('manifest.json'))) as Record<
    string,
    unknown
  >;
}

function build(overrides: Record<string, Uint8Array> = {}): Map<string, Uint8Array> {
  return new Map([
    [
      'manifest.json',
      bytes(
        JSON.stringify({
          manifest_version: 3,
          name: 'ext-github-download',
          version: '1.0.0',
          action: { default_popup: 'popup.html', default_icon: { 16: 'icons/16.png' } },
          options_ui: { page: 'options.html', open_in_tab: true },
          icons: { 128: 'icons/128.png' },
        }),
      ),
    ],
    ['popup.html', bytes('<script type="module" src="./assets/popup.js"></script>')],
    ['options.html', bytes('<link rel="stylesheet" href="./assets/options.css" />')],
    ['assets/popup.js', bytes('import "./chunk.js";')],
    ['assets/chunk.js', bytes('const s = "https://github.com/x/releases";')],
    ['assets/options.css', bytes('body { margin: 0 }')],
    ['icons/16.png', new Uint8Array([137, 80, 78, 71])],
    ['icons/128.png', new Uint8Array([137, 80, 78, 71])],
    ...Object.entries(overrides),
  ]);
}

describe('findDistProblems', () => {
  it('accepts a complete build output', () => {
    expect(findDistProblems(build())).toEqual([]);
  });

  it('rejects an output without a manifest', () => {
    const files = build();
    files.delete('manifest.json');

    expect(findDistProblems(files)).toEqual(['manifest.json is missing from the build output']);
  });

  it('rejects a manifest that is not valid JSON or not Manifest V3', () => {
    expect(findDistProblems(build({ 'manifest.json': bytes('{') }))[0]).toMatch(/not valid JSON/);

    const manifest = manifestOf(build());
    expect(
      findDistProblems(
        build({ 'manifest.json': bytes(JSON.stringify({ ...manifest, manifest_version: 2 })) }),
      ).some((problem) => problem.includes('manifest_version must be 3')),
    ).toBe(true);
  });

  it('rejects files referenced by the manifest that are missing', () => {
    const files = build();
    files.delete('assets/popup.js');
    files.delete('icons/128.png');
    const manifest = manifestOf(files);
    files.set(
      'manifest.json',
      bytes(JSON.stringify({ ...manifest, devtools_page: 'devtools.html' })),
    );

    const problems = findDistProblems(files);

    expect(problems).toEqual(
      expect.arrayContaining([
        'manifest.json references a file that is not in the build output: icons/128.png',
        'manifest.json references a file that is not in the build output: devtools.html',
        'popup.html: <script> references a file that is not in the build output: ./assets/popup.js',
      ]),
    );
  });

  it('rejects remote files referenced by the manifest', () => {
    const manifest = manifestOf(build());

    const problems = findDistProblems(
      build({
        'manifest.json': bytes(
          JSON.stringify({
            ...manifest,
            web_accessible_resources: [{ resources: ['https://cdn.example/app.js'] }],
          }),
        ),
      }),
    );

    expect(problems).toEqual([
      'manifest.json references a remote file: https://cdn.example/app.js',
    ]);
  });

  it('rejects catch-all permissions in every permission list', () => {
    const manifest = manifestOf(build());

    const problems = findDistProblems(
      build({
        'manifest.json': bytes(
          JSON.stringify({
            ...manifest,
            permissions: ['<all_urls>'],
            optional_permissions: ['*://*/*'],
            host_permissions: ['https://*/*'],
            optional_host_permissions: ['https://api.github.com/*'],
          }),
        ),
      }),
    );

    expect(problems).toHaveLength(3);
    expect(problems.join('\n')).not.toContain('api.github.com');
  });

  it('allows http/https wildcard ranges only in optional_host_permissions', () => {
    const manifest = manifestOf(build());
    const withManifest = (patch: Record<string, unknown>) =>
      build({ 'manifest.json': bytes(JSON.stringify({ ...manifest, ...patch })) });

    expect(
      findDistProblems(withManifest({ optional_host_permissions: ['http://*/*', 'https://*/*'] })),
    ).toEqual([]);
    expect(findDistProblems(withManifest({ host_permissions: ['http://*/*'] }))).toEqual([
      expect.stringContaining('catch-all pattern "http://*/*" (host_permissions)'),
    ]);
    expect(findDistProblems(withManifest({ optional_host_permissions: ['<all_urls>'] }))).toEqual([
      expect.stringContaining('catch-all pattern "<all_urls>" (optional_host_permissions)'),
    ]);
  });

  it('rejects code that calls chrome.storage unless "storage" is a required permission', () => {
    const withStorage = { 'assets/chunk.js': bytes('chrome.storage.local.get("k")') };
    const base = manifestOf(build());
    const withManifest = (patch: Record<string, unknown>) => ({
      ...withStorage,
      'manifest.json': bytes(JSON.stringify({ ...base, ...patch })),
    });

    expect(findDistProblems(build(withStorage))).toEqual([
      expect.stringContaining(
        'scripts call chrome.storage (assets/chunk.js) but manifest.json does not declare the "storage" permission as a required permission',
      ),
    ]);
    expect(findDistProblems(build(withManifest({ permissions: ['storage'] })))).toEqual([]);
    // An optional permission that was not granted does not expose the API either.
    expect(
      findDistProblems(build(withManifest({ permissions: [], optional_permissions: ['storage'] }))),
    ).toEqual([
      expect.stringContaining('does not declare the "storage" permission as a required permission'),
    ]);
  });

  it('rejects inline scripts and remote code in pages', () => {
    const problems = findDistProblems(
      build({
        'popup.html': bytes(
          '<script>console.log(1)</script><script src="https://cdn.example/app.js"></script>' +
            '<script type="module" src="./assets/popup.js"></script>',
        ),
        'options.html': bytes('<link rel="stylesheet" href="https://cdn.example/app.css" />'),
      }),
    );

    expect(problems).toEqual(
      expect.arrayContaining([
        'popup.html: <script> has no src attribute; inline scripts violate the extension CSP',
        'popup.html: <script> loads remote code from https://cdn.example/app.js',
        'options.html: <link> loads a remote resource from https://cdn.example/app.css',
      ]),
    );
  });

  it.each([
    ['eval', 'const x = eval(code);'],
    ['new Function', 'const f = new Function("return 1");'],
    ['Function with a string literal', 'const f = Function("return 1");'],
    ['a dynamic remote import', 'import("https://cdn.example/m.js");'],
    ['a static remote import', 'import x from "https://cdn.example/m.js";'],
  ])('rejects script code that uses %s', (_label, source) => {
    const problems = findDistProblems(build({ 'assets/chunk.js': bytes(source) }));

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^assets\/chunk\.js: /);
  });

  it('does not mistake ordinary strings for forbidden code', () => {
    const source = [
      'const url = "https://github.com/a/b/releases/download/v1/a.zip";',
      'const name = "evaluate(";',
      'const fn = Function; // reference without calling it',
      'const text = "import (something) from a string";',
    ].join('\n');

    expect(findDistProblems(build({ 'assets/chunk.js': bytes(source) }))).toEqual([]);
  });

  it('resolves page references relative to the page location', () => {
    const files = build();
    files.set('nested/page.html', bytes('<script src="../assets/popup.js"></script>'));
    files.set('broken/page.html', bytes('<script src="assets/popup.js"></script>'));

    expect(findDistProblems(files)).toEqual([
      'broken/page.html: <script> references a file that is not in the build output: assets/popup.js',
    ]);
  });
});

describe('manifestLocalPaths', () => {
  it('collects every kind of referenced file', () => {
    const paths = manifestLocalPaths({
      background: { service_worker: 'sw.js' },
      action: { default_popup: 'popup.html', default_icon: 'icon.png' },
      browser_action: { default_popup: 'legacy.html' },
      options_ui: { page: 'options.html' },
      options_page: 'legacy-options.html',
      devtools_page: 'devtools.html',
      icons: { 16: 'icons/16.png', 32: 'icons/32.png' },
      content_scripts: [{ js: ['a.js', 'b.js'], css: ['a.css'] }, { js: [] }],
      web_accessible_resources: ['legacy.png', { resources: ['modern.png'] }],
      chrome_url_overrides: { newtab: 'newtab.html' },
      sandbox: { pages: ['sandbox.html'] },
      name: 'not-a-path',
      version: '1.0.0',
    });

    expect(paths).toHaveLength(16);
    expect([...paths].sort()).toEqual(
      [
        'sw.js',
        'popup.html',
        'icon.png',
        'legacy.html',
        'options.html',
        'legacy-options.html',
        'devtools.html',
        'icons/16.png',
        'icons/32.png',
        'a.js',
        'b.js',
        'a.css',
        'legacy.png',
        'modern.png',
        'newtab.html',
        'sandbox.html',
      ].sort(),
    );
  });

  it('ignores fields that are not file paths', () => {
    expect(manifestLocalPaths({ name: 'x', version: '1.0.0', permissions: ['storage'] })).toEqual(
      [],
    );
  });
});
