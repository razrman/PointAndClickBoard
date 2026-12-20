'use strict';
// Built-in text editor (bottom expansion panel): word suggestions (strip above the keys), Select All / Copy / Paste / Clear, Send.
// Key routing: while the panel is open and the keyboard is in Active mode, the on-screen keys (and the physical
// keyboard, since Active mode can take focus) type into this editor. In Typing mode keys go to the other app as
// usual. Opening the panel switches to Active mode; closing it restores the previous mode.
(function () {
  var EM = window.OSK_EDITOR_MODEL;
  var LS_TEXT = 'osk.editor.text', LS_OPEN = 'osk.editor.open';
  function $(id) { return document.getElementById(id); }
  var panel = $('editor-panel'), toggle = $('editor-toggle'), textEl = $('ed-text'), sugEl = $('ed-sugs');
  var sugBar = $('ed-sugbar');
  var statusEl = $('ed-status'), sendBtn = $('ed-send');
  var TW = window.OSK_TYPED;
  // Since 1.2.4 the suggestion strip sits above the keys and is always shown. With the editor closed it follows the
  // word typed with the keyboard's keys into the other app (live); with the editor open it serves the editor.
  var live = TW ? TW.create() : { text: '' };
  var liveDismissed = false, completing = 0, pwOpen = false;
  var st = EM.create(safeGet(LS_TEXT) || '');
  var undo = new EM.History(200);
  var open = false, active = false, sending = false, calcHidden = false, sendInfo = null;
  var predictor = null;

  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function getPredictor() {
    if (!predictor && window.OSK_PREDICT && window.OSK_LEXICON) {
      predictor = window.OSK_PREDICT.createPredictor(window.OSK_LEXICON, window.OSK_COLLOCATIONS || {});
    }
    return predictor;
  }
  function wants() { return open && active && !sending && !calcHidden; }
  function forEditor() { return open; }

  // ---------- drawing ----------
  function caretEl() {
    var c = document.createElement('span');
    c.className = 'ed-caret' + (wants() ? ' on' : '');
    return c;
  }
  function draw() {
    var a = EM.selStart(st), b = EM.selEnd(st), t = st.text;
    textEl.innerHTML = '';
    if (!t) {
      textEl.appendChild(caretEl());
      var ph = document.createElement('span');
      ph.className = 'ed-ph';
      ph.textContent = wants() ? 'Type with the keys below. Tap a suggestion to finish a word.' : 'Tap here to type into the editor.';
      textEl.appendChild(ph);
      return;
    }
    var caretFirst = st.focus === a;
    textEl.appendChild(document.createTextNode(t.slice(0, a)));
    if (a !== b) {
      if (caretFirst) textEl.appendChild(caretEl());
      var sel = document.createElement('span');
      sel.className = 'ed-sel';
      sel.textContent = t.slice(a, b);
      textEl.appendChild(sel);
      if (!caretFirst) textEl.appendChild(caretEl());
    } else textEl.appendChild(caretEl());
    textEl.appendChild(document.createTextNode(t.slice(b)));
    if (/\n$/.test(t)) textEl.appendChild(document.createTextNode('\u200b'));
    var c = textEl.querySelector('.ed-caret');
    if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function drawStatus() {
    if (sending && sendInfo) {
      statusEl.textContent = 'Sending ' + sendInfo.done + ' / ' + sendInfo.total + ' \u2022 Esc or Stop to cancel';
    } else if (sendInfo && sendInfo.message) {
      statusEl.textContent = sendInfo.message;
    } else if (wants()) {
      statusEl.textContent = 'Keys \u2192 editor (Active mode)';
    } else if (open) {
      statusEl.textContent = 'Typing mode: keys go to the app. Tap the text to type here.';
    }
    statusEl.classList.toggle('to-editor', wants());
    sendBtn.textContent = sending ? 'Stop' : 'Send';
    sendBtn.classList.toggle('stop', sending);
    sendBtn.title = sending ? 'Stop sending (Esc)' : 'Type the text into the app you were using, one key at a time';
    panel.classList.toggle('to-editor', wants());
  }

  // ---------- suggestions ----------
  var sugTimer = null;
  var sugDismissed = false; // Esc hides the current suggestions until the next letter is typed
  var sugIndex = 0; // highlighted suggestion: Tab / Shift+Tab move it, Enter accepts it
  function sugButtons() { return Array.prototype.slice.call(sugEl.querySelectorAll('.ed-sug')); }
  function markHighlight() {
    sugButtons().forEach(function (b, i) {
      var old = b.querySelector('.ed-tabhint');
      if (old) old.remove();
      b.classList.toggle('first', i === sugIndex);
      b.title = (b.dataset.kind === 'soundalike' ? 'Sounds like what you typed. ' : '') + (i === sugIndex ? 'Press Enter to use this word' : 'Tap to use this word');
      if (i === sugIndex) {
        var hint = document.createElement('span');
        hint.className = 'ed-tabhint';
        hint.textContent = '\u21b5';
        b.appendChild(hint);
      }
    });
  }
  function moveHighlight(dir) {
    var n = sugButtons().length;
    if (!n) return false;
    sugIndex = (sugIndex + dir + n) % n;
    markHighlight();
    return true;
  }
  function dismissSugs() { sugDismissed = true; refreshSugs(); }
  function schedule() { clearTimeout(sugTimer); sugTimer = setTimeout(refreshSugs, 25); }
  function refreshSugs() {
    var p = getPredictor();
    var list = [];
    if (!forEditor()) { refreshLive(); return; }
    var before = EM.textBefore(st);
    // Mid-word: once at least one letter of the current word has been typed. After a space: only strong
    // next-word followers of the previous word (the predictor returns none when nothing is strong enough,
    // on an empty editor or at the start of a line).
    var typingWord = EM.isTypingWord(st) && !sugDismissed;
    var dismissedNow = sugDismissed;
    var afterSpace = !typingWord && !dismissedNow && EM.isAfterSpace(st);
    if (typingWord || afterSpace) { try { list = p ? p.suggest(before, { limit: 5 }) : []; } catch (e) { list = []; } }
    list = list.slice(0, 5);
    sugEl.innerHTML = '';
    sugIndex = 0; // a new list starts with the first word highlighted
    list.forEach(function (s) {
      var b = document.createElement('button');
      b.className = 'ed-sug ' + s.kind;
      b.tabIndex = -1;
      b.textContent = s.word;
      if (s.kind === 'soundalike') b.title = 'Sounds like what you typed';
      b.dataset.kind = s.kind;
      b.dataset.word = s.word;
      b.addEventListener('click', function () {
        if (forEditor()) set(EM.applySuggestion(st, s.word)); else acceptLive(s.word);
      });
      sugEl.appendChild(b);
    });
    markHighlight();
    if (!list.length && typingWord) {
      var e = document.createElement('span');
      e.className = 'ed-nosug';
      e.textContent = 'No suggestions';
      sugEl.appendChild(e);
    }
    sugEl.scrollLeft = 0;
  }
  // ---------- live suggestions (editor closed): the word typed into the other app ----------
  function liveState() { return EM.create(live.text); }
  function refreshLive() {
    var p = getPredictor();
    var st2 = liveState();
    var list = [];
    var typingWord = EM.isTypingWord(st2) && !liveDismissed;
    var afterSpace = !typingWord && !liveDismissed && EM.isAfterSpace(st2);
    if ((typingWord || afterSpace) && !sending && !completing) {
      try { list = p ? p.suggest(live.text, { limit: 5 }) : []; } catch (e) { list = []; }
    }
    list = list.slice(0, 5);
    sugEl.innerHTML = '';
    sugIndex = 0;
    list.forEach(function (s) {
      var b = document.createElement('button');
      b.className = 'ed-sug ' + s.kind;
      b.tabIndex = -1;
      b.textContent = s.word;
      b.dataset.kind = s.kind;
      b.dataset.word = s.word;
      b.title = (s.kind === 'soundalike' ? 'Sounds like what you typed. ' : '') + 'Tap to finish the word in the app you are typing into';
      b.addEventListener('click', function () { acceptLive(s.word); });
      sugEl.appendChild(b);
    });
    // No highlight hint here: Tab and Enter go to the other app, so a suggestion is used by tapping it.
    sugEl.scrollLeft = 0;
    sugBar.classList.add('for-app');
  }
  var liveSeq = 0;
  function acceptLive(word) {
    if (forEditor() || sending || !word) return;
    var plan = TW.completion(live, word);
    var before = live;
    var seq = ++liveSeq;
    // Apply optimistically so any mouse key clicked immediately after queues after the completed word.
    live = TW.applyCompletion(live, word);
    liveDismissed = false;
    completing++;
    sugEl.innerHTML = '';
    window.osk.suggestComplete(plan).then(function (r) {
      completing = Math.max(0, completing - 1);
      if (!r || !r.ok) {
        if (liveSeq === seq) live = before;
        if (r && r.error) notifyLive('Suggestion not typed: ' + r.error);
      }
      schedule();
    }, function (e) {
      completing = Math.max(0, completing - 1);
      if (liveSeq === seq) live = before;
      notifyLive('Suggestion not typed: ' + (e && e.message ? e.message : e));
      schedule();
    });
  }
  function notifyLive(msg) {
    var n = $('notice');
    n.textContent = msg; n.hidden = false;
    clearTimeout(notifyLive.t);
    notifyLive.t = setTimeout(function () { n.hidden = true; }, 5000);
  }
  function liveChanged() { if (!forEditor()) schedule(); }
  function liveReset() { liveSeq++; live = TW.create(); liveDismissed = false; liveChanged(); }
  function updateBarVisibility() { sugBar.hidden = calcHidden || pwOpen; }

  // ---------- editing ----------
  function set(next, noUndo) {
    if (!next || next === st) return;
    if (!noUndo && next.text !== st.text) undo.push(st);
    st = next;
    safeSet(LS_TEXT, st.text);
    if (sendInfo && !sending) sendInfo = null;
    draw();
    drawStatus();
    schedule();
  }
  function selectionOrAll() { return EM.hasSelection(st) ? EM.selectedText(st) : st.text; }
  function selectAll() { set(EM.selectAll(st), true); }
  function copy() {
    var t = selectionOrAll();
    if (!t) return Promise.resolve(false);
    return window.osk.copyText(t).then(function () { flash('Copied ' + t.length + ' characters to the clipboard'); return true; });
  }
  function cut() { var t = EM.selectedText(st); if (!t) return; window.osk.copyText(t); set(EM.insert(st, '')); }
  function paste() { return window.osk.readClipboard().then(function (t) { if (t) set(EM.insert(st, String(t))); }); }
  function doUndo() { var p = undo.pop(); if (p) set(p, true); }
  function clearAll() { if (st.text) set(EM.clear()); }
  function flash(msg) { sendInfo = { message: msg }; drawStatus(); clearTimeout(flash.t); flash.t = setTimeout(function () { if (sendInfo && sendInfo.message === msg) { sendInfo = null; drawStatus(); } }, 2500); }

  function char(ch, mods) {
    mods = mods || [];
    if (mods.indexOf('meta') >= 0 || mods.indexOf('ctrl') >= 0) {
      var k = String(ch).toLowerCase();
      if (k === 'a') selectAll(); else if (k === 'c') copy(); else if (k === 'x') cut(); else if (k === 'v') paste(); else if (k === 'z') doUndo();
      return;
    }
    if (/[A-Za-z]/.test(ch)) sugDismissed = false; // suggestions come back on the next letter typed
    set(EM.insert(st, ch));
  }
  var NUM = { NumPad0: '0', NumPad1: '1', NumPad2: '2', NumPad3: '3', NumPad4: '4', NumPad5: '5', NumPad6: '6', NumPad7: '7', NumPad8: '8', NumPad9: '9',
    Decimal: '.', Divide: '/', Multiply: '*', Subtract: '-', Add: '+', NumPadEqual: '=' };
  function tap(name, mods, shift) {
    mods = mods || [];
    var ext = !!shift, cmd = mods.indexOf('meta') >= 0 || mods.indexOf('ctrl') >= 0;
    switch (name) {
      case 'Backspace': set(EM.backspace(st)); break;
      case 'Delete': set(EM.del(st)); break;
      case 'Left': set(cmd ? EM.home(st, ext) : EM.left(st, ext), true); break;
      case 'Right': set(cmd ? EM.end(st, ext) : EM.right(st, ext), true); break;
      case 'Up': set(EM.up(st, ext), true); break;
      case 'Down': set(EM.down(st, ext), true); break;
      case 'Home': set(EM.home(st, ext), true); break;
      case 'End': set(EM.end(st, ext), true); break;
      case 'PageUp': set(EM.moveTo(st, 0, ext), true); break;
      case 'PageDown': set(EM.moveTo(st, st.text.length, ext), true); break;
      case 'Enter': case 'NumEnter': {
        // Enter accepts the highlighted suggestion; with an empty bar (or after Esc) it inserts a newline.
        var pick = !mods.length ? sugButtons()[sugIndex] : null;
        if (pick) pick.click(); else set(EM.insert(st, '\n'));
        break;
      }
      case 'Escape': dismissSugs(); break;
      case 'Tab': {
        // Tab moves the highlight to the next suggestion (Shift+Tab back), cycling around.
        // With an empty bar, or after Esc clears it, Tab inserts a tab.
        if (!mods.length && moveHighlight(shift ? -1 : 1)) break;
        set(EM.insert(st, '\t'));
        break;
      }
      case 'Space': set(EM.insert(st, ' ')); break;
      default: if (NUM[name]) set(EM.insert(st, NUM[name]));
    }
  }
  function shortcut(action) {
    if (action === 'selectAll') selectAll();
    else if (action === 'copy') copy();
    else if (action === 'cut') cut();
    else if (action === 'paste') paste();
    else if (action === 'undo') doUndo();
  }

  // Click / drag in the text to move the caret or select; double-click selects a word.
  function offsetAt(x, y) {
    var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    if (!r) return st.text.length;
    var node = r.startContainer, off = r.startOffset, acc = 0, kids = textEl.childNodes;
    if (node === textEl) {
      for (var i = 0; i < off && i < kids.length; i++) acc += kids[i].classList && kids[i].classList.contains('ed-ph') ? 0 : kids[i].textContent.length;
      return Math.min(acc, st.text.length);
    }
    for (var k = 0; k < kids.length; k++) {
      var ch = kids[k];
      if (ch === node || (ch.contains && ch.contains(node))) return Math.min(acc + (ch.classList && ch.classList.contains('ed-ph') ? 0 : off), st.text.length);
      acc += ch.classList && ch.classList.contains('ed-ph') ? 0 : ch.textContent.length;
    }
    return st.text.length;
  }
  var dragging = false;
  textEl.addEventListener('pointerdown', function (e) {
    if (!active && !sending) window.osk.modeToggle();
    var o = offsetAt(e.clientX, e.clientY);
    set(EM.moveTo(st, o, e.shiftKey), true);
    dragging = true;
    try { textEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  textEl.addEventListener('pointermove', function (e) {
    if (!dragging || !e.buttons) return;
    var o = offsetAt(e.clientX, e.clientY);
    if (o !== st.focus) set(EM.moveTo(st, o, true), true);
  });
  textEl.addEventListener('pointerup', function () { dragging = false; });
  textEl.addEventListener('dblclick', function () {
    var w = EM.currentWord(st);
    if (w.end > w.start) set({ text: st.text, anchor: w.start, focus: w.end }, true);
  });

  // Physical keyboard (works in Active mode, when the keyboard window has focus).
  var PHYS = { Backspace: 'Backspace', Delete: 'Delete', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down',
    Home: 'Home', End: 'End', Enter: 'Enter', Tab: 'Tab', PageUp: 'PageUp', PageDown: 'PageDown' };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sending) { window.osk.editorStop(); e.preventDefault(); return; }
    if (e.key === 'Escape' && wants()) { dismissSugs(); e.preventDefault(); return; }
    if (!wants() || e.isComposing) return;
    var mods = [];
    if (e.metaKey) mods.push('meta');
    if (e.ctrlKey) mods.push('ctrl');
    if (e.altKey) mods.push('alt');
    if (e.key && e.key.length === 1) { char(e.key, mods.filter(function (m) { return m !== 'alt'; })); e.preventDefault(); return; }
    if (PHYS[e.key]) { tap(PHYS[e.key], mods, e.shiftKey); e.preventDefault(); }
  });

  // ---------- panel ----------
  function applyOpen(o, tellMain) {
    open = !!o;
    panel.hidden = !open || calcHidden;
    toggle.hidden = calcHidden;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.innerHTML = open ? '&#9652; Text editor' : '&#9662; Text editor';
    toggle.title = open ? 'Hide the text editor (back to the previous mode)' : 'Show the text editor (switches to Active mode; keys type into it)';
    safeSet(LS_OPEN, open ? '1' : '0');
    if (tellMain) window.osk.editorToggle(open);
    live = TW.create(); liveDismissed = false; // the strip changes job: start the app tracking fresh
    sugBar.classList.toggle('for-app', !open);
    schedule();
    draw();
    drawStatus();
    if (open) schedule();
  }
  toggle.addEventListener('click', function () { applyOpen(!open, true); });
  $('ed-selall').addEventListener('click', selectAll);
  $('ed-copy').addEventListener('click', copy);
  $('ed-paste').addEventListener('click', paste);
  $('ed-clear').addEventListener('click', clearAll);
  $('ed-undo').addEventListener('click', doUndo);
  sendBtn.addEventListener('click', function () {
    if (sending) { window.osk.editorStop(); return; }
    if (!st.text) { flash('Nothing to send'); return; }
    window.osk.editorSend(st.text);
  });

  window.osk.onMode(function (m) { active = !!(m && m.active); draw(); drawStatus(); });
  window.osk.modeGet().then(function (m) { active = !!(m && m.active); draw(); drawStatus(); });
  window.osk.onSendState(function (s) {
    sending = !!(s && s.sending);
    if (sending) sendInfo = { done: s.done || 0, total: s.total || 0 };
    else if (s && s.error) sendInfo = { message: 'Send failed: ' + s.error };
    else if (s && s.cancelled) sendInfo = { message: 'Stopped after ' + s.done + ' of ' + s.total + ' characters' };
    else if (s) sendInfo = { message: 'Sent ' + s.total + ' characters' + (s.restored === false ? ' (to the app in front)' : '') };
    if (!sending) liveReset();
    draw();
    drawStatus();
  });
  window.osk.onMenuCommand(function (c) { if (c && c.cmd === 'editor') toggle.click(); });
  if (window.osk.onTargetChanged) window.osk.onTargetChanged(function () { liveReset(); });
  if (window.osk.onPhysTyped) window.osk.onPhysTyped(function (ev) {
    if (!ev || forEditor()) return; // with the editor open its own key handling tracks the text
    live = TW.physical(live, ev.id, ev.mods); liveChanged();
  });

  window.OSK_EDITOR = {
    wants: wants, char: char, tap: tap, shortcut: shortcut,
    insertText: function (t) { set(EM.insert(st, String(t || ''))); },
    isOpen: function () { return open; },
    setOpen: function (o) { if (!!o !== open) applyOpen(!!o, true); },
    calc: function (on) { calcHidden = !!on; panel.hidden = !open || calcHidden; toggle.hidden = calcHidden; drawStatus(); if (calcHidden) liveReset(); updateBarVisibility(); schedule(); },
    pw: function (on) { pwOpen = !!on; updateBarVisibility(); },
    // Keys the keyboard sent to the other app (editor closed or in Typing mode).
    liveChar: function (ch, mods) {
      mods = mods || [];
      if (mods.length) { liveReset(); return; } // a shortcut changes the text unseen
      if (/[A-Za-z]/.test(ch)) liveDismissed = false;
      liveSeq++; live = TW.char(live, ch); liveChanged();
    },
    liveTap: function (name, mods) {
      mods = mods || [];
      if (mods.length && name !== 'Backspace') { liveReset(); return; }
      liveSeq++; live = TW.key(live, name); liveChanged();
    },
    livePhysical: function (id, mods) { liveSeq++; live = TW.physical(live, id, mods); liveChanged(); },
    liveReset: liveReset,
    liveText: function () { return live.text; },
    state: function () { return { text: st.text, anchor: st.anchor, focus: st.focus, open: open, active: active, sending: sending }; },
    setText: function (t) { set(EM.create(t)); },
    suggestions: function () { return Array.prototype.map.call(sugEl.querySelectorAll('.ed-sug'), function (b) { return b.dataset.word || b.textContent; }); },
  };

  draw();
  if (safeGet(LS_OPEN) === '1') applyOpen(true, true); else applyOpen(false, false);
})();
