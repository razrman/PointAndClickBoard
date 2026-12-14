'use strict';
// Mode rules for the bottom text-editor panel (pure, unit-tested; used by main.js):
//  - opening the panel switches to Active mode (keys and the physical keyboard go to the built-in editor),
//    remembering that it was in Typing mode;
//  - closing the panel goes back to Typing mode if the panel was what switched it to Active mode;
//  - Send always ends in Typing mode, so there is nothing left to undo.
function onOpen(active) {
  return active ? { setActive: null, before: null } : { setActive: true, before: false };
}
function onClose(active, before) {
  return { setActive: before === false && active ? false : null, before: null };
}
// Where on-screen keys go: the built-in editor only while its panel is open, the keyboard is in Active mode,
// nothing is being sent and the calculator is not covering it; otherwise the app being typed into.
function keyTarget(st) {
  st = st || {};
  return st.open && st.active && !st.sending && !st.calc ? 'editor' : 'app';
}
module.exports = { onOpen, onClose, keyTarget };
