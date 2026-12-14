'use strict';
// Global keyboard hook (uiohook-napi) used only to animate the on-screen keys while the physical keyboard is used.
// Privacy: key events are translated to on-screen key ids and forwarded for animation only. Nothing is logged,
// stored, or added to any history. Mouse events from the hook are ignored.
const { idForKeycode } = require('./keyCodes');

class InjectedFilter {
  // Tracks keys the app itself injected, so their hook events do not animate a second time.
  constructor(windowMs) {
    this.windowMs = windowMs || 400;
    this.pending = []; // { id, type: 'down'|'up', until }
  }
  note(ids, now) {
    const t = typeof now === 'number' ? now : Date.now();
    for (const id of ids) {
      this.pending.push({ id: id, type: 'down', until: t + this.windowMs });
      this.pending.push({ id: id, type: 'up', until: t + this.windowMs });
    }
  }
  // Returns true if this event should be ignored (it matches an injected key).
  shouldIgnore(id, type, now) {
    const t = typeof now === 'number' ? now : Date.now();
    this.pending = this.pending.filter((p) => p.until >= t);
    const i = this.pending.findIndex((p) => p.id === id && p.type === type);
    if (i < 0) return false;
    this.pending.splice(i, 1);
    return true;
  }
}

// uiohook keycodes of the modifier keys -> nut-js key names (what the injector releases).
const MODIFIER_KEYCODES = { 42: 'LeftShift', 54: 'RightShift', 29: 'LeftControl', 3613: 'RightControl', 56: 'LeftAlt', 3640: 'RightAlt',
  3675: 'LeftSuper', 3676: 'RightSuper' };

class PhysicalKeyWatcher {
  // opts: { onEvent(id, down), onRaw(id, down) (always called, even with the animation off), onLockKey(name), loadHook() }
  constructor(opts) {
    this.opts = opts || {};
    this.hook = null;
    this.started = false;
    this.error = null;
    this.filter = new InjectedFilter(this.opts.windowMs);
    this.enabled = true;
    this.held = new Set(); // modifiers that are down right now, whoever pressed them (the hook sees injected keys too)
  }

  // Names of the modifier keys that are down right now.
  heldModifiers() { return Array.from(this.held); }
  noteKey(keycode, down) {
    const name = MODIFIER_KEYCODES[keycode];
    if (!name) return;
    if (down) this.held.add(name); else this.held.delete(name);
  }

  start() {
    if (this.started) return true;
    try {
      const hook = this.opts.loadHook ? this.opts.loadHook() : require('uiohook-napi').uIOhook;
      const handle = (down) => (e) => {
        this.noteKey(e.keycode, down); // before any filtering: Send needs the true state of every modifier
        const id = idForKeycode(e.keycode);
        if (!id) return;
        const type = down ? 'down' : 'up';
        if (this.filter.shouldIgnore(id, type, Date.now())) return;
        if (down && this.opts.onLockKey && (id === 'caps' || id === 'key:NumLock' || id === 'key:ScrollLock')) {
          this.opts.onLockKey(id);
        }
        if (this.opts.onRaw) this.opts.onRaw(id, down);
        if (this.enabled && this.opts.onEvent) this.opts.onEvent(id, down);
      };
      hook.on('keydown', handle(true));
      hook.on('keyup', handle(false));
      hook.start();
      this.hook = hook;
      this.started = true;
      return true;
    } catch (e) {
      this.error = String(e && e.message ? e.message : e);
      return false;
    }
  }

  stop() {
    if (this.hook && this.started) { try { this.hook.stop(); } catch (e) { /* ignore */ } }
    this.started = false;
    this.held.clear();
  }

  setEnabled(on) { this.enabled = !!on; }
  noteInjected(ids) { this.filter.note(ids); }
}

module.exports = { PhysicalKeyWatcher, InjectedFilter, MODIFIER_KEYCODES };

