'use strict';
(function () {
  var state = { layout: 'qwerty', shift: false, caps: false, info: null };
  var mods = window.OSK_MODS.createState(); // sticky Ctrl / Alt / Cmd-Win-Super
  var plat = 'darwin';
  var LAY = window.OSK_LAYOUTS.layoutsFor('pc'); // replaced once the platform is known
  var kbStyle = 'pc';

  var keysEl = document.getElementById('keys');
  var noticeEl = document.getElementById('notice');
  var histPanel = document.getElementById('history-panel');
  var histList = document.getElementById('history-list');
  var REPEAT = { Backspace: 1, Left: 1, Right: 1, Up: 1, Down: 1, Delete: 1,
    NumPad0: 1, NumPad1: 1, NumPad2: 1, NumPad3: 1, NumPad4: 1, NumPad5: 1, NumPad6: 1, NumPad7: 1, NumPad8: 1, NumPad9: 1 };
  // Expanded/collapsed state of the right-side panel, remembered for the session.
  var cursorOpen = sessionStorage.getItem('osk.cursorOpen') === '1';

  function notify(msg) {
    noticeEl.textContent = msg;
    noticeEl.hidden = false;
    clearTimeout(notify.t);
    notify.t = setTimeout(function () { noticeEl.hidden = true; }, 5000);
  }
  noticeEl.addEventListener('click', function () { noticeEl.hidden = true; });
  function guard(p) { return p.catch(function (e) { notify('Key injection failed: ' + (e && e.message ? e.message : e)); }); }

  function shiftActive(key) { return key.alpha ? (state.shift !== state.caps) : state.shift; }

  function render() {
    keysEl.innerHTML = '';
    LAY[state.layout].forEach(function (row) {
      var rowEl = document.createElement('div');
      rowEl.className = 'row';
      row.forEach(function (key) {
        var b = document.createElement('button');
        b.className = 'key ' + (key.cls || '');
        b.style.flexGrow = String(key.w || 1);
        b.tabIndex = -1;
        if (key.t === 'char') {
          b.textContent = shiftActive(key) ? key.s : key.k;
          b.dataset.char = key.k;
          b.dataset.shifted = key.s;
          if (key.alpha) b.dataset.alpha = '1';
          b.addEventListener('click', function () {
            sendChar(key);
            if (state.shift) { state.shift = false; render(); }
          });
        } else if (key.t === 'key') {
          b.textContent = key.label;
          b.dataset.key = key.name;
          bindTap(b, key.name);
        } else if (key.t === 'space') {
          b.textContent = key.label;
          b.dataset.key = 'Space';
          b.addEventListener('click', function () { sendChar({ k: ' ', s: ' ', alpha: false }); });
        } else if (key.t === 'mod') {
          b.dataset.mod = key.mod;
          var lab = window.OSK_MODS.labels(plat)[key.mod];
          b.innerHTML = '<span class="mod-sym"></span><span class="mod-name"></span>';
          if (lab.icon === 'penguin') {
            // Linux Super key: Tux (Larry Ewing, see README credits).
            var img = document.createElement('img');
            img.src = 'assets/tux.svg';
            img.alt = 'Tux';
            img.draggable = false;
            b.querySelector('.mod-sym').appendChild(img);
            b.querySelector('.mod-sym').classList.add('penguin');
          } else {
            b.querySelector('.mod-sym').textContent = lab.sym;
          }
          b.querySelector('.mod-name').textContent = lab.name;
          if (!lab.sym && !lab.icon) b.classList.add('nosym');
          if (lab.icon) b.classList.add('hasicon');
          var st = mods[key.mod];
          if (st !== 'off') b.classList.add('on');
          if (st === 'lock') { b.classList.add('locked'); b.title = 'Locked: tap to release'; }
          else b.title = 'Tap: applies to the next key. Double-tap: lock.';
          b.addEventListener('click', function () { window.OSK_MODS.tap(mods, key.mod); render(); });
        } else if (key.t === 'fn') {
          b.textContent = key.label;
          b.classList.add('fn');
          b.title = 'fn (decorative)';
        } else if (key.t === 'gap') {
          b = document.createElement('span');
          b.className = 'gap';
          b.style.flexGrow = String(key.w || 0.5);
        } else if (key.t === 'shift') {
          b.textContent = key.label;
          b.dataset.shift = '1';
          if (state.shift) b.classList.add('on');
          b.addEventListener('click', function () { state.shift = !state.shift; render(); });
        } else if (key.t === 'caps') {
          b.textContent = key.label;
          b.dataset.caps = '1';
          if (state.caps) b.classList.add('on');
          b.addEventListener('click', function () { guard(window.osk.tap('CapsLock')); });
        } else if (key.t === 'pwgen') {
          b.textContent = key.label;
          b.dataset.pwgen = '1';
          b.addEventListener('click', function () { openPw(true); });
        } else if (key.t === 'layout') {
          b.textContent = key.label;
          b.dataset.layout = key.to;
          b.addEventListener('click', function () { state.layout = key.to; state.shift = false; render(); });
        }
        rowEl.appendChild(b);
      });
      keysEl.appendChild(rowEl);
    });
  }

  // Modifiers currently held for the next key press.
  function heldMods() { return window.OSK_MODS.active(mods); }
  // Send starts: forget every sticky or locked Ctrl / Alt / Win / Shift so nothing is latched afterwards.
  window.osk.onModsClear(function () { window.OSK_MODS.clear(mods); state.shift = false; render(); });
  // Release one-shot modifiers (and the one-shot Shift) after a key was sent.
  function afterKey() {
    var before = heldMods().join(',');
    window.OSK_MODS.consume(mods);
    var shiftWas = state.shift;
    if (state.shift) state.shift = false;
    if (before !== heldMods().join(',') || shiftWas) render();
  }
  // A character key. key = {k, s, alpha}. With modifiers held, the physical key is sent with them
  // (Shift is added when the key's shifted symbol is shown because of Shift, not because of Caps).
  function sendChar(key) {
    var shown = shiftActive(key) ? key.s : key.k;
    var held = heldMods();
    // Built-in editor open in Active mode: the key types into the editor instead of the other app.
    if (window.OSK_EDITOR && window.OSK_EDITOR.wants()) { window.OSK_EDITOR.char(shown, held); afterKey(); return; }
    if (window.OSK_EDITOR && window.OSK_EDITOR.liveChar) window.OSK_EDITOR.liveChar(shown, held);
    if (!held.length) { guard(window.osk.type(shown)); }
    else {
      var shiftForCombo = key.alpha ? state.shift : (shown !== key.k);
      guard(window.osk.type(key.k, held, shiftForCombo));
    }
    afterKey();
  }
  function sendTap(name, held) {
    held = held || heldMods();
    if (window.OSK_EDITOR && window.OSK_EDITOR.wants()) { window.OSK_EDITOR.tap(name, held, state.shift); return; }
    if (window.OSK_EDITOR && window.OSK_EDITOR.liveTap) window.OSK_EDITOR.liveTap(name, held);
    if (!held.length && !state.shift) guard(window.osk.tap(name));
    else guard(window.osk.tap(name, held, state.shift));
  }

  // Update letter case / Caps highlight in place, without rebuilding the keys. Rebuilding between
  // pointerdown and pointerup would destroy the pressed button and lose its click (Caps Lock bug).
  function refreshCase() {
    var btns = keysEl.querySelectorAll('[data-char]');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      var key = { k: b.dataset.char, s: b.dataset.shifted, alpha: b.dataset.alpha === '1' };
      b.textContent = shiftActive(key) ? key.s : key.k;
    }
    var caps = keysEl.querySelectorAll('[data-caps]');
    for (var j = 0; j < caps.length; j++) caps[j].classList.toggle('on', !!state.caps);
    var sh = keysEl.querySelectorAll('[data-shift]');
    for (var k = 0; k < sh.length; k++) sh[k].classList.toggle('on', !!state.shift);
  }

  window.OSK_REFRESH_CASE = refreshCase;
  window.OSK_KB = { state: state, cursorOpen: function () { return cursorOpen; }, render: function () { render(); } };

  // Tap a special key; hold to auto-repeat for backspace / arrows / delete.
  function bindTap(b, name) {
    var delayT = null, repT = null, fired = false, heldAtStart = null;
    function stop() { clearTimeout(delayT); clearInterval(repT); }
    b.addEventListener('pointerdown', function () {
      fired = false;
      heldAtStart = heldMods(); // repeats keep the modifiers that were held when the key was pressed
      if (!REPEAT[name]) return;
      delayT = setTimeout(function () {
        fired = true;
        repT = setInterval(function () { sendTap(name, heldAtStart); }, 70);
      }, 450);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { b.addEventListener(ev, stop); });
    b.addEventListener('click', function () {
      if (fired) { fired = false; return; }
      sendTap(name, heldAtStart || undefined);
      heldAtStart = null;
      afterKey();
    });
  }

  function renderShortcuts(list) {
    var el = document.getElementById('shortcuts');
    el.innerHTML = '';
    list.forEach(function (s) {
      var b = document.createElement('button');
      b.className = 'sc';
      b.tabIndex = -1;
      b.dataset.action = s.action;
      b.innerHTML = '<b></b><small></small>';
      b.querySelector('b').textContent = s.text;
      b.querySelector('small').textContent = s.label;
      b.addEventListener('click', function () {
        if (window.OSK_EDITOR && window.OSK_EDITOR.wants()) { window.OSK_EDITOR.shortcut(s.action); return; }
        if (window.OSK_EDITOR && window.OSK_EDITOR.liveReset) window.OSK_EDITOR.liveReset();
        guard(window.osk.shortcut(s.action));
      });
      el.appendChild(b);
    });
  }

  function renderHistory(list) {
    histList.innerHTML = '';
    if (!list.length) {
      var e = document.createElement('div');
      e.className = 'h-empty';
      e.textContent = 'Nothing copied yet. Copy some text and it will show up here.';
      histList.appendChild(e);
      return;
    }
    list.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'h-row';
      var t = document.createElement('span');
      t.className = 'h-text';
      t.textContent = item.secret ? '\u{1F512} ' + '\u2022'.repeat(Math.min(item.length, 24)) : item.preview;
      if (item.secret) t.title = 'Generated password (hidden)';
      var len = document.createElement('span');
      len.className = 'h-len';
      len.textContent = item.length + ' ch';
      var p = document.createElement('button');
      p.className = 'h-paste';
      p.textContent = 'Paste';
      p.addEventListener('click', function () {
        if (window.OSK_EDITOR && window.OSK_EDITOR.wants()) {
          window.osk.historyText(item.id).then(function (t) { if (t) window.OSK_EDITOR.insertText(t); });
          return;
        }
        if (window.OSK_EDITOR && window.OSK_EDITOR.liveReset) window.OSK_EDITOR.liveReset();
        guard(window.osk.historyPaste(item.id));
      });
      var d = document.createElement('button');
      d.className = 'h-del';
      d.title = 'Remove';
      d.textContent = '\u2715';
      d.addEventListener('click', function () { window.osk.historyRemove(item.id); });
      [t, len, p, d].forEach(function (n) { row.appendChild(n); });
      histList.appendChild(row);
    });
  }

  document.getElementById('history-btn').addEventListener('click', function () {
    var open = histPanel.hidden;
    histPanel.hidden = !open;
    this.setAttribute('aria-checked', String(open));
    window.osk.historyToggle(open);
  });
  document.getElementById('history-clear').addEventListener('click', function () { window.osk.historyClear(); });
  document.getElementById('close-btn').addEventListener('click', function () { window.osk.quit(); });
  window.osk.onHistory(renderHistory);

  window.osk.info().then(function (info) {
    state.info = info;
    plat = info.labelPlatform || (info.platform && info.platform.id === 'mac' ? 'darwin' : (info.platform && info.platform.id === 'win' ? 'win32' : 'linux'));
    kbStyle = info.layoutStyle === 'mac' ? 'mac' : 'pc';
    LAY = window.OSK_LAYOUTS.layoutsFor(kbStyle);
    document.body.classList.add('kb-' + kbStyle);
    document.body.classList.add('os-' + plat);
    // Mac keyboards have no Num Lock / Scroll Lock LEDs: only Caps Lock is shown.
    if (kbStyle === 'mac') {
      document.querySelector('.led[data-led="num"]').hidden = true;
      document.querySelector('.led[data-led="scroll"]').hidden = true;
      document.getElementById('leds').title = 'Caps Lock';
    }
    setupTrafficLights(kbStyle);
    if (window.OSK_PLACE_GEAR) window.OSK_PLACE_GEAR(kbStyle);
    buildPanel();
    render();
    document.getElementById('platform-tag').textContent = info.platform.name + ' \u2022 ' + info.platform.modifier;
    renderShortcuts(info.shortcuts);
    if (info.accessibility === false) {
      noticeEl.textContent = 'Keys will not type until you allow ' + (info.packaged ? '\u201COn-Screen Keyboard\u201D' : 'the app that started the keyboard (Electron, or Terminal)') + ' in System Settings > Privacy & Security > Accessibility, then restart it.';
      noticeEl.hidden = false;
    }
    if (!info.injector.ok) notify('Key injection unavailable: ' + info.injector.error);
  });
  window.osk.historyGet().then(renderHistory);

  function panelKey(key) {
    var b = document.createElement('button');
    if (key.t === 'fn') {
      b.className = 'key special fn';
      b.tabIndex = -1;
      b.textContent = key.label;
      b.title = 'fn (decorative)';
      return b;
    }
    b.className = 'key special' + (/^NumPad|^Decimal$/.test(key.name) ? ' num' : '');
    b.tabIndex = -1;
    b.textContent = key.label;
    b.dataset.key = key.name;
    if (key.rs) b.style.gridRow = 'span ' + key.rs;
    if (key.cs) b.style.gridColumn = 'span ' + key.cs;
    bindTap(b, key.name);
    return b;
  }
  function fillGrid(el, rows) {
    el.innerHTML = '';
    rows.forEach(function (row) {
      row.forEach(function (key) {
        if (!key) { el.appendChild(document.createElement('span')); return; }
        el.appendChild(panelKey(key));
      });
    });
  }
  function applyCursor(open, tellMain) {
    cursorOpen = !!open;
    var panel = document.getElementById('cursor-panel');
    var btn = document.getElementById('cursor-toggle');
    panel.hidden = !cursorOpen;
    btn.innerHTML = cursorOpen ? '&#9666;' : '&#9656;';
    btn.setAttribute('aria-expanded', String(cursorOpen));
    btn.title = cursorOpen ? 'Hide cursor keys and numeric keypad' : 'Show cursor keys and numeric keypad';
    sessionStorage.setItem('osk.cursorOpen', cursorOpen ? '1' : '0');
    if (tellMain) window.osk.cursorToggle(cursorOpen);
  }
  function buildPanel() {
    var p = LAY.cursorPanel;
    fillGrid(document.getElementById('nav-cluster'), p.nav);
    fillGrid(document.getElementById('arrow-cluster'), p.arrows);
    fillGrid(document.getElementById('numpad'), p.numpad);
  }
  document.getElementById('cursor-toggle').addEventListener('click', function () { applyCursor(!cursorOpen, true); });
  applyCursor(cursorOpen, true); // restore this session's state (also sizes the window)
  render();

  // ---------- password generator (symbols layout) ----------
  var pwOpen = false, pwValue = '', pwShown = false;
  var pwEl = document.getElementById('pw');
  function renderPw() {
    var out = document.getElementById('pw-out');
    out.textContent = !pwValue ? '' : (pwShown ? pwValue : window.OSK_PW.mask(pwValue));
    pwEl.hidden = !pwOpen;
    keysEl.classList.toggle('pwmode', pwOpen);
  }
  function openPw(open) {
    pwOpen = open;
    if (!open) { pwValue = ''; pwShown = false; document.getElementById('pw-status').textContent = ''; }
    renderPw();
    if (window.OSK_EDITOR && window.OSK_EDITOR.pw) window.OSK_EDITOR.pw(pwOpen); // the suggestion strip hides with the keys
    if (window.osk.pwOpen) window.osk.pwOpen(pwOpen); // shrink the window to the generator (no empty space below)
  }
  function genPw() {
    var opts = {
      length: parseInt(document.getElementById('pw-len').value, 10),
      symbols: document.getElementById('pw-symbols').checked,
      fullSymbols: document.getElementById('pw-full').checked,
      excludeLookalikes: document.getElementById('pw-look').checked,
    };
    var status = document.getElementById('pw-status');
    try { pwValue = window.OSK_PW.generatePassword(opts); }
    catch (e) { pwValue = ''; status.textContent = e.message; renderPw(); return; }
    pwShown = false;
    renderPw();
    window.osk.savePassword(pwValue).then(function () {
      status.textContent = '\u{1F512} Copied to the clipboard and added to Clipboard history (masked).';
    });
  }
  document.getElementById('pw-gen').addEventListener('click', genPw);
  document.getElementById('pw-back').addEventListener('click', function () { openPw(false); });
  document.getElementById('pw-eye').addEventListener('click', function () { pwShown = !pwShown; renderPw(); });
  document.getElementById('pw-len').addEventListener('input', function () {
    document.getElementById('pw-len-val').textContent = this.value;
  });

  // Segmented selector: marks the chosen option (id) and keeps only it in the Tab order.
  function setSeg(groupId, chosenId) {
    var opts = document.querySelectorAll('#' + groupId + ' .seg-opt');
    for (var i = 0; i < opts.length; i++) {
      var on = opts[i].id === chosenId;
      opts[i].setAttribute('aria-checked', String(on));
      opts[i].tabIndex = on ? 0 : -1;
    }
  }
  // Left/Right/Up/Down, Home/End move to the other option and choose it (radio-group keyboard pattern).
  function wireSeg(groupId) {
    var g = document.getElementById(groupId);
    g.addEventListener('keydown', function (e) {
      var opts = Array.prototype.slice.call(g.querySelectorAll('.seg-opt'));
      var i = opts.indexOf(document.activeElement);
      if (i < 0) return;
      var j = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % opts.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + opts.length) % opts.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = opts.length - 1;
      if (j === null) return;
      e.preventDefault();
      opts[j].focus();
      opts[j].click();
    });
  }
  window.OSK_SEG = { set: setSeg, wire: wireSeg };

  // ---------- calculator mode ----------
  var calcOpen = false;
  function setCalc(open) {
    calcOpen = open;
    document.getElementById('calc').hidden = !calcOpen;
    document.getElementById('left').hidden = calcOpen;
    document.getElementById('calc-toggle').classList.toggle('on', calcOpen);
    setSeg('view-switch', calcOpen ? 'calc-toggle' : 'view-kb');
    // The cursor/numpad panel is hidden in Calc mode and restored afterwards.
    document.getElementById('cursor-toggle').hidden = calcOpen;
    var panel = document.getElementById('cursor-panel');
    panel.hidden = calcOpen || !cursorOpen;
    if (window.OSK_EDITOR) window.OSK_EDITOR.calc(calcOpen);
    window.osk.calcMode(calcOpen);
    if (calcOpen) window.OSK_CALC_UI.render();
    if (window.OSK_CALC_UI.calcVisibility) window.OSK_CALC_UI.calcVisibility();
    if (!calcOpen && pwOpen) renderPw();
  }
  document.getElementById('calc-toggle').addEventListener('click', function () { setCalc(true); });
  document.getElementById('view-kb').addEventListener('click', function () { setCalc(false); });
  document.getElementById('calc-back').addEventListener('click', function () { setCalc(false); });
  wireSeg('view-switch');
  window.OSK_UI = { setCalc: setCalc, openPw: openPw, genPw: genPw, revealPw: function () { pwShown = true; renderPw(); } };

  // ---------- scaling / resizing ----------
  function applyScale(info) {
    if (!info || !info.scale) return;
    document.documentElement.style.zoom = String(info.scale);
    // Zoom (green dot): lay the content out wider than the base width so that, after the vertical CSS zoom,
    // it fills the full display width; the keys stretch horizontally.
    var stretched = !!(info.zoomed && info.layoutWidth);
    document.body.classList.toggle('zoomed', stretched);
    document.body.style.width = stretched ? Math.floor(info.layoutWidth) + 'px' : '';
    document.getElementById('scale-reset').textContent = Math.round(info.scale * 100) + '%';
    document.getElementById('scale-down').disabled = info.scale <= info.min + 1e-6;
    document.getElementById('scale-up').disabled = info.scale >= info.max - 1e-6;
  }
  document.getElementById('scale-down').addEventListener('click', function () { window.osk.scaleStep(-1).then(function (s) { applyScale({ scale: s, min: 0.8, max: 2.5 }); }); });
  document.getElementById('scale-up').addEventListener('click', function () { window.osk.scaleStep(1).then(function (s) { applyScale({ scale: s, min: 0.8, max: 2.5 }); }); });
  document.getElementById('scale-reset').addEventListener('click', function () { window.osk.scaleReset().then(function (s) { applyScale({ scale: s, min: 0.8, max: 2.5 }); }); });
  window.osk.onScale(applyScale);
  window.osk.scaleGet().then(applyScale);

  (function () {
    var grip = document.getElementById('resize-grip');
    var start = null;
    grip.addEventListener('pointerdown', function (e) {
      start = { x: e.screenX, y: e.screenY };
      grip.setPointerCapture(e.pointerId);
      window.osk.gripStart();
      e.preventDefault();
    });
    grip.addEventListener('pointermove', function (e) {
      if (!start) return;
      window.osk.gripMove(e.screenX - start.x, e.screenY - start.y);
    });
    function end() { if (start) { start = null; window.osk.gripEnd(); } }
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  })();
// ---------- lock LEDs (Num / Caps / Scroll) ----------
(function () {
  function applyLocks(st) {
    if (!st) return;
    ['num', 'caps', 'scroll'].forEach(function (k) {
      var el = document.querySelector('.led[data-led="' + k + '"]');
      if (el) el.classList.toggle('on', !!st[k]);
    });
    // Letter case follows the real Caps Lock state (the key press is sent to the OS, which toggles it).
    if (state.caps !== !!st.caps) { state.caps = !!st.caps; window.OSK_REFRESH_CASE(); }
  }
  window.osk.onLocks(applyLocks);
  window.osk.locksGet().then(applyLocks);
})();
})();

  // ---------- Mac window dots (traffic lights), upper left, Mac layout only ----------
  function setupTrafficLights(style) {
    var box = document.getElementById('traffic-lights');
    if (!box || style !== 'mac') return;
    box.hidden = false;
    // The red dot replaces the upper-right close button on the Mac layout.
    document.getElementById('close-btn').hidden = true;
    var zoom = box.querySelector('.tl-zoom');
    function setZoom(z) {
      zoom.classList.toggle('zoomed', !!z);
      zoom.title = z ? 'Zoom: restore the previous size' : 'Zoom: full width, bottom third of the screen';
    }
    Array.prototype.forEach.call(box.querySelectorAll('.tl'), function (b) {
      b.addEventListener('click', function () {
        window.osk.trafficLight(b.dataset.tl).then(function (r) { if (r && typeof r.zoomed === 'boolean') setZoom(r.zoomed); });
      });
    });
    window.osk.onZoom(setZoom);
    window.osk.zoomState().then(function (s) { setZoom(!!(s && s.zoomed)); });
  }

// ---------- gear menu, Active/Typing mode, About ----------
(function () {
  var gear = document.getElementById('gear-btn');
  var modeBtn = document.getElementById('mode-btn');
  var aboutBtn = document.getElementById('about-btn');

  var target = { name: '', title: '' };
  function showTarget(active) {
    var el = document.getElementById('mode-target');
    var full = target.name || '';
    el.textContent = full ? (full.length > 18 ? full.slice(0, 17).replace(/\s+$/, '') + '\u2026' : full) : '(no window)';
    var where = full ? full + (target.title && target.title !== full ? ' \u2014 ' + target.title : '') : '(no window)';
    modeBtn.title = active
      ? 'Type to: ' + where + ' is off (Active mode): the keyboard takes focus, so keys go to the keyboard itself, such as its text editor. Turn on to type into ' + (full || 'the app') + ' again.'
      : 'Type to: ' + where + ' is on (Typing mode): keys go to ' + (full ? 'that window' : 'the window you were using') + ' and the keyboard never takes focus. Turn off for Active mode (the keyboard takes focus).';
    modeBtn.setAttribute('aria-label', 'Type to: ' + where);
  }
  function applyTarget(t) {
    if (!t) return;
    target = { name: t.name || '', title: t.title || '' };
    showTarget(document.body.classList.contains('active-mode'));
  }
  if (window.osk.onTarget) window.osk.onTarget(applyTarget);
  if (window.osk.targetGet) window.osk.targetGet().then(applyTarget);

  function applyMode(m) {
    var active = !!(m && m.active);
    document.body.classList.toggle('active-mode', active);
    showTarget(active);
    // ON = Typing mode (keys go to the target window), OFF = Active mode (the keyboard takes focus).
    modeBtn.setAttribute('aria-checked', String(!active));
    modeBtn.classList.toggle('on', !active);
    var badge = document.getElementById('mode-badge');
    if (badge) badge.hidden = !active;
  }

  gear.addEventListener('click', function () {
    var r = gear.getBoundingClientRect();
    // With CSS zoom on <html> this Chromium already returns the rect in window px, which is what the native menu wants.
    window.osk.gearMenu({ x: r.left, y: r.bottom + 2 });
  });
  modeBtn.addEventListener('click', function () { window.osk.modeToggle().then(applyMode); });
  aboutBtn.addEventListener('click', function () { window.osk.aboutOpen(); });
  window.osk.onMode(applyMode);
  window.osk.modeGet().then(applyMode);

  window.osk.onMenuCommand(function (c) {
    if (!c) return;
    if (c.cmd === 'layout') {
      var st = window.OSK_KB.state;
      st.layout = c.arg === 'symbols' ? 'symbols' : 'qwerty';
      st.shift = false;
      window.OSK_KB.render();
    } else if (c.cmd === 'cursor') {
      if (!document.getElementById('calc').hidden) window.OSK_UI.setCalc(false);
      document.getElementById('cursor-toggle').click();
    } else if (c.cmd === 'calc') {
      if (!c.arg) { window.OSK_UI.setCalc(false); return; }
      window.OSK_UI.setCalc(true);
      if (window.OSK_CALC_UI.setTab) window.OSK_CALC_UI.setTab(c.arg);
    } else if (c.cmd === 'tape') {
      document.getElementById('tape-toggle').click();
    }
  });

  window.OSK_MENU_STATE = function () {
    var calcShown = !document.getElementById('calc').hidden;
    var tab = null;
    if (calcShown) {
      var on = document.querySelector('#calc-tabs .calc-tab.on, #calc-tabs .calc-tab.active');
      tab = on ? on.dataset.tab : 'standard';
    }
    return {
      layout: window.OSK_KB.state.layout,
      cursor: window.OSK_KB.cursorOpen(),
      calc: tab,
      tape: document.getElementById('tape-toggle').getAttribute('aria-checked') !== 'false',
    };
  };

  // Windows/Linux: the gear sits next to the close button at the upper right.
  window.OSK_PLACE_GEAR = function (style) {
    if (style !== 'mac') {
      // PC: gear right after the app name; no About button in the bar (About is in the gear menu);
      // Minimize and Maximize before the close button.
      var title = document.getElementById('title');
      title.parentNode.insertBefore(gear, title.nextSibling);
      document.getElementById('about-btn').hidden = true;
      document.getElementById('pc-window-buttons').hidden = false;
      document.body.classList.add('pc-titlebar');
    }
  };
  (function () {
    var maxBtn = document.getElementById('pc-max');
    document.getElementById('pc-min').addEventListener('click', function () { window.osk.trafficLight('minimize'); });
    maxBtn.addEventListener('click', function () {
      window.osk.trafficLight('zoom').then(function (r) { if (r && typeof r.zoomed === 'boolean') setMax(r.zoomed); });
    });
    function setMax(z) {
      maxBtn.innerHTML = z ? '&#10064;' : '&#9633;';
      maxBtn.title = z ? 'Restore the previous size' : 'Maximize: full width, bottom third of the screen';
      maxBtn.classList.toggle('zoomed', !!z);
    }
    window.osk.onZoom(setMax);
  })();
})();

// Top bar wraps onto two lines when the controls do not fit (1.2.4): tell the main process the extra height.
(function () {
  var bar = document.getElementById('titlebar');
  var last = -1;
  function check() {
    var extra = Math.max(0, Math.round(bar.offsetHeight - 34));
    if (extra === last) return;
    last = extra;
    if (window.osk.titlebarExtra) window.osk.titlebarExtra(extra);
  }
  if (window.ResizeObserver) new ResizeObserver(check).observe(bar);
  window.addEventListener('resize', check);
  setTimeout(check, 300);
})();
