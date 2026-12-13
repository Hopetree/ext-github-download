import { defineConfig } from 'vite';
import { resolve } from 'node:path';

/**
 * Vite outputs the two entry pages `popup.html` and `options.html` with hashed assets;
 * the static files in `public/` (manifest, icons) are copied as they are.
 */
export default defineConfig(({ mode }) => {
  const development = mode === 'development';

  return {
    base: './',
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: development ? 'inline' : false,
      minify: development ? false : 'oxc',
      rolldownOptions: {
        input: {
          popup: resolve(import.meta.dirname, 'popup.html'),
          options: resolve(import.meta.dirname, 'options.html'),
        },
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
  };
});
