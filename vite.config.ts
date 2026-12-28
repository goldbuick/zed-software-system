import { execSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'path'

import react from '@vitejs/plugin-react-swc'
import {
  type Plugin,
  defaultClientConditions,
  defineConfig,
  loadEnv,
} from 'vite'
import { analyzer } from 'vite-bundle-analyzer'
import fullreload from 'vite-plugin-full-reload'
import mkcert from 'vite-plugin-mkcert'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

import {
  PUBLIC_FIXTURES_DIR,
  RENDERS_FIXTURES_DIR,
} from './ops/lib/fixturepaths'
import pkg from './package.json'
import {
  fixtureprefixmiddleware,
  parityblankhostmiddleware,
} from './tasks/lib/parity/harness-middleware'

/** @bokuweb/zstd-wasm ships .map files referencing unpublished lib/*.ts sources. */
function stripzstdsourcemaprefs(): Plugin {
  return {
    name: 'strip-zstd-sourcemap-refs',
    apply: 'serve',
    enforce: 'pre',
    async load(id) {
      const filepath = id.split('?')[0]
      if (
        !filepath.includes('@bokuweb/zstd-wasm') ||
        !filepath.endsWith('.js') ||
        !path.isAbsolute(filepath)
      ) {
        return
      }
      const code = await readFile(filepath, 'utf-8')
      if (!code.includes('sourceMappingURL')) {
        return { code, map: { mappings: '' } }
      }
      return {
        code: code.replace(/\n?\/\/# sourceMappingURL=.*$/gm, ''),
        map: { mappings: '' },
      }
    },
  }
}

function servefixturesdev(): Plugin {
  const root = process.cwd()
  return {
    name: 'serve-fixtures-dev',
    apply: 'serve',
    configureServer(server) {
      // Register during setup (not in the post hook) so these run before Vite's SPA fallback.
      server.middlewares.use(parityblankhostmiddleware())
      server.middlewares.use(
        fixtureprefixmiddleware('/fixtures', PUBLIC_FIXTURES_DIR),
      )
      server.middlewares.use(
        fixtureprefixmiddleware('/renders', RENDERS_FIXTURES_DIR),
      )
      server.middlewares.use(
        fixtureprefixmiddleware('/ops/lib', path.join(root, 'ops/lib')),
      )
      server.middlewares.use(
        fixtureprefixmiddleware(
          '/ops/fixtures',
          path.join(root, 'ops/fixtures'),
        ),
      )
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const envprefix = 'ZSS_'
  const root = path.join('cafe')
  const apppath = path.join(process.cwd(), root)

  // Load app-level env vars to node-level env vars.
  const loadedenv = loadEnv(mode, apppath, envprefix)
  process.env = {
    ...loadedenv,
    ...process.env,
    ZSS_BRANCH_NAME: execSync('git rev-parse --abbrev-ref HEAD')
      .toString()
      .trimEnd(),
    ZSS_BRANCH_VERSION: pkg.version,
    ZSS_COMMIT_HASH: execSync('git rev-parse HEAD').toString().trimEnd(),
    ZSS_COMMIT_MESSAGE: execSync('git show -s --format=%s')
      .toString()
      .trimEnd(),
  }

  const nohttps = !!JSON.parse(process.env.ZSS_NO_HTTPS ?? 'false')
  const hmronly = !!JSON.parse(process.env.ZSS_HMR_ONLY ?? 'false')
  const useanalyzer = !!JSON.parse(process.env.ZSS_ANALYZER ?? 'false')
  const usewasmheaders = true
  // COEP require-corp needs CORP on every response or Safari blocks Vite
  // module workers (`@fs/...`) with "Worker load was blocked by COEP".
  // Apply via middleware (not only server.headers): Safari 304 cache hits
  // often omit CORP from server.headers, then refuse the worker module graph.
  const wasmheaders: Record<string, string> | undefined = usewasmheaders
    ? {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      }
    : undefined

  function wasmcoepheadersplugin(): Plugin {
    const apply = (
      req: { url?: string },
      res: { setHeader: (k: string, v: string) => void },
    ) => {
      if (!wasmheaders) {
        return
      }
      for (const [key, value] of Object.entries(wasmheaders)) {
        res.setHeader(key, value)
      }
      // Stop Safari serving @fs worker modules from 304s without CORP.
      if (req.url?.includes('/@fs/')) {
        res.setHeader('Cache-Control', 'no-store')
      }
    }
    return {
      name: 'wasm-coep-headers',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          apply(req, res)
          next()
        })
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          apply(req, res)
          next()
        })
      },
    }
  }

  const devHost = process.env.ZSS_DEV_HOST?.trim()
  const mkcertHosts = ['localhost', ...(devHost ? [devHost] : [])]

  const zssprocessenvkeys = [
    'ZSS_DEBUG_LANG_DEV',
    'ZSS_DEBUG_LANG_TYPES',
    'ZSS_DEBUG_SHOW_CODE',
    'ZSS_DEBUG_TRACE_CODE',
    'ZSS_DEBUG_LOG',
    'ZSS_DEBUG_RAYCAST_DOT',
    'ZSS_DEBUG_RAYCAST_PICKSHEET',
    'ZSS_DEBUG_FLAT_CAMERA_ORTHO',
    'ZSS_DEBUG_FRAMING_AABB',
    'ZSS_PERF_SPATIAL_INDEX',
    'ZSS_PERF_INCREMENTAL_LAYERS',
    'ZSS_PERF_TILE_SUBIMAGE',
    'ZSS_BRANCH_NAME',
    'ZSS_BRANCH_VERSION',
    'ZSS_COMMIT_HASH',
    'ZSS_COMMIT_MESSAGE',
  ] as const

  const zssdefine = Object.fromEntries(
    zssprocessenvkeys.map((key) => {
      return [
        `process.env.${key}`,
        JSON.stringify(process.env[key] ?? 'false'),
      ] as const
    }),
  )

  return {
    root,
    envPrefix: envprefix,
    worker: {
      format: 'es',
    },
    build: {
      rollupOptions: {
        input: {
          index: path.join(apppath, 'index.html'),
        },
      },
    },
    plugins: [
      stripzstdsourcemaprefs(),
      ...(wasmheaders ? [wasmcoepheadersplugin()] : []),
      servefixturesdev(),
      react(),
      nodePolyfills({
        include: ['buffer'],
        globals: {
          Buffer: false,
          global: true,
        },
      }),
      ...(nohttps ? [] : [mkcert({ hosts: mkcertHosts })]),
      ...(hmronly ? [] : [fullreload(['**/*.ts', '**/*.tsx'])]),
      ...(useanalyzer ? [analyzer()] : []),
    ],
    define: {
      ...zssdefine,
      'import.meta.env.ZSS_DAISY_PERF': JSON.stringify(
        process.env.ZSS_DAISY_PERF ?? '',
      ),
      'import.meta.env.ZSS_DAISY_PARITY': JSON.stringify(
        process.env.ZSS_DAISY_PARITY ?? '',
      ),
      'import.meta.env.ZSS_DAISY_NO_SIDECHAIN': JSON.stringify(
        process.env.ZSS_DAISY_NO_SIDECHAIN ?? '',
      ),
      'import.meta.env.ZSS_DAISY_NO_SC_KEY': JSON.stringify(
        process.env.ZSS_DAISY_NO_SC_KEY ?? '',
      ),
      'import.meta.env.ZSS_DAISY_NO_MAIN_COMP': JSON.stringify(
        process.env.ZSS_DAISY_NO_MAIN_COMP ?? '',
      ),
      'import.meta.env.ZSS_COMMIT_HASH': JSON.stringify(
        process.env.ZSS_COMMIT_HASH ?? '',
      ),
    },
    resolve: {
      // ONNX Runtime loads its WASM from the CDN set in env.wasm.wasmPaths.
      conditions: [
        'onnxruntime-web-use-extern-wasm',
        ...defaultClientConditions,
      ],
      alias: {
        zss: path.resolve(__dirname, './zss'),
        cafe: path.resolve(__dirname, './cafe'),
        'ops/fixtures': path.resolve(__dirname, './ops/fixtures'),
        'ops/lib': path.resolve(__dirname, './ops/lib'),
        'ops/lib/test': path.resolve(__dirname, './ops/lib/test'),
      },
    },
    optimizeDeps: {
      exclude: ['@bokuweb/zstd-wasm'],
      esbuildOptions: {
        target: 'es2022',
      },
    },
    server: {
      headers: wasmheaders,
    },
    preview: {
      headers: wasmheaders,
    },
  }
})
