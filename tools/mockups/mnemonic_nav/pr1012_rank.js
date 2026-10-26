// Rank PR #1012 letter steps by how far the required route wanders (node pr1012_rank.js [--no-wrap]).
const P = require('./pr1012.js');
const DIR = __dirname + '/';
const N = require(DIR + 'nav.js'), W = require(DIR + 'wordlist.js');
const NO_WRAP = process.argv.includes('--no-wrap');
const AR = { up: '↑', down: '↓', left: '←', right: '→' };
const al = (p) => N.nextAlphabet(W, p);
const ctr = (s) => { const k = P.ROWS[s.y].find((k) => k.id === s.key); return { x: k.x + (k.size - 1) / 2, y: s.y }; };
const isWrap = (st) => { if (st.to.back) return true; const a = ctr(st.from), b = ctr(st.to);
  return st.dir === 'right' ? b.x <= a.x : st.dir === 'left' ? b.x >= a.x : st.dir === 'down' ? b.y <= a.y : b.y >= a.y; };
// Fewest presses, then fewest wraps (Dijkstra on presses*100 + wraps).
function route(start, target, alphabet) {
  const best = new Map([[P.id(start), 0]]), q = [[0, start, []]];
  while (q.length) {
    q.sort((a, b) => a[0] - b[0]);
    const [c, s, path] = q.shift();
    if (!s.back && s.key === target) return path;
    for (const d of ['up', 'down', 'left', 'right']) {
      const n = P.move(s, d, alphabet); if (!n) continue;
      const step = { dir: d, from: s, to: n }; if (NO_WRAP && isWrap(step)) continue; const nc = c + 100 + (isWrap(step) ? 1 : 0);
      if (best.has(P.id(n)) && best.get(P.id(n)) <= nc) continue;
      best.set(P.id(n), nc); q.push([nc, n, path.concat([step])]);
    }
  }
  return null;
}
module.exports = { route, isWrap, ctr };
if (require.main === module) {
  const legs = new Map();
  for (const w of W) for (let i = 1; i < Math.min(4, w.length); i++) { const p = w.slice(0, i), id = p + '|' + w[i]; if (!legs.has(id)) legs.set(id, { p, t: w[i], words: [] }); legs.get(id).words.push(w); }
  const rows = [];
  for (const L of legs.values()) {
    const a = al(L.p); if (a.length < 2) continue;
    const typed = N.KEY_BY_ID[L.p[L.p.length - 1]], start = P.afterLock(P.state(typed.c0, typed.row), a);
    if (start.key === L.t) continue;
    const r = route(start, L.t, a);
    const s = ctr(start), t = { x: N.KEY_BY_ID[L.t].c0, y: N.KEY_BY_ID[L.t].row };
    const direct = Math.abs(t.x - s.x) + Math.abs(t.y - s.y);
    let travel = 0, wraps = 0, away = 0;
    for (const st of r) { const f = ctr(st.from), g = st.to.back ? { x: 0, y: -1 } : ctr(st.to); travel += Math.abs(g.x - f.x) + Math.abs(g.y - f.y); if (isWrap(st)) wraps++;
      const dx = t.x - f.x, dy = t.y - f.y; if ((st.dir === 'right' && dx < 0) || (st.dir === 'left' && dx > 0) || (st.dir === 'down' && dy < 0) || (st.dir === 'up' && dy > 0)) away++; }
    const dx = t.x - s.x, dy = t.y - s.y, obvious = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    const o = P.move(start, obvious, a);
    rows.push({ p: L.p, t: L.t, n: L.words.length, ex: L.words[0], start: start.key, presses: r.length, direct, travel, wraps, away,
      path: start.key + r.map((st) => ' ' + AR[st.dir] + (st.to.back ? 'BACK' : st.to.key) + (isWrap(st) ? '*' : '')).join(''),
      obvious: AR[obvious] + '→' + (o ? (o.back ? 'BACK' : o.key) : 'nothing'), active: a.split('').sort().join('') });
  }
  const score = (r) => (r.travel - r.direct) * 2 + r.away * 3 + r.wraps * 2 + Math.min(r.n, 20) / 4 - (r.presses > 5 ? 10 : 0);
  rows.sort((x, y) => score(y) - score(x));
  for (const r of rows.slice(0, 22)) console.log(score(r).toFixed(1).padStart(5), (r.p + '→' + r.t).padEnd(7), String(r.n).padStart(3) + ' (' + r.ex + ')', '| active', r.active.padEnd(14), '| direct', r.direct, 'presses', r.presses, 'travel', r.travel, '|', r.path, '| obvious', r.obvious);
}
