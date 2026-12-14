'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { aboutInfo, GITHUB_URL } = require('../src/about');
const root = path.join(__dirname, '..');

test('About data has the version from package.json and a release date', () => {
  const d = aboutInfo();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.strictEqual(d.version, pkg.version);
  assert.ok(d.version.length > 0);
  assert.match(d.releaseDate, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
  assert.strictEqual(d.copyright, '\u00a9 2026 John Phelps');
  assert.strictEqual(d.license, 'MIT License');
  assert.strictEqual(d.github, 'https://github.com/razrman/PointAndClickBoard');
  assert.strictEqual(GITHUB_URL, d.github);
  const names = d.credits.map((c) => c.name + ' ' + c.by).join(' | ');
  for (const n of ['Larry Ewing', 'Electron', 'nut-js', 'uiohook-napi']) assert.ok(names.includes(n), n);
});

test('package.json author is John Phelps, MIT license, LICENSE file present', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.strictEqual(pkg.author, 'John Phelps');
  assert.strictEqual(pkg.license, 'MIT');
  assert.match(fs.readFileSync(path.join(root, 'LICENSE'), 'utf8'), /Copyright \(c\) 2026 John Phelps/);
});

test('About page shows icon, version, date, copyright, license, GitHub and a Help button; help is bundled', () => {
  const html = fs.readFileSync(path.join(root, 'renderer', 'about.html'), 'utf8');
  for (const id of ['icon', 'version', 'date', 'copyright', 'license', 'github', 'credits', 'help']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.ok(fs.existsSync(path.join(root, 'renderer', 'help', 'index.html')));
  assert.ok(fs.existsSync(path.join(root, 'renderer', 'assets', 'icon.png')));
});

test('top bar has the gear menu, mode toggle and About buttons', () => {
  const html = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');
  for (const id of ['gear-btn', 'mode-btn', 'about-btn', 'pc-min', 'pc-max', 'pc-window-buttons']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.ok(html.includes('<svg'), 'gear uses an SVG glyph');
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert.match(main, /menu\.popup\(/);
  assert.match(main, /let activeMode = false;/);
  assert.match(main, /setFocusable\(on\)/);
});
