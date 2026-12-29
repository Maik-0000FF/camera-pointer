// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import { includeIgnoreFile } from 'eslint/config';
import globals from 'globals';

const PRIVACY = 'The library stores nothing and sends nothing, see README.md',
  // Ways to store or send data. import() and new Worker() remain, both take only files of the library
  FORBIDDEN_GLOBALS = [
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'WebTransport',
    'EventSource',
    'RTCPeerConnection',
    'BroadcastChannel',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'caches',
    'cookieStore',
    'MediaRecorder',
    'showSaveFilePicker',
  ],
  FORBIDDEN_MEMBERS = ['sendBeacon', 'toBlob', 'toDataURL', 'convertToBlob', 'cookie', 'captureStream', 'clipboard', ...FORBIDDEN_GLOBALS];

// Their names are common words, so they are only forbidden together with their object
const FORBIDDEN_CALLS = [['navigator', 'share'], ...['window', 'globalThis', 'self', 'top', 'parent'].map(object => [object, 'open'])];

// Also searched for in the pages of the examples, see tests/browser.test.js
export const FORBIDDEN = [...FORBIDDEN_MEMBERS, ...FORBIDDEN_CALLS.map(call => call.join('\\.'))];

export default [
  // Built files and local notes are listed only there
  includeIgnoreFile(fileURLToPath(new URL('.gitignore', import.meta.url))),
  { ignores: ['**/*.ts'] },
  js.configs.recommended,
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    rules: {
      'eqeqeq': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-var': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      'no-throw-literal': 'error',
    },
  },
  {
    files: ['src/**/*.js', 'examples/**/*.js'],
    languageOptions: { globals: { ...globals.browser, __VERSION__: 'readonly' } },
    rules: {
      'no-console': 'error',
      'no-restricted-globals': ['error', ...[...FORBIDDEN_GLOBALS, 'open'].map(name => ({ name, message: PRIVACY }))],
      'no-restricted-properties': [
        'error',
        ...FORBIDDEN_MEMBERS.map(property => ({ property, message: PRIVACY })),
        ...FORBIDDEN_CALLS.map(([object, property]) => ({ object, property, message: PRIVACY })),
      ],
    },
  },
  { files: ['build.js', 'eslint.config.js', 'tests/**/*.js'], languageOptions: { globals: { ...globals.node } } },
];
