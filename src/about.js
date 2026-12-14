'use strict';
// About screen data. Version comes from package.json; the release date is the build date written by
// scripts/write-build-info.js before packaging (falls back to the package.json modification date in dev).
const fs = require('fs');
const path = require('path');

const GITHUB_URL = 'https://github.com/razrman/PointAndClickBoard';

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; }
}

function aboutInfo(root) {
  root = root || path.join(__dirname, '..');
  const pkg = readJson(path.join(root, 'package.json')) || {};
  const build = readJson(path.join(root, 'src', 'buildInfo.json'));
  let releaseDate = build && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(build.releaseDate || '') ? build.releaseDate : null;
  if (!releaseDate) {
    try { releaseDate = fs.statSync(path.join(root, 'package.json')).mtime.toISOString().slice(0, 10); } catch (e) { releaseDate = ''; }
  }
  return {
    name: 'On-Screen Keyboard',
    version: String(pkg.version || ''),
    releaseDate: releaseDate,
    copyright: '\u00a9 2026 John Phelps',
    license: 'MIT License',
    author: 'John Phelps',
    github: GITHUB_URL,
    credits: [
      { name: 'Tux penguin (Linux Super key)', by: 'Larry Ewing, with GIMP' },
      { name: 'Electron', by: 'OpenJS Foundation and Electron contributors (MIT)' },
      { name: 'nut.js (@nut-tree-fork/nut-js)', by: 'nut-tree (MIT)' },
      { name: 'uiohook-napi', by: 'SnosMe and contributors (MIT)' },
      { name: 'SCOWL word lists (text editor dictionary)', by: 'Kevin Atkinson (permissive SCOWL license)' },
      { name: 'Word statistics', by: 'counted from public-domain Project Gutenberg books' },
      { name: 'compromise (part-of-speech tagging at build time)', by: 'Spencer Kelly (MIT)' },
    ],
  };
}

module.exports = { aboutInfo, GITHUB_URL };
