'use strict';
// Window scale / size / position logic and persistence. Pure functions + small file helpers (unit-tested).
const fs = require('fs');
const path = require('path');

const MIN_SCALE = 0.8;
const MAX_SCALE = 2.5;
const STEP = 0.1;
const DEFAULT_SCALE = 1.25; // default key labels are larger than the original 100% design

// Base (scale = 1) sizes of the window content, matching the CSS layout.
const BASE = {
  WIN_W: 922, // 860 keyboard + 2 border + 30 right toggle + 30 left toggle
  SIDEBAR_W: 222,
  TAPE_W: 250, // calculator paper tape panel
  PW_H: 236, // password generator (keys hidden), avoids empty space below it // window switcher sidebar (incl. its right border)
  CURSOR_W: 436,
  BASE_H: 463, // + 34 for the suggestion strip above the keys (1.2.4) // includes the Esc + F1-F12 row (5 key rows + function row)
  HIST_H: 250,
  CALC_H: 440,
  CALC_PROG_H: 600,
  EDITOR_BAR_H: 18, // bottom "Text editor" expansion bar (keyboard mode only)
  EDITOR_H: 132, // the suggestion row moved above the keys (1.2.4) // built-in text editor panel
};

function clampScale(s) {
  s = Number(s);
  if (!Number.isFinite(s)) return DEFAULT_SCALE;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(s * 100) / 100));
}

function stepScale(s, dir) {
  // Snap to the 10% grid in the chosen direction.
  const cur = clampScale(s);
  const n = dir > 0 ? Math.floor(cur / STEP + 1e-6) + 1 : Math.ceil(cur / STEP - 1e-6) - 1;
  return clampScale(Math.round(n * STEP * 100) / 100);
}

// mode: { calc: null|'standard'|'scientific'|'programmer', cursor: bool, history: bool, windows: bool, tape: bool, pw: bool, editor: bool }
function baseSize(mode) {
  const m = mode || {};
  let w = BASE.WIN_W;
  let h;
  if (m.calc) {
    h = m.calc === 'programmer' ? BASE.CALC_PROG_H : BASE.CALC_H;
  } else {
    h = BASE.BASE_H;
    if (m.cursor) w += BASE.CURSOR_W;
  }
  if (m.windows) w += BASE.SIDEBAR_W;
  if (m.pw && !m.calc) h = BASE.PW_H;
  if (m.calc && m.tape) w += BASE.TAPE_W;
  if (!m.calc) h += BASE.EDITOR_BAR_H + (m.editor ? BASE.EDITOR_H : 0);
  if (m.history) h += BASE.HIST_H;
  if (m.titleExtra) h += m.titleExtra; // top bar wrapped onto two lines
  return { width: w, height: h };
}

function sizeForScale(scale, mode) {
  const b = baseSize(mode);
  const s = clampScale(scale);
  return { width: Math.round(b.width * s), height: Math.round(b.height * s) };
}

// Scale implied by a user-resized window (use the limiting dimension so nothing is clipped).
function scaleFromSize(width, height, mode) {
  const b = baseSize(mode);
  return clampScale(Math.min(width / b.width, height / b.height));
}

// Keep the window inside the work area.
function clampToWorkArea(bounds, wa) {
  let { x, y, width, height } = bounds;
  width = Math.min(width, wa.width);
  height = Math.min(height, wa.height);
  if (x + width > wa.x + wa.width) x = wa.x + wa.width - width;
  if (y + height > wa.y + wa.height) y = wa.y + wa.height - height;
  if (x < wa.x) x = wa.x;
  if (y < wa.y) y = wa.y;
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

// New bounds for a size change that keeps one vertical edge fixed: anchor 'left' (default) keeps the left edge,
// 'right' keeps the right edge (the window grows leftward). The bottom edge always stays put. Result is clamped to the
// work area, so a window near a screen edge shifts instead of running off it.
function anchoredBounds(cur, size, anchor, wa) {
  const x = anchor === 'right' ? cur.x + cur.width - size.width : cur.x;
  const y = cur.y + cur.height - size.height;
  return clampToWorkArea({ x: x, y: y, width: size.width, height: size.height }, wa);
}

function defaultSettings() {
  return { version: 1, scale: DEFAULT_SCALE, x: null, y: null, windows: false, phys: true, tape: true };
}

function sanitizeSettings(raw) {
  const d = defaultSettings();
  if (!raw || typeof raw !== 'object') return d;
  const out = { version: 1, scale: clampScale(raw.scale === undefined ? d.scale : raw.scale), x: null, y: null, windows: raw.windows === true, phys: raw.phys !== false, tape: raw.tape !== false };
  if (Number.isFinite(raw.x) && Number.isFinite(raw.y)) { out.x = Math.round(raw.x); out.y = Math.round(raw.y); }
  return out;
}

function loadSettings(file) {
  try {
    return sanitizeSettings(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (e) {
    return defaultSettings();
  }
}

function saveSettings(file, settings) {
  const s = sanitizeSettings(settings);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n');
  fs.renameSync(tmp, file);
  return s;
}

module.exports = {
  MIN_SCALE, MAX_SCALE, STEP, DEFAULT_SCALE, BASE,
  clampScale, stepScale, baseSize, sizeForScale, scaleFromSize, clampToWorkArea, anchoredBounds,
  defaultSettings, sanitizeSettings, loadSettings, saveSettings,
};
