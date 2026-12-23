import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const isElectron = mode === 'electron' || process.env.VITE_NATIVE_EXE === 'true';

  return {
    // Use relative paths when building for the Windows 11 Electron EXE (file:// protocol)
    base: isElectron ? './' : '/',
    define: {
      __IS_NATIVE_EXE__: JSON.stringify(isElectron),
    },
    plugins: [
      react(),
      tailwindcss(),
      ...(!isElectron
        ? [
            VitePWA({
              registerType: 'autoUpdate',
              includeAssets: [
                'icon.svg',
                'apple-touch-icon.png',
                'pwa-192x192.png',
                'pwa-512x512.png',
                'pwa-maskable-512x512.png',
              ],
              manifest: {
                id: '/',
                name: 'PDF VIEWER',
                short_name: 'PDF VIEWER',
                description:
                  'Fast, low-RAM PDF VIEWER for Windows 11 with text selection, search, thumbnails, and default PDF association.',
                theme_color: '#FF2B00',
                background_color: '#f6f6f7',
                display: 'standalone',
                start_url: '/',
                scope: '/',
                categories: ['productivity', 'utilities'],
                file_handlers: [
                  {
                    action: '/',
                    accept: {
                      'application/pdf': ['.pdf'],
                    },
                  },
                ],
                icons: [
                  {
                    src: '/pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-maskable-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,mjs}'],
                maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
              },
              devOptions: {
                enabled: true,
                type: 'module',
              },
            }),
          ]
        : []),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      // Bundles & serves pdf.js decoder assets (JBIG2/JPX WASM, CMaps, standard fonts, ICC profiles)
      // required to render scanned textbooks and non-standard PDF encodings offline in WebView2.
      {
        name: 'bundle-pdfjs-decoders',
        configureServer(server) {
          const pdfjsRoot = path.resolve(__dirname, 'node_modules/pdfjs-dist');
          const allowedDirs = new Set(['wasm', 'cmaps', 'standard_fonts', 'iccs']);
          const mimeMap: Record<string, string> = {
            '.wasm': 'application/wasm',
            '.js': 'text/javascript',
            '.mjs': 'text/javascript',
            '.bcmap': 'application/octet-stream',
            '.icc': 'application/octet-stream',
            '.pfb': 'application/octet-stream',
            '.ttf': 'font/ttf',
            '.otf': 'font/otf',
          };
          server.middlewares.use('/pdfjs', (req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            const rel = decodeURIComponent(urlPath).replace(/^\/+/, '');
            const topDir = rel.split('/')[0];
            if (!allowedDirs.has(topDir)) {
              return next();
            }
            const filePath = path.resolve(pdfjsRoot, rel);
            if (!filePath.startsWith(pdfjsRoot + path.sep) || !fs.existsSync(filePath)) {
              return next();
            }
            const stat = fs.statSync(filePath);
            if (!stat.isFile()) return next();
            const ext = path.extname(filePath).toLowerCase();
            res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
            fs.createReadStream(filePath).pipe(res);
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const pdfjsRoot = path.resolve(__dirname, 'node_modules/pdfjs-dist');
          const distPdfjs = path.resolve(__dirname, 'dist/pdfjs');
          for (const dir of ['wasm', 'cmaps', 'standard_fonts', 'iccs']) {
            const src = path.join(pdfjsRoot, dir);
            const dst = path.join(distPdfjs, dir);
            if (fs.existsSync(src)) {
              fs.cpSync(src, dst, { recursive: true, force: true });
            }
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
