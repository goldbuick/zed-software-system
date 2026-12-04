const fs = require('fs')

const prefixes = ['zss', 'cafe']

const alias = { chevrotain: '.' }
prefixes.forEach((item) => {
  alias[`/${item}`] = `./${item}`
})

const srcFolders = prefixes
  .map((folder) =>
    fs
      .readdirSync(`./${folder}`, { withFileTypes: true })
      .filter((dirent) => dirent.isDirectory())
      .map((dirent) => `/${folder}/${dirent.name}`),
  )
  .concat(prefixes.map((folder) => `/${folder}`))
  .flat()

module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended-type-checked',
    'plugin:@typescript-eslint/stylistic-type-checked',
    'plugin:import/errors', // Import ordering
    'plugin:import/warnings', // Import ordering
    'plugin:import/typescript', // Import ordering
    'plugin:react/jsx-runtime',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
    'plugin:@react-three/recommended',
    'plugin:prettier/recommended',
    // Enables eslint-plugin-prettier and eslint-config-prettier.
    // This will display prettier errors as ESLint errors.
    // Make sure this is always the last configuration in the extends array.
    'prettier',
  ],
  parserOptions: {
    project: './tsconfig.lint.json',
  },
  settings: {
    react: {
      version: 'detect',
    },
    'import/parsers': {
      '@typescript-eslint/parser': ['.ts', '.tsx', '.js', '.jsx', '.json'],
    },
    'import/resolver': {
      'eslint-import-resolver-custom-alias': {
        alias,
        extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
      },
    },
  },
  ignorePatterns: ['dist', '.eslintrc.cjs', 'ops/tests/**', 'docs-site/**'],
  parser: '@typescript-eslint/parser',
  plugins: ['react-refresh'],
  rules: {
    'curly': ['error', 'all'],
    '@typescript-eslint/prefer-for-of': 'off',
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/no-empty-function': 'off',
    '@typescript-eslint/no-unsafe-call': 'off',
    '@typescript-eslint/no-unsafe-return': 'off',
    '@typescript-eslint/no-unsafe-argument': 'off',
    '@typescript-eslint/no-unsafe-assignment': 'off',
    '@typescript-eslint/no-unsafe-member-access': 'off',
    '@typescript-eslint/no-redundant-type-constituents': 'off',
    '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
    'no-console': [
      'error',
      {
        allow: ['warn', 'error', 'info'],
      },
    ],
    'react-refresh/only-export-components': [
      'warn',
      { allowConstantExport: true },
    ],
    'react/react-in-jsx-scope': 'off',
    'react/self-closing-comp': [
      'error',
      {
        component: true,
        html: true,
      },
    ],
    'react/prefer-stateless-function': [2],
    'react/function-component-definition': [
      2,
      { namedComponents: 'function-declaration' },
    ],
    'react/no-unknown-property': [
      'error',
      {
        ignore: [
          // Object3D / group, mesh, etc.
          'position',
          'rotation',
          'scale',
          'quaternion',
          'position-x',
          'position-y',
          'position-z',
          'rotation-x',
          'rotation-y',
          'rotation-z',
          'scale-x',
          'scale-y',
          'scale-z',
          'quaternion-x',
          'quaternion-y',
          'quaternion-z',
          'quaternion-w',
          // R3F / Three.js common
          'args',
          'attach',
          'dispose',
          'onUpdate',
          'object',
          'castShadow',
          'receiveShadow',
          'userData',
          'geometry',
          'material',
          'metalness',
          'roughness',
          'side',
          'flatShading',
          'shininess',
          'specular',
          // Camera
          'near',
          'far',
          'aspect',
          'left',
          'right',
          'top',
          'bottom',
          // Material / Object3D / texture
          'usage',
          'transparent',
          'visible',
          'map',
          'frustumCulled',
          'renderOrder',
          'depthWrite',
          'depthTest',
          'toneMapped',
          'polygonOffset',
          'polygonOffsetFactor',
          'polygonOffsetUnits',
          'wireframe',
          'raycast',
        ],
      },
    ],
    'import/no-unresolved': 'off',
    'sort-imports': [
      'error',
      {
        ignoreDeclarationSort: true,
      },
    ],
    'import/order': [
      'error',
      {
        'newlines-between': 'always',
        alphabetize: { order: 'asc', caseInsensitive: true },
        groups: [
          'builtin',
          'external',
          'internal',
          'parent',
          'sibling',
          'index',
        ],
        pathGroups: srcFolders.map((prefix) => ({
          group: 'internal',
          pattern: `${prefix}/**`,
          position: 'before',
        })),
      },
    ],
  },
  overrides: [
    {
      // Standalone Electron helpers: own tsconfig + node_modules (electron types
      // are not installed at the repo root), so lint style here and leave types
      // to `yarn typecheck` inside ops/media-queue / ops/media-stream.
      files: [
        'ops/media-queue/**/*.ts',
        'ops/media-queue/**/*.d.ts',
        'ops/media-stream/**/*.ts',
        'ops/media-stream/**/*.d.ts',
      ],
      extends: ['plugin:@typescript-eslint/disable-type-checked'],
      env: {
        browser: true,
        node: true,
        es2022: true,
      },
      rules: {
        'no-console': 'off',
        // Mechanical JS->TS conversion keeps intentional empty catch blocks.
        'no-empty': ['error', { allowEmptyCatch: true }],
        '@typescript-eslint/no-unused-vars': [
          'error',
          {
            argsIgnorePattern: '^_',
            varsIgnorePattern: '^_',
            caughtErrorsIgnorePattern: '^_',
          },
        ],
        // Window / ambient augmentation requires interface merging.
        '@typescript-eslint/consistent-type-definitions': 'off',
      },
    },
    {
      files: ['ops/infra/**/*.js', 'ops/infra/**/*.mjs'],
      env: {
        browser: false,
        node: true,
      },
      globals: {
        WebSocketPair: 'readonly',
        WebSocketRequestResponsePair: 'readonly',
      },
      rules: {
        '@typescript-eslint/require-await': 'off',
        '@typescript-eslint/no-unused-vars': 'off',
        '@typescript-eslint/prefer-optional-chain': 'off',
        '@typescript-eslint/prefer-nullish-coalescing': 'off',
        '@typescript-eslint/prefer-regexp-exec': 'off',
      },
    },
    {
      files: ['tasks/**/*.{ts,tsx}'],
      env: {
        browser: false,
        node: true,
      },
      rules: {
        'no-console': 'off',
        'no-inner-declarations': 'off',
        '@typescript-eslint/require-await': 'off',
        '@typescript-eslint/no-unused-vars': 'off',
        '@typescript-eslint/prefer-optional-chain': 'off',
        '@typescript-eslint/prefer-nullish-coalescing': 'off',
      },
    },
    {
      files: ['zss/feature/synth/backend/wasm/**/*.ts'],
      globals: {
        sampleRate: 'readonly',
      },
    },
    {
      files: [
        'zss/simspace.ts',
        'zss/sttspace.ts',
        'zss/ttsspace.ts',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'react',
                message:
                  'Do not import react in worker entry files; keep worker entrypoints worker-safe.',
              },
              {
                name: 'react-dom',
                message:
                  'Do not import react-dom in worker entry files; keep worker entrypoints worker-safe.',
              },
              {
                name: 'react-dom/client',
                message:
                  'Do not import react-dom/client in worker entry files; keep worker entrypoints worker-safe.',
              },
              {
                name: 'react/jsx-runtime',
                message:
                  'Do not import react/jsx-runtime in worker entry files; keep worker entrypoints worker-safe.',
              },
              {
                name: 'three',
                message:
                  'Do not import three in worker entry files; keep worker entrypoints worker-safe.',
              },
              {
                name: 'idb-keyval',
                message:
                  'Use zss/feature/durable.ts for IndexedDB KV access; do not import idb-keyval directly.',
              },
            ],
            patterns: [
              {
                group: ['@react-three/*'],
                message:
                  'Do not import @react-three/* in worker entry files; keep worker entrypoints worker-safe.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['zss/device/api.ts'],
      rules: {
        '@typescript-eslint/no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'zss/feature/jsonpipe/wire',
                message:
                  'Patch wire encoding belongs in zss/device/patchapi.ts, not device/api.',
              },
              {
                name: 'json-joy',
                message:
                  'device/api is POD emit helpers only; patch codecs belong in patchapi.',
              },
              {
                name: 'fast-json-patch',
                message:
                  'device/api is POD emit helpers only; patch codecs belong in patchapi.',
              },
            ],
            patterns: [
              {
                group: ['zss/feature/*', 'zss/feature/**'],
                allowTypeImports: true,
                message:
                  'device/api is POD emit helpers only; use import type or move logic to a feature module.',
              },
              {
                group: ['zss/memory/*', 'zss/memory/**'],
                allowTypeImports: true,
                message:
                  'device/api is POD emit helpers only; use import type for signatures.',
              },
              {
                group: ['zss/gadget/*', 'zss/gadget/**'],
                allowTypeImports: true,
                message:
                  'device/api is POD emit helpers only; use import type for signatures.',
              },
              {
                group: ['zss/firmware/*', 'zss/firmware/**'],
                allowTypeImports: true,
                message:
                  'device/api is POD emit helpers only; use import type for signatures.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['zss/**/*.{ts,tsx}', 'cafe/**/*.{ts,tsx}'],
      excludedFiles: [
        'zss/feature/durable.ts',
        'zss/simspace.ts',
        'zss/sttspace.ts',
        'zss/ttsspace.ts',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'idb-keyval',
                message:
                  'Use zss/feature/durable.ts for IndexedDB KV access; do not import idb-keyval directly.',
              },
            ],
          },
        ],
      },
    },
  ],
}
