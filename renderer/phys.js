'use strict';
// Animates on-screen keys while the physical keyboard is used, and when keys are clicked.
// Receives only on-screen key ids from the main process (never logged or stored).
(function () {
  var enabled = true;
  var held = {}; // id -> true while the physical key is down

  function findKeys(id) {
    var sel;
    if (id.indexOf('char:') === 0) sel = '[data-char="' + id.slice(5).replace(/["\\]/g, '\\$&') + '"]';
    else if (id.indexOf('key:') === 0) sel = '[data-key="' + id.slice(4) + '"]';
    else if (id.indexOf('mod:') === 0) sel = '[data-mod="' + id.slice(4) + '"]';
    else if (id === 'shift') sel = '[data-shift]';
    else if (id === 'caps') sel = '[data-caps]';
    else return [];
    return Array.prototype.slice.call(document.querySelectorAll(sel));
  }

  function press(id) { findKeys(id).forEach(function (el) { el.classList.add('phys-down'); }); }
  function release(id) {
    findKeys(id).forEach(function (el) {
      el.classList.remove('phys-down');
      el.classList.remove('phys-up');
      void el.offsetWidth; // restart the release animation
      el.classList.add('phys-up');
      setTimeout(function () { el.classList.remove('phys-up'); }, 220);
    });
  }

  window.osk.onPhysKey(function (ev) {
    if (!ev || !enabled) return;
    if (ev.down) { held[ev.id] = true; press(ev.id); }
    else { delete held[ev.id]; release(ev.id); }
  });

  // Clicked keys get the same press effect.
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('button.key, button.sc, button.ck');
    if (b) b.classList.add('phys-down');
  }, true);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
    document.addEventListener(t, function (e) {
      var b = e.target.closest && e.target.closest('button');
      if (b && b.classList.contains('phys-down') && !isHeldById(b)) {
        b.classList.remove('phys-down');
        b.classList.add('phys-up');
        setTimeout(function () { b.classList.remove('phys-up'); }, 220);
      }
    }, true);
  });
  function isHeldById(b) {
    return Object.keys(held).some(function (id) { return findKeys(id).indexOf(b) >= 0; });
  }

  var btn = document.getElementById('phys-toggle');
  var banner = document.getElementById('phys-banner');
  function showBtn() {
    btn.classList.toggle('on', enabled);
    btn.setAttribute('aria-pressed', String(enabled));
    btn.title = enabled ? 'Show physical keys: on (click to turn off)' : 'Show physical keys: off (click to turn on)';
  }
  btn.addEventListener('click', function () {
    enabled = !enabled;
    window.osk.physToggle(enabled);
    if (!enabled) Object.keys(held).forEach(function (id) { release(id); });
    held = {};
    showBtn();
    check();
  });
  document.getElementById('phys-banner-btn').addEventListener('click', function () { window.osk.physOpenSettings(); });

  function check() {
    window.osk.physStatus().then(function (s) {
      var msg = '';
      if (enabled && s.platform === 'darwin' && s.inputMonitoring === 'denied') {
        msg = 'Animating physical keys needs Input Monitoring. Open System Settings > Privacy & Security > Input Monitoring, enable this app, then restart it.';
      } else if (enabled && !s.running && s.error) {
        msg = 'Physical-key animation is unavailable: ' + s.error;
      }
      banner.hidden = !msg;
      document.getElementById('phys-banner-text').textContent = msg;
    });
  }

  window.osk.info().then(function (info) {
    enabled = info.phys !== false;
    showBtn();
    check();
    setInterval(check, 15000);
  });
})();

