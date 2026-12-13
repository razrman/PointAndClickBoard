'use strict';
// Clipboard history: most-recent-first list of unique text entries.

class ClipboardHistory {
  constructor(max) {
    this.max = max || 20;
    this._items = [];
    this._nextId = 1;
  }

  // Returns true if the list changed. Empty / whitespace-only text is ignored.
  // opts.secret marks generated passwords: shown masked with a lock in the dropdown.
  add(text, opts) {
    if (typeof text !== 'string' || text.trim() === '') return false;
    const secret = !!(opts && opts.secret);
    const idx = this._items.findIndex((i) => i.text === text);
    if (idx === 0) {
      if (secret && !this._items[0].secret) { this._items[0].secret = true; return true; }
      return false;
    }
    let item;
    if (idx > 0) {
      item = this._items.splice(idx, 1)[0];
      if (secret) item.secret = true;
    } else {
      item = { id: this._nextId++, text: text, secret: secret };
    }
    this._items.unshift(item);
    if (this._items.length > this.max) this._items.length = this.max;
    return true;
  }

  get(id) {
    return this._items.find((i) => i.id === id) || null;
  }

  remove(id) {
    const n = this._items.length;
    this._items = this._items.filter((i) => i.id !== id);
    return this._items.length !== n;
  }

  clear() {
    const had = this._items.length > 0;
    this._items = [];
    return had;
  }

  size() { return this._items.length; }

  // Display-ready entries (full text kept separately in main process).
  list(previewLen) {
    return this._items.map((i) => ({ id: i.id, preview: i.secret ? '' : preview(i.text, previewLen), length: i.text.length, secret: !!i.secret }));
  }
}

// Collapse whitespace/newlines and truncate with an ellipsis.
function preview(text, maxLen) {
  const max = maxLen || 60;
  const flat = String(text).replace(/\s+/g, ' ').trim();
  const chars = Array.from(flat);
  if (chars.length <= max) return flat;
  return chars.slice(0, Math.max(1, max - 1)).join('') + '\u2026';
}

// Polls a read function and feeds changes into a history. readFn: () => string.
class ClipboardWatcher {
  constructor(readFn, history, onChange) {
    this.readFn = readFn;
    this.history = history;
    this.onChange = onChange || function () {};
    this.last = null;
    this.timer = null;
  }

  tick() {
    let text;
    try { text = this.readFn(); } catch (e) { return false; }
    if (text === this.last) return false;
    this.last = text;
    const changed = this.history.add(text);
    if (changed) this.onChange();
    return changed;
  }

  start(intervalMs) {
    this.tick();
    this.timer = setInterval(() => this.tick(), intervalMs || 500);
  }

  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  // Call after we write to the clipboard ourselves so the poll doesn't double-handle it.
  noteWritten(text) { this.last = text; }
}

module.exports = { ClipboardHistory, ClipboardWatcher, preview };

