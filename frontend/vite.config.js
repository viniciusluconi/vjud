import { fileURLToPath } from 'url'
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import autoprefixer from 'autoprefixer'
import tailwind from 'tailwindcss'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import Icons from 'unplugin-icons/vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

// PDF.js fetches these by name, from one folder, when a PDF needs them: the fonts PDFs leave out,
// the decoders for JPEG 2000 and JBIG2 scans, colour profiles and the CJK character maps.
// They are copied next to the build's assets, and served from the package while developing.
// The QuickJS engine only runs scripts in PDF forms, which the app never does.
const PDFJS_ASSETS_URL = '/assets/pdfjs/'
const PDFJS_ASSET_DIRS = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
const PDFJS_TYPES = { '.wasm': 'application/wasm', '.js': 'text/javascript', '.ttf': 'font/ttf' }

function pdfjsAssets() {
  const source = path.dirname(require.resolve('pdfjs-dist/package.json'))
  const wanted = (file) => !path.basename(file).startsWith('quickjs')
  return {
    name: 'libredesk-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use(PDFJS_ASSETS_URL, (req, res, next) => {
        const name = decodeURIComponent((req.url || '').split('?')[0]).replace(/^\/+/, '')
        const file = path.join(source, name)
        const inside = PDFJS_ASSET_DIRS.some((dir) => file.startsWith(path.join(source, dir) + path.sep))
        if (!inside || !wanted(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next()
        res.setHeader('Content-Type', PDFJS_TYPES[path.extname(file)] || 'application/octet-stream')
        fs.createReadStream(file).pipe(res)
      })
    },
    writeBundle(options) {
      for (const dir of PDFJS_ASSET_DIRS) {
        fs.cpSync(path.join(source, dir), path.join(options.dir, PDFJS_ASSETS_URL, dir), {
          recursive: true,
          filter: wanted
        })
      }
    }
  }
}

// WhatsApp Business Web's own drawing of an icon, by the name it has in Material Symbols. What WhatsApp has none of, such as a
// gavel, comes from the package. The phone app draws them from the same two files.
const WHATSAPP_ICONS = require('./shared-ui/assets/icons/whatsapp.json')
const WHATSAPP_NAMES = require('./shared-ui/assets/icons/whatsapp-names.json')

function whatsappIcon(name) {
  const icon = WHATSAPP_ICONS[WHATSAPP_NAMES[name]]
  if (!icon) return undefined
  const paths = icon.paths.map(
    ([shape, rule]) => `<path fill="currentColor"${rule ? ` fill-rule="${rule}"` : ''} d="${shape}"/>`
  )
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${icon.box || '0 0 24 24'}">${paths.join('')}</svg>`
}

export default defineConfig(({ mode, command }) => {
  const isWidget = mode === 'widget'
  const appPath = isWidget ? 'apps/widget' : 'apps/main'

  const apiTarget = process.env.LD_API_TARGET || 'http://127.0.0.1:9000'
  const wsTarget = process.env.LD_WS_TARGET || 'ws://127.0.0.1:9000'
  const mainPort = process.env.LD_DEV_PORT ? Number(process.env.LD_DEV_PORT) : 8000
  const widgetPort = process.env.LD_WIDGET_DEV_PORT ? Number(process.env.LD_WIDGET_DEV_PORT) : 8001

  // Load shared tailwind config but scope content to current app only,
  // so each app's CSS bundle doesn't include unused classes from the other.
  const tailwindConfig = require('./tailwind.config.cjs')
  const scopedContent = [
    `./apps/${isWidget ? 'widget' : 'main'}/src/**/*.{js,ts,vue}`,
    './shared-ui/**/*.{js,ts,vue}',
  ]

  return {
    base: isWidget && command === 'build' ? '/widget/' : '/',
    css: {
      preprocessorOptions: {
        scss: {
          api: 'modern',
        },
      },
      postcss: {
        plugins: [tailwind({ ...tailwindConfig, content: scopedContent }), autoprefixer()],
      },
    },
    root: path.resolve(__dirname, appPath),
    publicDir: path.resolve(__dirname, 'public'),
    // Separate cache per app to avoid stale/conflicting caches.
    cacheDir: path.resolve(__dirname, `node_modules/.vite-${isWidget ? 'widget' : 'main'}`),
    server: {
      cors: { origin: "*" },
      // Allow access to parent dir so shared-ui imports work in dev, plus the
      // public stylesheet the article editor shares with the rendered page.
      fs: {
        allow: [path.resolve(__dirname), path.resolve(__dirname, '../static/public/static')],
      },
      port: isWidget ? widgetPort : mainPort,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/widget.js': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/static': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/uploads': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/webhooks': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/ws': {
          target: wsTarget,
          ws: true,
          changeOrigin: true,
        },
        '/widget/ws': {
          target: wsTarget,
          ws: true,
          changeOrigin: true,
        }
      },
    },
    build: {
      outDir: isWidget
        ? path.resolve(__dirname, 'dist/widget')
        : path.resolve(__dirname, 'dist/main'),
      emptyOutDir: true,
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks: {
            'vue-vendor': ['vue', 'vue-router', 'pinia'],
            'radix': ['radix-vue', 'reka-ui'],
            'utils': ['@vueuse/core', 'clsx', 'tailwind-merge', 'class-variance-authority'],
            'forms': ['vee-validate', '@vee-validate/zod', 'zod'],
            'misc': ['axios', 'date-fns', 'mitt', 'qs', 'vue-i18n'],
            // Main-app-only chunks - widget doesn't use these libraries.
            ...(!isWidget && {
              'charts': ['@unovis/ts', '@unovis/vue'],
              'editor': [
                '@tiptap/vue-3',
                '@tiptap/starter-kit',
                '@tiptap/extension-image',
                '@tiptap/extension-link',
                '@tiptap/extension-placeholder',
                '@tiptap/extension-table',
                '@tiptap/extension-table-cell',
                '@tiptap/extension-table-header',
                '@tiptap/extension-table-row',
              ],
              'codemirror': ['codemirror', '@codemirror/lang-html', '@codemirror/lang-javascript', '@codemirror/theme-one-dark'],
              'table': ['@tanstack/vue-table'],
            }),
          },
        },
      },
    },
    plugins: [
      vue(),
      // Material Symbols, compiled into a Vue component per icon imported as
      // `~icons/material-symbols/<name>`. 24px by default, like the font's icons; classes size them.
      // The messenger on the customer's site keeps the package's.
      Icons({
        compiler: 'vue3',
        ...(!isWidget && { customCollections: { 'material-symbols': whatsappIcon } }),
        iconCustomizer(collection, icon, props) {
          props.width = '24'
          props.height = '24'
        }
      }),
      ...(isWidget ? [] : [pdfjsAssets()])
    ],
    // `root` is the app dir, which would hide the tests living in the other app and in shared-ui.
    test: {
      dir: path.resolve(__dirname),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, `${appPath}/src`),
        '@main': path.resolve(__dirname, 'apps/main/src'),
        '@widget': path.resolve(__dirname, 'apps/widget/src'),
        '@shared-ui': path.resolve(__dirname, 'shared-ui'),
        '@countries': path.resolve(__dirname, '../internal/countries/countries.json'),
        '@public-static': path.resolve(__dirname, '../static/public/static'),
      },
    },
  }
})
