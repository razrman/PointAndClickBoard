'use strict';
// "Send": types the editor's text into another app one key at a time, with human-like timing.
// Pure planning + a small runner with injected dependencies, so the timing and cancelling are unit-tested.
const PUNCT = /[.,!?;:]/;

// Delay after typing ch: 40-150 ms per key, plus a short pause after spaces, a longer one after punctuation
// and after line breaks.
function delayAfter(ch, rnd) {
  rnd = rnd || Math.random;
  let d = 40 + rnd() * 110;
  if (ch === ' ') d += 40 + rnd() * 110;
  else if (PUNCT.test(ch)) d += 120 + rnd() * 230;
  else if (ch === '\n') d += 180 + rnd() * 300;
  return Math.round(d);
}

// Steps for a text: { kind: 'text', text: ch } or { kind: 'tap', key: 'Enter' | 'Tab' }, each with a delay.
function plan(text, rnd) {
  const s = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  return Array.from(s).map((ch) => {
    if (ch === '\n') return { kind: 'tap', key: 'Enter', ch: ch, delay: delayAfter(ch, rnd) };
    if (ch === '\t') return { kind: 'tap', key: 'Tab', ch: ch, delay: delayAfter(ch, rnd) };
    return { kind: 'text', text: ch, ch: ch, delay: delayAfter(ch, rnd) };
  });
}

// deps: { typeText(ch), tapKey(name), sleep(ms), cancelled() -> bool, progress(done, total) }
// Resolves to { done, total, cancelled }.
async function run(steps, deps) {
  const total = steps.length;
  let done = 0;
  for (const st of steps) {
    if (deps.cancelled && deps.cancelled()) return { done: done, total: total, cancelled: true };
    if (st.kind === 'tap') await deps.tapKey(st.key);
    else await deps.typeText(st.text);
    done++;
    if (deps.progress) deps.progress(done, total);
    if (done < total) await deps.sleep(st.delay);
  }
  return { done: done, total: total, cancelled: false };
}

module.exports = { delayAfter, plan, run, PUNCT };
