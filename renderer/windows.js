'use strict';
// Left-hand window switcher: a toggle on the left edge opens a sidebar with a scrollable list of live window
// thumbnails. Click one to bring that window to the front (the keyboard never takes focus, so keys follow it).
(function () {
  var REFRESH_MS = 2000;
  var open = false, timer = null, busy = false, platform = '', fetched = null;
  var toggle = document.getElementById('win-toggle');
  var panel = document.getElementById('win-panel');
  var listEl = document.getElementById('win-list');
  var banner = document.getElementById('win-banner');
  var bannerText = document.getElementById('win-banner-text');
  var bannerBtn = document.getElementById('win-banner-btn');
  var statusEl = document.getElementById('win-status');
  var items = {}; // id -> element, so refreshes update in place (no flicker, scroll position is kept)

  function setStatus(msg) {
    statusEl.textContent = msg || '';
    statusEl.title = msg || '';
    clearTimeout(setStatus.t);
    if (msg) setStatus.t = setTimeout(function () { statusEl.textContent = ''; }, 6000);
  }

  function makeItem(w) {
    var b = document.createElement('button');
    b.className = 'win-item';
    b.tabIndex = -1;
    b.dataset.id = w.id;
    var thumb = document.createElement('img');
    thumb.className = 'win-thumb';
    thumb.alt = '';
    thumb.draggable = false;
    var meta = document.createElement('span');
    meta.className = 'win-meta';
    var icon = document.createElement('img');
    icon.className = 'win-icon';
    icon.alt = '';
    icon.draggable = false;
    var title = document.createElement('span');
    title.className = 'win-title';
    meta.appendChild(icon);
    meta.appendChild(title);
    b.appendChild(thumb);
    b.appendChild(meta);
    b.addEventListener('click', function () { activate(b.dataset.id, b); });
    return b;
  }

  var BLANK = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#121318"/></svg>');
  var NOICON = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" rx="3" fill="#484b57"/></svg>');

  function fill(el, w) {
    var thumb = el.firstChild, meta = el.lastChild;
    var src = w.thumb || BLANK;
    if (thumb.getAttribute('src') !== src) thumb.setAttribute('src', src);
    var iconSrc = w.icon || NOICON;
    if (meta.firstChild.getAttribute('src') !== iconSrc) meta.firstChild.setAttribute('src', iconSrc);
    var label = w.app && w.title !== w.app ? w.app + ' \u2014 ' + w.title : w.title;
    if (meta.lastChild.textContent !== w.title) meta.lastChild.textContent = w.title;
    el.title = label;
  }

  function renderList(res) {
    fetched = res;
    var wins = res.windows || [];
    var keep = {};
    wins.forEach(function (w) { keep[w.id] = true; });
    Object.keys(items).forEach(function (id) {
      if (!keep[id]) { items[id].remove(); delete items[id]; }
    });
    var empty = listEl.querySelector('.win-empty');
    if (empty) empty.remove();
    var prev = null;
    wins.forEach(function (w) {
      var el = items[w.id];
      if (!el) { el = items[w.id] = makeItem(w); }
      fill(el, w);
      // Only touch the DOM order when it differs.
      var want = prev ? prev.nextSibling : listEl.firstChild;
      if (want !== el) listEl.insertBefore(el, want);
      prev = el;
    });
    if (!wins.length) {
      var e = document.createElement('div');
      e.className = 'win-empty';
      var denied = res.permission && res.permission.needed && !res.permission.granted;
      e.textContent = denied ? 'No thumbnails until Screen Recording is allowed (see above).' : (res.error ? 'Could not read the window list: ' + res.error : 'No windows to show.');
      listEl.appendChild(e);
    }
    var p = res.permission || {};
    var msg = '';
    if (p.needed && !p.granted) {
      msg = 'Thumbnails need Screen Recording permission. Open System Settings > Privacy & Security > Screen & System Audio Recording, enable this app (“On-Screen Keyboard” when installed, or Electron / the terminal that started it during development), then restart the keyboard.';
    } else if (res.platform === 'linux' && fetchedWayland) {
      msg = 'Wayland session: thumbnails come from the screen-share prompt and windows cannot be raised from here. Use an X11 session for the full switcher.';
    }
    banner.hidden = !msg;
    bannerText.textContent = msg;
    bannerBtn.hidden = !(p.needed && !p.granted);
  }
  var fetchedWayland = false;

  function refresh() {
    if (!open || busy) return Promise.resolve();
    busy = true;
    return window.osk.windowsList().then(renderList, function (e) {
      renderList({ windows: [], error: e && e.message ? e.message : String(e) });
    }).then(function () { busy = false; }, function () { busy = false; });
  }

  function activate(id, el) {
    el.classList.add('busy');
    window.osk.windowsActivate(id).then(function (r) {
      el.classList.remove('busy');
      if (!r || !r.ok) setStatus((r && r.error) || 'Could not switch to that window.');
      else setStatus('');
    }, function (e) {
      el.classList.remove('busy');
      setStatus(e && e.message ? e.message : 'Could not switch to that window.');
    });
  }

  function setOpen(o, tellMain) {
    open = !!o;
    panel.hidden = !open;
    toggle.innerHTML = open ? '&#9656;' : '&#9666;';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.title = open ? 'Hide the window list' : 'Show open windows';
    clearInterval(timer);
    timer = null;
    if (open) {
      refresh();
      timer = setInterval(refresh, REFRESH_MS);
    }
    if (tellMain) window.osk.windowsToggle(open);
  }

  toggle.addEventListener('click', function () { setOpen(!open, true); });
  document.getElementById('win-refresh').addEventListener('click', function () { refresh(); });
  bannerBtn.addEventListener('click', function () { window.osk.windowsOpenSettings(); });

  // Scroll arrows for touch screens: a tap scrolls a bit, holding keeps scrolling. The mouse wheel works as usual.
  function bindScroll(id, dir) {
    var b = document.getElementById(id), rep = null, delay = null, held = false;
    function step(smooth) { listEl.scrollBy({ top: dir * 120, behavior: smooth ? 'smooth' : 'auto' }); }
    function stop() { clearTimeout(delay); clearInterval(rep); }
    b.addEventListener('pointerdown', function () {
      held = false;
      delay = setTimeout(function () { held = true; rep = setInterval(function () { step(false); }, 60); }, 350);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { b.addEventListener(ev, stop); });
    b.addEventListener('click', function () { if (held) { held = false; return; } step(true); });
  }
  bindScroll('win-up', -1);
  bindScroll('win-down', 1);

  window.osk.info().then(function (info) {
    var w = info.windows || {};
    platform = w.platform || '';
    fetchedWayland = !!w.wayland;
    if (w.open) setOpen(true, false); // restore the remembered state (main already sized the window)
  });

  window.OSK_WINDOWS = { setOpen: setOpen, refresh: refresh, isOpen: function () { return open; } };
})();
