/// <reference types="vitest/config" />
import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { minimal2023Preset } from '@vite-pwa/assets-generator/config';
import { VitePWA } from 'vite-plugin-pwa';
import { lanQrCode } from './build/lan-qr.ts';
import { ortRuntime, ortRuntimeUrls } from './build/ort-runtime.ts';
import { staticPages } from './build/static-pages.ts';
import { currentCommit, versionFile } from './build/version.ts';

export default defineConfig(({ mode }) => {
  const lan = mode === 'lan';
  const commit = currentCommit();
  const version = process.env.npm_package_version ?? '0.0.0';
  const ort = ortRuntimeUrls();

  return {
    plugins: [
      react(),
      ortRuntime(),
      staticPages(),
      lan && basicSsl({ name: 'nuagerie-dev' }),
      lan && lanQrCode(),
      versionFile({ version, commit }),
      VitePWA({
        // Custom service worker: the thumbnail cache needs our own logic.
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        // A new version waits until the user chooses to load it (banner, settings).
        registerType: 'prompt',
        injectRegister: false,
        manifest: {
          id: '/',
          name: 'Nuagerie',
          short_name: 'Nuagerie',
          // One manifest for both languages: the description says it in both.
          description:
            'Les photos OneDrive, par albums, date et lieu. OneDrive photos, by album, date and place.',
          dir: 'ltr',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#f5f9ff',
          theme_color: '#f5f9ff',
          categories: ['photo'],
        },
        // Icons (PNG, maskable, apple-touch) are generated at build time from the SVG logo.
        pwaAssets: {
          image: 'public/logo.svg',
          // Full-bleed sky background behind the padded icons (Android masks, iOS),
          // instead of the default white. On Android the cloud gets less margin
          // than the default 30 %, still inside the masks' safe zone.
          preset: {
            ...minimal2023Preset,
            maskable: {
              ...minimal2023Preset.maskable,
              padding: 0.15,
              resizeOptions: { background: '#5aa7ee' },
            },
            apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#5aa7ee' } },
          },
          overrideManifestIcons: true,
          includeHtmlHeadLinks: true,
          injectThemeColor: false,
        },
        injectManifest: {
          // Latin subset of the font only; other subsets load on demand if ever needed. The map's
          // worker is an .mjs file: precached too, so the map opens offline.
          globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico}', '**/*latin-wght-normal*.woff2'],
          // og.png is for link previews only: not worth a place in every installed copy.
          globIgnores: ['**/*-ext-*.woff2', 'og.png'],
        },
        devOptions: { enabled: false },
      }),
    ],
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __APP_COMMIT__: JSON.stringify(commit),
      __ORT_GLUE_URL__: JSON.stringify(ort.glue),
      __ORT_WASM_URL__: JSON.stringify(ort.wasm),
    },
    resolve: { alias: { 'onnxruntime-web/webgpu': ort.entry } },
    worker: { format: 'es' },
    server: {
      host: lan ? true : 'localhost',
      port: 5173,
      strictPort: true,
    },
    preview: {
      port: 4173,
      strictPort: true,
    },
    test: {
      include: ['src/**/*.test.ts'],
      environment: 'node',
      setupFiles: ['src/test/setup.ts'],
    },
  };
});
