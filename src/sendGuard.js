'use strict';
// Rules Send follows before and while it types into another app (pure, dependency-injected, unit-tested):
//  1. nothing but Send may inject keys while it runs (the injector lock; the physical-key hook only listens);
//  2. every modifier (Ctrl, Shift, Alt, Win/Cmd, left and right) is released first, and the keyboard's own sticky
//     Ctrl/Alt/Win/Shift state is cleared, so a typed letter can never become a shortcut such as Ctrl+Shift+N;
//  3. the window the user chose last is brought to the front and checked; if it cannot be, nothing is typed;
//  4. before every character any modifier that is down again is released.

const SETTLE_TRIES = 10;
const SETTLE_MS = 60;

// d: { session, frontApp, target, heldModifiers() -> names, hookRunning, sleep, platform, clearSticky() }
// Resolves { ok: true, target, unverified } or { ok: false, error }.
async function prepare(d) {
  if (d.clearSticky) { try { d.clearSticky(); } catch (e) { /* ignore */ } }
  // The hook knows which modifiers are down; with no hook, release them all.
  await d.session.releaseModifiers(d.hookRunning ? d.heldModifiers() : 'all');
  let target = d.target || null;
  if (!target) target = await d.frontApp.capture(); // the keyboard has left Active mode, so this is the app in front
  if (!target) {
    if (d.platform === 'linux') return { ok: true, target: null, unverified: true }; // cannot look at the active window (Wayland)
    return { ok: false, error: 'No window to type into. Click the app you want, then press Send.' };
  }
  const focused = await d.frontApp.focus(target, { sleep: d.sleep });
  if (!focused) return { ok: false, error: 'Could not bring the target window to the front, so nothing was typed.' };
  await settle(d);
  return { ok: true, target: target, unverified: false };
}

// Wait (and keep releasing) until no modifier is down.
async function settle(d) {
  for (let i = 0; i < SETTLE_TRIES; i++) {
    const held = d.hookRunning ? d.heldModifiers() : [];
    if (!held.length) return true;
    await d.session.releaseModifiers(held);
    await d.sleep(SETTLE_MS);
  }
  return !(d.hookRunning && d.heldModifiers().length);
}

// The typeText / tapKey that humanTyper.run calls: each first drops any modifier that is down.
function guardedDeps(d) {
  async function clean() {
    const held = d.hookRunning ? d.heldModifiers() : [];
    if (held.length) await d.session.releaseModifiers(held);
  }
  return {
    typeText: async (ch) => { await clean(); await d.session.typeText(ch, !!d.caps); },
    tapKey: async (name) => { await clean(); await d.session.tapKey(name); },
  };
}

module.exports = { prepare, settle, guardedDeps, SETTLE_TRIES, SETTLE_MS };
