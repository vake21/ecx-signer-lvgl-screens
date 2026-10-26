// The new default's worst words vs v0.8.7 (top-of-list users), with the presses spelled out.
const fs = require('fs'), vm = require('vm'), path = require('path');
const DIR = __dirname + '/';
const src = fs.readFileSync(DIR + 'compare_default.js', 'utf8');
const lib = src.slice(src.indexOf("'use strict';") + 13, src.indexOf('// --- Run'));
const sb = { require: (m) => require(m.startsWith('./') ? path.join(DIR, m) : m), console, Math, Object, Array, Map, Set, Infinity, String, Number, process: { argv: ['node', 'x', '--reach', '1', '--habit', 'sensible'] } };
vm.createContext(sb);
vm.runInContext(lib + '\nthis.CONFIGS = CONFIGS; this.alphabetFor = alphabetFor; this.listIndex = listIndex; this.toward = toward; this.shortestTo = shortestTo; this.LIST_REACH = LIST_REACH; this.DEL = DEL; this.visiblyWraps = visiblyWraps;', sb);
const WORDS = require(DIR + 'wordlist.js');
const ARROW = { up: '↑', down: '↓', left: '←', right: '→' };

// Same player as compare_default.js intuitive(), but writing down each press.
function play(name, word) {
  const cfg = sb.CONFIGS[name];
  let state = cfg.start(), locked = '', log = [], previewOn = false;
  const label = (s) => (s.back ? 'BACK' : s.key === sb.DEL ? 'DEL' : s.key);
  const accept = (preview) => {
    const i = sb.listIndex(locked + preview, word, cfg.listMin);
    if (i >= 0 && i < sb.LIST_REACH) { for (let k = 0; k < i; k++) log.push('KEY3'); log.push('KEY2'); return true; }
    return false;
  };
  for (;;) {
    const letter = word[locked.length];
    const active = (k) => k !== sb.DEL && sb.alphabetFor(locked).includes(k);
    if (accept(previewOn && !state.back && active(state.key) ? state.key : '')) break;
    const target = cfg.position(locked, { key: letter, back: false }), seen = new Set([cfg.id(state)]);
    let failed = false;
    while (state.back || state.key !== letter) {
      let next = null, used = null;
      for (const d of state.back ? ['down'] : sb.toward(cfg.position(locked, state), target)) { const c = cfg.move(locked, state, d); if (c && (state.back || !sb.visiblyWraps(cfg, locked, state, c, d))) { next = c; used = d; break; } }
      if (!next || seen.has(cfg.id(next))) { failed = true; break; }
      seen.add(cfg.id(next)); state = next; log.push(ARROW[used] + label(state));
    }
    if (failed) { log.push('(loop)'); const r = sb.shortestTo(cfg, locked, state, letter); state = r.state; for (let k = 0; k < r.presses; k++) log.push('·'); }
    if (accept(letter)) break;
    log.push('OK');
    locked += letter;
    if (locked === word) { log.push('KEY2'); break; }
    state = cfg.afterLock(locked, state);
    previewOn = cfg.previewAfterLock;
    log.push('[' + locked + ': cursor on ' + label(state) + ']');
  }
  const presses = log.filter((x) => !x.startsWith('[') && x !== '(loop)').length;
  return { presses, text: log.join(' ') };
}

const rows = WORDS.map((w) => { const a = play('v087', w), b = play('default', w); return { w, a, b, delta: b.presses - a.presses }; });
rows.sort((x, y) => y.delta - x.delta || y.b.presses - x.b.presses);
console.log('Largest regressions vs v0.8.7:');
for (const r of rows.slice(0, 8)) console.log('\n' + r.w + ': v0.8.7 ' + r.a.presses + ' → new ' + r.b.presses + ' (+' + r.delta + ')\n   v0.8.7: ' + r.a.text + '\n   new:    ' + r.b.text);
const expensive = rows.slice().sort((x, y) => y.b.presses - x.b.presses).slice(0, 5);
console.log('\nMost presses outright under the new default: ' + expensive.map((r) => r.w + ' ' + r.b.presses + ' (v0.8.7 ' + r.a.presses + ')').join(', '));
const deltas = {}; for (const r of rows) deltas[r.delta] = (deltas[r.delta] || 0) + 1;
console.log('Distribution of change (new − v0.8.7): ' + Object.keys(deltas).map(Number).sort((a, b) => b - a).filter((d) => d > 0).map((d) => '+' + d + ': ' + deltas[d]).join(', '));
