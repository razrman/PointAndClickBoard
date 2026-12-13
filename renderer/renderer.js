'use strict';
(function () {
  var state = { layout: 'qwerty', shift: false, caps: false, info: null };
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
    window.OSK_LAYOUTS[state.layout].forEach(function (row) {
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
          b.addEventListener('click', function () {
            guard(window.osk.type(shiftActive(key) ? key.s : key.k));
            if (state.shift) { state.shift = false; render(); }
          });
        } else if (key.t === 'key') {
          b.textContent = key.label;
          b.dataset.key = key.name;
          bindTap(b, key.name);
        } else if (key.t === 'space') {
          b.textContent = key.label;
          b.dataset.key = 'Space';
          b.addEventListener('click', function () { guard(window.osk.type(' ')); });
        } else if (key.t === 'shift') {
          b.textContent = key.label;
          b.dataset.shift = '1';
          if (state.shift) b.classList.add('on');
          b.addEventListener('click', function () { state.shift = !state.shift; render(); });
        } else if (key.t === 'caps') {
          b.textContent = key.label;
          b.dataset.caps = '1';
          if (state.caps) b.classList.add('on');
          b.addEventListener('click', function () { state.caps = !state.caps; render(); });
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

  // Tap a special key; hold to auto-repeat for backspace / arrows / delete.
  function bindTap(b, name) {
    var delayT = null, repT = null, fired = false;
    function stop() { clearTimeout(delayT); clearInterval(repT); }
    b.addEventListener('pointerdown', function () {
      fired = false;
      if (!REPEAT[name]) return;
      delayT = setTimeout(function () {
        fired = true;
        repT = setInterval(function () { guard(window.osk.tap(name)); }, 70);
      }, 450);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { b.addEventListener(ev, stop); });
    b.addEventListener('click', function () {
      if (fired) { fired = false; return; }
      guard(window.osk.tap(name));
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
      b.addEventListener('click', function () { guard(window.osk.shortcut(s.action)); });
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
      p.addEventListener('click', function () { guard(window.osk.historyPaste(item.id)); });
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
    window.osk.historyToggle(open);
  });
  document.getElementById('history-clear').addEventListener('click', function () { window.osk.historyClear(); });
  document.getElementById('close-btn').addEventListener('click', function () { window.osk.quit(); });
  window.osk.onHistory(renderHistory);

  window.osk.info().then(function (info) {
    state.info = info;
    document.getElementById('platform-tag').textContent = info.platform.name + ' \u2022 ' + info.platform.modifier;
    renderShortcuts(info.shortcuts);
    if (info.accessibility === false) {
      noticeEl.textContent = 'Keys will not type until you allow this app in System Settings > Privacy & Security > Accessibility, then restart it.';
      noticeEl.hidden = false;
    }
    if (!info.injector.ok) notify('Key injection unavailable: ' + info.injector.error);
  });
  window.osk.historyGet().then(renderHistory);

  function panelKey(key) {
    var b = document.createElement('button');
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
  (function () {
    var p = window.OSK_LAYOUTS.cursorPanel;
    fillGrid(document.getElementById('nav-cluster'), p.nav);
    fillGrid(document.getElementById('arrow-cluster'), p.arrows);
    fillGrid(document.getElementById('numpad'), p.numpad);
  })();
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

  // ---------- calculator mode ----------
  var calcOpen = false;
  function setCalc(open) {
    calcOpen = open;
    document.getElementById('calc').hidden = !calcOpen;
    document.getElementById('left').hidden = calcOpen;
    document.getElementById('calc-toggle').classList.toggle('on', calcOpen);
    // The cursor/numpad panel is hidden in Calc mode and restored afterwards.
    document.getElementById('cursor-toggle').hidden = calcOpen;
    var panel = document.getElementById('cursor-panel');
    panel.hidden = calcOpen || !cursorOpen;
    window.osk.calcMode(calcOpen);
    if (calcOpen) window.OSK_CALC_UI.render();
    if (!calcOpen && pwOpen) renderPw();
  }
  document.getElementById('calc-toggle').addEventListener('click', function () { setCalc(!calcOpen); });
  document.getElementById('calc-back').addEventListener('click', function () { setCalc(false); });
  window.OSK_UI = { setCalc: setCalc, openPw: openPw, genPw: genPw, revealPw: function () { pwShown = true; renderPw(); } };

  // ---------- scaling / resizing ----------
  function applyScale(info) {
    if (!info || !info.scale) return;
    document.documentElement.style.zoom = String(info.scale);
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
})();

