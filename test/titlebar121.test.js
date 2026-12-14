const test = require('node:test');
const assert = require('node:assert');

test('PC title bar: minimize and maximize buttons, gear next to the name, no About button', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  const min = html.indexOf('id="pc-min"'), max = html.indexOf('id="pc-max"'), close = html.indexOf('id="close-btn"');
  assert.ok(min > 0 && min < max && max < close, 'order is minimize, maximize, close');
  const js = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'renderer.js'), 'utf8');
  assert.match(js, /title\.parentNode\.insertBefore\(gear, title\.nextSibling\)/);
  assert.match(js, /getElementById\('about-btn'\)\.hidden = true/);
  assert.match(js, /trafficLight\('minimize'\)/);
  assert.match(js, /trafficLight\('zoom'\)/);
});

test('Send keeps the keyboard on screen: leaving Active mode does not hide the app on macOS', () => {
  const fs = require('fs');
  const path = require('path');
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const fn = main.slice(main.indexOf('async function setActiveMode'), main.indexOf('function toggleMode'));
  assert.match(fn, /await frontApp\.restore\(back\)/);
  assert.ok(!fn.includes('app.hide()'), 'leaving Active mode must not hide the keyboard');
});
