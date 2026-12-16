'use strict';
// Builds the Windows x64 NSIS installer (works on macOS/Linux; electron-builder bundles makensis and Wine for rcedit).
// Usage: node scripts/build-win.js
// The Windows package must not contain the macOS/Linux native binaries, so the file list gets extra exclusions here
// (the macOS build config in package.json is left as is).
const path = require('path');
const { build, Platform, Arch } = require('electron-builder');
const pkg = require('../package.json');

const config = Object.assign({}, pkg.build);
config.npmRebuild = false; // uiohook-napi and libnut ship N-API prebuilds; node-gyp cannot cross-compile
config.files = (pkg.build.files || []).concat([
  '!native/**',
  '!**/node_modules/@nut-tree-fork/libnut-darwin/**',
  '!**/node_modules/@nut-tree-fork/libnut-linux/**',
  '!**/node_modules/@nut-tree-fork/node-mac-permissions/**',
  '!**/node_modules/uiohook-napi/build/**',
  '!**/node_modules/uiohook-napi/prebuilds/darwin-*/**',
  '!**/node_modules/uiohook-napi/prebuilds/linux-*/**',
  '!**/node_modules/uiohook-napi/prebuilds/win32-arm64/**',
]);
config.asarUnpack = (pkg.build.asarUnpack || []).filter((p) => !/capshelper/.test(p));
if (config.win) { config.win = Object.assign({}, config.win); delete config.win.files; delete config.win.publisherName; }

// publish: 'never' so a CI build on a tag (GitHub Actions sets CI) never uploads to a release by itself;
// the release workflow attaches the exe explicitly.
build({ targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64), config: config, projectDir: path.join(__dirname, '..'), publish: 'never' })
  .then((out) => { console.log(out.join('\n')); })
  .catch((e) => { console.error(e); process.exit(1); });
