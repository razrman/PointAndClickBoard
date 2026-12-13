'use strict';
// Calculator UI: Standard, Scientific and Programmer (with Base64) tabs.
(function () {
  var C = window.OSK_CALC;
  var $ = function (id) { return document.getElementById(id); };
  var tab = sessionStorage.getItem('osk.calcTab') || 'standard';
  var st = {
    expr: '', result: '0', justEvaled: false, error: false,
    mem: 0, hasMem: false, angle: 'deg',
    pAcc: null, pOp: null, pEntry: '', pBase: 'DEC', pBits: 64, pError: '',
    b64in: '', b64out: '',
  };
  var lastOutput = '0';
  var tape = new window.OSK_TAPE.Tape(window.OSK_TAPE.MAX_LINES);
  var tapeShown = true;
  var tapeDirty = true;
  var POP = { ADD: '+', SUB: '\u2212', MUL: '\u00d7', DIV: '\u00f7', SHL: '<<', SHR: '>>', MOD: 'Mod' };

  function guard(p) { return p && p.catch && p.catch(function () {}); }

  function liveValue() {
    if (!st.expr) return st.result;
    try {
      var open = (st.expr.match(/\(/g) || []).length - (st.expr.match(/\)/g) || []).length;
      var e = st.expr + ')'.repeat(Math.max(0, open));
      if (/[+\-*/^(,]$/.test(e)) return st.result;
      return C.formatNumber(C.evaluate(e, { angle: st.angle }));
    } catch (err) { return st.result; }
  }

  function inputToken(tok) {
    if (st.error) { st.expr = ''; st.error = false; }
    if (st.justEvaled) {
      if (/^[0-9.(]$/.test(tok) || /^[a-z]+\($/.test(tok) || tok === '\u03c0' || tok === 'e') st.expr = '';
      else st.expr = st.result.replace(/\u221e/g, '').replace(/^-/, '\u2212');
      st.justEvaled = false;
    }
    st.expr += tok;
  }

  function sciAction(a) {
    switch (a) {
      case 'C': st.expr = ''; st.result = '0'; st.error = false; st.justEvaled = false; break;
      case 'CE': {
        if (st.justEvaled) { st.result = '0'; st.expr = ''; st.justEvaled = false; break; }
        st.expr = st.expr.replace(/(\d+\.?\d*|\.\d+)$/, '');
        break;
      }
      case 'BS':
        if (st.justEvaled) { st.expr = ''; st.justEvaled = false; break; }
        st.expr = st.expr.replace(/(asin|acos|atan|sin|cos|tan|sqrt|root|log|ln|exp10|exp)\($/, '').replace(/.$/, '');
        break;
      case '=': {
        try {
          var open = (st.expr.match(/\(/g) || []).length - (st.expr.match(/\)/g) || []).length;
          var e = (st.expr || st.result) + ')'.repeat(Math.max(0, open));
          var v = C.evaluate(e, { angle: st.angle });
          st.expr = e + ' =';
          st.result = C.formatNumber(v);
          if (st.result !== 'Error') { tape.add(window.OSK_TAPE.expressionEntry(e, st.result)); tapeDirty = true; }
          st.error = st.result === 'Error';
          st.justEvaled = true;
        } catch (err) { st.result = 'Error'; st.error = true; st.justEvaled = true; }
        break;
      }
      case 'neg': {
        if (st.justEvaled || !st.expr) {
          var r = st.result;
          st.result = r[0] === '-' ? r.slice(1) : (r === '0' ? '0' : '-' + r);
          st.expr = st.result.replace(/^-/, '\u2212');
          st.justEvaled = false;
        } else {
          var m = /(\d+\.?\d*|\.\d+)$/.exec(st.expr);
          if (m) {
            var before = st.expr.slice(0, m.index);
            st.expr = /\u2212$/.test(before) && !/[\d.)!%]$/.test(before.slice(0, -1)) ? before.slice(0, -1) + m[0] : before + '\u2212' + m[0];
          } else st.expr += '\u2212';
        }
        break;
      }
      case 'MC': st.mem = 0; st.hasMem = false; break;
      case 'MR': inputToken(C.formatNumber(st.mem).replace(/^-/, '\u2212')); break;
      case 'M+': case 'M-': {
        var cur = parseFloat(String(liveValue()).replace(/\u2212/g, '-'));
        if (!isNaN(cur)) { st.mem += a === 'M+' ? cur : -cur; st.hasMem = true; }
        break;
      }
      case 'deg': st.angle = st.angle === 'deg' ? 'rad' : 'deg'; break;
      case 'pow': inputToken('^'); break;
      case 'sqr': wrapLast('sqr'); break;
      case 'sqrt': inputToken('sqrt('); break;
      case 'root': inputToken('root('); break;
      case 'inv': wrapLast('inv'); break;
      case 'exp10': inputToken('exp10('); break;
      case 'expE': inputToken('exp('); break;
      case 'fact': inputToken('!'); break;
      case 'EXP': inputToken('E'); break;
      default:
        if (/^(sin|cos|tan|asin|acos|atan|log|ln)$/.test(a)) inputToken(a + '(');
    }
  }

  function wrapLast(fn) {
    if (st.justEvaled || !st.expr) { st.expr = fn + '(' + st.result.replace(/^-/, '\u2212') + ')'; st.justEvaled = false; return; }
    var m = /(\d+\.?\d*|\.\d+)$/.exec(st.expr);
    if (m) st.expr = st.expr.slice(0, m.index) + fn + '(' + m[0] + ')';
    else if (/\)$/.test(st.expr)) {
      var depth = 0, i = st.expr.length - 1;
      for (; i >= 0; i--) {
        if (st.expr[i] === ')') depth++;
        else if (st.expr[i] === '(') { depth--; if (depth === 0) break; }
      }
      while (i > 0 && /[a-z]/.test(st.expr[i - 1])) i--;
      st.expr = st.expr.slice(0, i) + fn + '(' + st.expr.slice(i) + ')';
    }
  }

  function pCurrent() {
    if (st.pEntry !== '') {
      try { return C.toWord(C.parseInBase(st.pEntry, st.pBase), st.pBits); } catch (e) { return 0n; }
    }
    return st.pAcc === null ? 0n : st.pAcc;
  }

  function pAction(a) {
    st.pError = '';
    if (/^(d:)/.test(a)) {
      var ch = a.slice(2);
      if (!C.digitValid(ch, st.pBase)) return;
      if (st.pEntry.replace('-', '').length >= 64) return;
      st.pEntry += ch;
      return;
    }
    switch (a) {
      case 'C': st.pAcc = null; st.pOp = null; st.pEntry = ''; break;
      case 'CE': st.pEntry = ''; break;
      case 'BS': st.pEntry = st.pEntry.slice(0, -1); break;
      case 'NOT': st.pAcc = C.bitwise('NOT', pCurrent(), undefined, st.pBits); st.pEntry = ''; st.pOp = null; break;
      case 'neg': {
        var v = pCurrent();
        st.pAcc = C.toWord(-C.signedValue(v, st.pBits), st.pBits); st.pEntry = ''; break;
      }
      case '=': {
        if (st.pOp) {
          var tapeA = st.pAcc === null ? 0n : st.pAcc, tapeB = pCurrent(), tapeOp = st.pOp;
          try {
            st.pAcc = C.bitwise(st.pOp, st.pAcc === null ? 0n : st.pAcc, pCurrent(), st.pBits);
            if (true) {
              var fb = function (x) { return C.formatBase(x, st.pBits, C.BASES[st.pBase]).replace(/ /g, ''); };
              tape.add(window.OSK_TAPE.programmerEntry(fb(tapeA), POP[tapeOp] || tapeOp, fb(tapeB), fb(st.pAcc), st.pBase));
              tapeDirty = true;
            }
          } catch (e) { st.pError = e.message; }
          st.pOp = null; st.pEntry = '';
        }
        break;
      }
      default: {
        if (st.pOp && st.pEntry !== '') {
          try { st.pAcc = C.bitwise(st.pOp, st.pAcc === null ? 0n : st.pAcc, pCurrent(), st.pBits); }
          catch (e) { st.pError = e.message; }
        } else if (st.pEntry !== '' || st.pAcc === null) st.pAcc = pCurrent();
        st.pEntry = '';
        st.pOp = a;
      }
    }
    if (st.pAcc !== null) st.pAcc = C.toWord(st.pAcc, st.pBits);
  }

  function btn(label, data, cls) {
    var b = document.createElement('button');
    b.className = 'ck ' + (cls || '');
    b.innerHTML = label;
    b.tabIndex = -1;
    Object.keys(data).forEach(function (k) { b.dataset[k] = data[k]; });
    return b;
  }

  var STD_ROWS = [
    [['MC', { a: 'MC' }, 'fn'], ['MR', { a: 'MR' }, 'fn'], ['M+', { a: 'M+' }, 'fn'], ['M\u2212', { a: 'M-' }, 'fn'], ['C', { a: 'C' }, 'fn'], ['CE', { a: 'CE' }, 'fn']],
    [['%', { t: '%' }, 'fn'], ['\u00b1', { a: 'neg' }, 'fn'], ['\u232B', { a: 'BS' }, 'fn'], ['\u00f7', { t: '\u00f7' }, 'op'], ['(', { t: '(' }, 'fn'], [')', { t: ')' }, 'fn']],
    [['7', { t: '7' }], ['8', { t: '8' }], ['9', { t: '9' }], ['\u00d7', { t: '\u00d7' }, 'op'], ['1/x', { a: 'inv' }, 'fn'], ['\u221a', { a: 'sqrt' }, 'fn']],
    [['4', { t: '4' }], ['5', { t: '5' }], ['6', { t: '6' }], ['\u2212', { t: '\u2212' }, 'op'], ['x\u00b2', { a: 'sqr' }, 'fn'], ['', null]],
    [['1', { t: '1' }], ['2', { t: '2' }], ['3', { t: '3' }], ['+', { t: '+' }, 'op'], ['=', { a: '=' }, 'eq span2r']],
    [['0', { t: '0' }, 'span2c'], ['.', { t: '.' }]],
  ];

  var SCI_ROWS = [
    [['sin', { a: 'sin' }, 'fn'], ['cos', { a: 'cos' }, 'fn'], ['tan', { a: 'tan' }, 'fn'], ['(', { t: '(' }, 'fn'], [')', { t: ')' }, 'fn'], ['MC', { a: 'MC' }, 'fn'], ['MR', { a: 'MR' }, 'fn'], ['M+', { a: 'M+' }, 'fn'], ['M\u2212', { a: 'M-' }, 'fn'], ['C', { a: 'C' }, 'fn']],
    [['sin\u207b\u00b9', { a: 'asin' }, 'fn'], ['cos\u207b\u00b9', { a: 'acos' }, 'fn'], ['tan\u207b\u00b9', { a: 'atan' }, 'fn'], ['x\u02b8', { a: 'pow' }, 'fn'], ['x\u00b2', { a: 'sqr' }, 'fn'], ['7', { t: '7' }], ['8', { t: '8' }], ['9', { t: '9' }], ['\u00f7', { t: '\u00f7' }, 'op'], ['CE', { a: 'CE' }, 'fn']],
    [['\u02b8\u221ax', { a: 'root' }, 'fn'], ['1/x', { a: 'inv' }, 'fn'], ['\u221ax', { a: 'sqrt' }, 'fn'], ['n!', { a: 'fact' }, 'fn'], ['\u00b1', { a: 'neg' }, 'fn'], ['4', { t: '4' }], ['5', { t: '5' }], ['6', { t: '6' }], ['\u00d7', { t: '\u00d7' }, 'op'], ['\u232B', { a: 'BS' }, 'fn']],
    [['log', { a: 'log' }, 'fn'], ['ln', { a: 'ln' }, 'fn'], ['e\u02e3', { a: 'expE' }, 'fn'], ['10\u02e3', { a: 'exp10' }, 'fn'], ['%', { t: '%' }, 'fn'], ['1', { t: '1' }], ['2', { t: '2' }], ['3', { t: '3' }], ['\u2212', { t: '\u2212' }, 'op'], ['=', { a: '=' }, 'eq span2r']],
    [['DEG', { a: 'deg' }, 'fn degbtn'], ['\u03c0', { t: '\u03c0' }, 'fn'], ['e', { t: 'e' }, 'fn'], ['EXP', { a: 'EXP' }, 'fn'], [' , '.trim(), { t: ',' }, 'fn'], ['0', { t: '0' }], ['.', { t: '.' }], ['+', { t: '+' }, 'op']],
  ];

  function renderGrid(rows, cols) {
    var el = $('calc-keys');
    el.innerHTML = '';
    el.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)';
    el.className = 'calc-grid ' + tab;
    rows.forEach(function (row) {
      row.forEach(function (def) {
        if (!def[1]) { el.appendChild(document.createElement('span')); return; }
        var cls = (def[2] || (def[1].t && /[0-9.]/.test(def[1].t) ? 'num' : ''));
        var data = {};
        if (def[1].t !== undefined) data.t = def[1].t;
        if (def[1].a !== undefined) data.a = def[1].a;
        var b = btn(def[0], data, cls);
        if (def[1].a === 'deg') b.textContent = st.angle.toUpperCase();
        el.appendChild(b);
      });
    });
  }

  function renderProgrammer() {
    var el = $('calc-keys');
    el.innerHTML = '';
    el.className = 'calc-grid programmer';
    el.style.gridTemplateColumns = 'repeat(7, 1fr)';
    var rows = [
      [['AND', 'AND'], ['OR', 'OR'], ['XOR', 'XOR'], ['NOT', 'NOT'], ['<<', 'SHL'], ['>>', 'SHR'], ['Mod', 'MOD']],
      [['A', 'd:A'], ['B', 'd:B'], ['C', 'd:C'], ['7', 'd:7'], ['8', 'd:8'], ['9', 'd:9'], ['\u00f7', 'DIV']],
      [['D', 'd:D'], ['E', 'd:E'], ['F', 'd:F'], ['4', 'd:4'], ['5', 'd:5'], ['6', 'd:6'], ['\u00d7', 'MUL']],
      [['C', 'C'], ['CE', 'CE'], ['\u232B', 'BS'], ['1', 'd:1'], ['2', 'd:2'], ['3', 'd:3'], ['\u2212', 'SUB']],
      [['\u00b1', 'neg'], ['0', 'd:0'], ['=', '='], ['+', 'ADD']],
    ];
    rows.forEach(function (row, ri) {
      row.forEach(function (d) {
        var label = d[0], act = d[1];
        var cls = /^d:/.test(act) ? 'num hex' : (act === '=' ? 'eq' : (/^(ADD|SUB|MUL|DIV)$/.test(act) ? 'op' : 'fn'));
        var b = btn(label, { p: act }, cls);
        if (/^d:/.test(act)) {
          var ch = act.slice(2);
          b.dataset.digit = ch;
          if (!C.digitValid(ch, st.pBase)) { b.disabled = true; b.classList.add('disabled'); }
        }
        if (ri === 4 && (act === 'neg' || act === 'd:0')) b.classList.add('span2c');
        if (st.pOp === act) b.classList.add('on');
        el.appendChild(b);
      });
    });
  }

  function renderBases() {
    var el = $('calc-bases');
    el.hidden = tab !== 'programmer';
    if (el.hidden) return;
    var w = pCurrent();
    el.innerHTML = '';
    ['HEX', 'DEC', 'OCT', 'BIN'].forEach(function (bn) {
      var row = document.createElement('button');
      row.className = 'base-row' + (bn === st.pBase ? ' on' : '');
      row.dataset.base = bn;
      row.tabIndex = -1;
      var l = document.createElement('span'); l.className = 'base-name'; l.textContent = bn;
      var v = document.createElement('span'); v.className = 'base-val'; v.textContent = C.formatBase(w, st.pBits, C.BASES[bn]);
      row.appendChild(l); row.appendChild(v);
      el.appendChild(row);
    });
    var ws = document.createElement('div');
    ws.className = 'word-size';
    [['QWORD', 64], ['DWORD', 32], ['WORD', 16], ['BYTE', 8]].forEach(function (x) {
      var b = btn(x[0] + ' <small>' + x[1] + '</small>', { bits: String(x[1]) }, 'ws' + (st.pBits === x[1] ? ' on' : ''));
      ws.appendChild(b);
    });
    el.appendChild(ws);
  }

  var TEXTKEYS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '!@#$%^&*()-_=+[]{};:\'",.<>/?\\\\|`~ '];
  function renderTextKeys() {
    var el = $('b64-textkeys');
    if (el.childNodes.length) return;
    TEXTKEYS.forEach(function (row) {
      var r = document.createElement('div');
      r.className = 'tk-row';
      row.split('').forEach(function (ch) {
        var label = ch === ' ' ? 'Space' : ch.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        var b = btn(label, { tk: ch }, 'tk' + (ch === ' ' ? ' space' : ''));
        r.appendChild(b);
      });
      if (row === TEXTKEYS[4]) r.appendChild(btn('\u232B', { tk: '\b' }, 'tk'));
      el.appendChild(r);
    });
  }

  function renderB64() {
    var box = $('calc-b64');
    box.hidden = tab !== 'programmer';
    if (box.hidden) return;
    var inp = $('b64-input');
    inp.textContent = st.b64in;
    inp.classList.toggle('empty', !st.b64in);
    $('b64-output').textContent = st.b64out;
    var w = pCurrent();
    $('b64-word').textContent = C.wordToBase64(w, st.pBits);
    $('b64-wordinfo').textContent = st.pBits / 8 + ' bytes, big-endian, of ' + C.signedValue(w, st.pBits).toString();
    renderTextKeys();
  }

  function render() {
    document.querySelectorAll('.calc-tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    $('calc-mem-ind').textContent = st.hasMem ? 'M' : '';
    renderBases();
    if (tab === 'standard') renderGrid(STD_ROWS, 6);
    else if (tab === 'scientific') renderGrid(SCI_ROWS, 10);
    else renderProgrammer();
    renderB64();
    $('calc').classList.toggle('prog', tab === 'programmer');
    if (tab === 'programmer') {
      var w = pCurrent();
      $('calc-expr').textContent = (st.pOp ? C.formatBase(st.pAcc || 0n, st.pBits, C.BASES[st.pBase]) + ' ' + st.pOp : '') + (st.pError ? '  ' + st.pError : '');
      var shown = st.pEntry !== '' ? st.pEntry : C.formatBase(w, st.pBits, C.BASES[st.pBase]);
      $('calc-result').textContent = shown;
      lastOutput = C.formatBase(w, st.pBits, C.BASES[st.pBase]).replace(/ /g, '');
    } else {
      $('calc-expr').textContent = st.expr;
      var lv = st.justEvaled || st.error ? st.result : liveValue();
      $('calc-result').textContent = lv;
      lastOutput = String(lv).replace(/\u2212/g, '-');
    }
    $('calc-result').classList.toggle('small', $('calc-result').textContent.length > 28);
    renderTape();
    if (window.osk.calcMode && !document.getElementById('calc').hidden) window.osk.calcMode(tab);
  }

  $('calc-keys').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b || b.disabled) return;
    if (tab === 'programmer') { if (b.dataset.p) pAction(b.dataset.p); }
    else {
      if (b.dataset.t !== undefined) inputToken(b.dataset.t);
      else if (b.dataset.a) sciAction(b.dataset.a);
    }
    render();
  });
  $('calc-bases').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.base) {
      var v = pCurrent(); st.pAcc = v; st.pEntry = ''; st.pBase = b.dataset.base;
    } else if (b.dataset.bits) {
      var v2 = pCurrent(); st.pBits = parseInt(b.dataset.bits, 10);
      st.pAcc = C.toWord(v2, st.pBits); st.pEntry = '';
    }
    render();
  });
  document.querySelectorAll('.calc-tab').forEach(function (b) {
    b.addEventListener('click', function () { tab = b.dataset.tab; sessionStorage.setItem('osk.calcTab', tab); render(); });
  });
  $('calc-copy').addEventListener('click', function () { window.osk.copyText(lastOutput); });
  $('calc-type').addEventListener('click', function () { guard(window.osk.type(lastOutput)); });

  $('calc-b64').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.tk !== undefined) {
      if (b.dataset.tk === '\b') st.b64in = st.b64in.slice(0, -1); else st.b64in += b.dataset.tk;
    } else if (b.dataset.b64) {
      var a = b.dataset.b64;
      if (a === 'clear') { st.b64in = ''; st.b64out = ''; }
      else if (a === 'paste') {
        window.osk.readClipboard().then(function (t) { st.b64in = String(t || '').trim(); render(); });
        return;
      } else if (a === 'encode') {
        try { st.b64out = C.base64Encode(st.b64in); } catch (e) { st.b64out = 'Error'; }
      } else if (a === 'decode') {
        try { st.b64out = C.base64Decode(st.b64in); } catch (e) { st.b64out = 'Error: invalid Base64 / UTF-8'; }
      } else if (a === 'usecopy') window.osk.copyText(st.b64out);
      else if (a === 'usetype') guard(window.osk.type(st.b64out));
    }
    render();
  });


  // ---------- paper tape ----------
  function renderTape() {
    var panel = $('tape');
    var calcOpen = !document.getElementById('calc').hidden;
    panel.hidden = !(tapeShown && calcOpen);
    $('tape-toggle').classList.toggle('on', tapeShown);
    $('tape-toggle').setAttribute('aria-pressed', String(tapeShown));
    if (!tapeDirty) return;
    tapeDirty = false;
    var list = $('tape-list');
    list.innerHTML = '';
    if (!tape.entries.length) {
      var emp = document.createElement('div');
      emp.className = 'tape-empty';
      emp.textContent = 'No calculations yet. Press = to add one.';
      list.appendChild(emp);
    }
    tape.entries.forEach(function (entry) {
      var block = document.createElement('div');
      block.className = 'tape-entry';
      block.title = 'Click to put ' + entry.recall + ' back in the display';
      if (entry.base) {
        var bs = document.createElement('div');
        bs.className = 'tape-base';
        bs.textContent = entry.base;
        block.appendChild(bs);
      }
      entry.lines.forEach(function (l) {
        var row = document.createElement('div');
        row.className = 'tape-line';
        var op = document.createElement('span'); op.className = 'tape-op'; op.textContent = l.op || '';
        var tx = document.createElement('span'); tx.className = 'tape-num'; tx.textContent = l.text;
        row.appendChild(op); row.appendChild(tx);
        block.appendChild(row);
      });
      var rule = document.createElement('div'); rule.className = 'tape-rule';
      block.appendChild(rule);
      var tot = document.createElement('div');
      tot.className = 'tape-line tape-total';
      var eo = document.createElement('span'); eo.className = 'tape-op'; eo.textContent = '=';
      var er = document.createElement('span'); er.className = 'tape-num'; er.textContent = entry.result;
      tot.appendChild(eo); tot.appendChild(er);
      block.appendChild(tot);
      block.addEventListener('click', function () { recall(entry); });
      list.appendChild(block);
    });
    var paper = $('tape-paper');
    paper.scrollTop = paper.scrollHeight; // newest entry at the bottom
  }

  function recall(entry) {
    if (entry.kind === 'prog') {
      try {
        var clean = String(entry.recall).replace(/\s/g, '');
        st.pAcc = C.toWord(C.parseInBase(clean, entry.base || st.pBase), st.pBits);
        st.pEntry = ''; st.pOp = null; st.pError = '';
      } catch (e) { /* ignore */ }
    } else {
      var r = String(entry.recall);
      st.result = r;
      st.expr = r.replace(/^-/, '\u2212');
      st.justEvaled = true; st.error = false;
    }
    render();
  }

  $('tape-toggle').addEventListener('click', function () {
    tapeShown = !tapeShown;
    window.osk.tapeToggle(tapeShown);
    renderTape();
  });
  $('tape-clear').addEventListener('click', function () { tape.clear(); tapeDirty = true; renderTape(); });
  $('tape-copy').addEventListener('click', function () {
    if (tape.entries.length) window.osk.copyText(window.OSK_TAPE.toText(tape.entries));
  });
  (function () {
    var paper = $('tape-paper');
    function bind(id, dir) {
      var b = $(id), rep = null, delay = null, held = false;
      function step(smooth) { paper.scrollBy({ top: dir * 90, behavior: smooth ? 'smooth' : 'auto' }); }
      function stop() { clearTimeout(delay); clearInterval(rep); }
      b.addEventListener('pointerdown', function () {
        held = false;
        delay = setTimeout(function () { held = true; rep = setInterval(function () { step(false); }, 60); }, 350);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { b.addEventListener(ev, stop); });
      b.addEventListener('click', function () { if (held) { held = false; return; } step(true); });
    }
    bind('tape-up', -1);
    bind('tape-down', 1);
  })();

  window.OSK_CALC_UI = {
    render: render,
    tape: tape,
    recall: recall,
    refreshTape: function () { tapeDirty = true; renderTape(); },
    calcVisibility: function () { renderTape(); },
    setTapeShown: function (v) { tapeShown = !!v; renderTape(); },
    setTab: function (t) { tab = t; render(); },
    demo: function (t) {
      if (t === 'standard') { st.expr = '1250 \u00d7 0.08 + 37 ='; st.result = '137'; st.justEvaled = true; st.mem = 5; st.hasMem = true; }
      if (t === 'scientific') { st.expr = 'sin(30) + sqrt(2) ^ 2 + 5! ='; st.result = '122.5'; st.justEvaled = true; }
      if (t === 'programmer') { st.pAcc = 0xDEADBEEFn; st.pEntry = ''; st.pBase = 'HEX'; st.pBits = 32; st.b64in = 'Hello, caf\u00e9 \u2713'; st.b64out = C.base64Encode(st.b64in); }
      tab = t; render();
    },
    // Screenshot helper: run key sequences (each ends with '=') and leave the tape filled.
    tapeDemo: function (t, seqs) {
      seqs.forEach(function (seq) {
        tab = t;
        if (t === 'programmer') { st.pAcc = null; st.pOp = null; st.pEntry = ''; seq.forEach(function (a) { pAction(a); }); }
        else { st.expr = ''; st.justEvaled = false; seq.forEach(function (x) { if (x.a) sciAction(x.a); else inputToken(x.t); }); }
      });
      tapeDirty = true;
      render();
    },
  };
  window.osk.info().then(function (info) { tapeShown = info.tape !== false; renderTape(); });

})();
