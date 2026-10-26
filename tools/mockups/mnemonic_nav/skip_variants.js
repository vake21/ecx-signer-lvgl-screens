// Five ways to write "skip inactive letters" on the v0.8.7 keyboard, for the demo
// panels.
//
//   rowFirst  SeedSigner PR #1012 as written (pr1012.js): UP/DOWN go to the nearest row
//             with any active letter, then the horizontally closest letter in it (ties
//             go left).
//   closest   The fix people suggest after seeing rowFirst wander: UP/DOWN go straight
//             to the physically closest active letter above/below, in any row (ties go
//             left). LEFT/RIGHT go to the next active letter in the row as before, or,
//             when the row has no other, to the closest active letter on that side in
//             any row (ties go up). The back button and lock-in are unchanged.
//   android   The fix for closest's overshoot: Android's d-pad focus search (FocusFinder,
//             nav.js 'spatial'). Each arrow goes to the closest active letter in that
//             direction, scoring 13 x (distance along the arrow)^2 + (distance across
//             it)^2, so UP/DOWN prefer the nearer row; LEFT/RIGHT stay in the row when
//             it has an active letter on that side. With nothing on that side,
//             LEFT/RIGHT search again from the opposite edge and UP/DOWN go to the back
//             button, as on v0.8.7.
//   nearestKey  Each arrow goes to the nearest active letter on that side, in any row,
//             counting key steps (rows + columns) rather than pixels. Ties go to the
//             letter more in line with the press, then left (UP/DOWN) or up
//             (LEFT/RIGHT). With nothing on that side, UP/DOWN go to the back button and
//             LEFT/RIGHT search again from the opposite edge of the row.
//   columnFirst  PR #1012 with a straight-line first: UP/DOWN go to the next active
//             letter straight up/down in the tracked column, and only when the column has
//             none that way to rowFirst's nearest row. LEFT/RIGHT as rowFirst, except that
//             when the row has nothing else to select, RIGHT moves down to the next row
//             with an active letter and LEFT up to the previous one, landing on the letter
//             nearest the current column.
//
// node skip_variants.js [rowFirst|closest|android|nearestKey|columnFirst] ranks each
// variant's awkward letter legs.
'use strict';
const P = require('./pr1012.js');
const N = require('./nav.js'), W = require('./wordlist.js');

// Key pitch on the 240x240 screen (nav.js): columns 20 px apart, rows 29 px apart.
const COL_PX = 20, ROW_PX = 29;

// The physically closest active letter on the pressed side, in any row. UP/DOWN measure
// from the tracked column (ties go left), LEFT/RIGHT from the edge of the current key
// (ties go up).
function closestOnSide(s, dir, alphabet) {
  const vertical = dir === 'up' || dir === 'down', cur = P.keyAt(s.x, s.y);
  const lo = vertical ? s.x : cur.x, hi = vertical ? s.x : cur.x + cur.size - 1;
  let best = null, bestDist = null, bestX = null, bestY = null;
  for (let y = 0; y < P.ROWS.length; y++) {
    if ((dir === 'up' && y >= s.y) || (dir === 'down' && y <= s.y)) continue;
    for (const k of P.ROWS[y]) {
      if (!P.usable(k, alphabet)) continue;
      const end = k.x + k.size - 1;
      if ((dir === 'right' && k.x <= hi) || (dir === 'left' && end >= lo)) continue;
      const dx = hi < k.x ? k.x - hi : lo > end ? lo - end : 0;
      const d = Math.hypot(dx * COL_PX, (y - s.y) * ROW_PX);
      const tie = best !== null && Math.abs(d - bestDist) < 1e-9;
      if (best === null || d < bestDist - 1e-9 || (tie && (vertical ? k.x < bestX : y < bestY))) {
        best = P.state(k.x, y); bestDist = d; bestX = k.x; bestY = y;
      }
    }
  }
  return best;
}

// The nearest active letter on the pressed side of the key span lo..hi in row y, in any
// row, by key steps; ties: more in line with the press, then left (UP/DOWN) or up
// (LEFT/RIGHT).
function nearestKeyOnSide(lo, hi, y, dir, alphabet) {
  const vertical = dir === 'up' || dir === 'down';
  let best = null, bestScore = null;
  for (let ky = 0; ky < P.ROWS.length; ky++) {
    if ((dir === 'up' && ky >= y) || (dir === 'down' && ky <= y)) continue;
    for (const k of P.ROWS[ky]) {
      if (!P.usable(k, alphabet)) continue;
      const end = k.x + k.size - 1;
      if ((dir === 'right' && k.x <= hi) || (dir === 'left' && end >= lo)) continue;
      const dx = hi < k.x ? k.x - hi : lo > end ? lo - end : 0, dy = Math.abs(ky - y);
      const score = [dx + dy, vertical ? dx : dy, vertical ? k.x : ky];
      if (best === null || compare(score, bestScore) < 0) {
        best = P.state(k.x, ky); bestScore = score;
      }
    }
  }
  return best;
}
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const RULES = {
  rowFirst: P.move,
  closest(s, dir, alphabet) {
    if (s.back) return P.move(s, dir, alphabet);
    if (dir === 'left' || dir === 'right') {
      const alone = !P.ROWS[s.y].some((k) => k.id !== s.key && P.usable(k, alphabet));
      return alone ? closestOnSide(s, dir, alphabet) : P.move(s, dir, alphabet);
    }
    return closestOnSide(s, dir, alphabet) || Object.assign({}, s, { back: true });
  },
  android(s, dir, alphabet) {
    if (s.back) return P.move(s, dir, alphabet);
    const r = N.move('spatial', N.initialState(s.key), dir, alphabet);
    if (!r.moved) return dir === 'down' ? Object.assign({}, s, { back: true }) : null;
    if (r.state.back) return Object.assign({}, s, { back: true });
    const k = N.KEY_BY_ID[r.state.key];
    return P.state(k.c0, k.row);
  },
  columnFirst(s, dir, alphabet) {
    if (s.back) return P.move(s, dir, alphabet);
    if (dir === 'left' || dir === 'right') {
      const n = P.move(s, dir, alphabet);
      if (n) return n;
      // Nothing else to select in the row: RIGHT moves on to the next row, LEFT back.
      const step = dir === 'right' ? 1 : -1;
      for (let y = s.y + step; y >= 0 && y < P.ROWS.length; y += step) {
        const k = P.nearestUsable(y, s.x, alphabet);
        if (k) return P.state(k.x, y);
      }
      return null;
    }
    const step = dir === 'up' ? -1 : 1;
    for (let y = s.y + step; y >= 0 && y < P.ROWS.length; y += step) {
      const k = P.keyAt(s.x, y);
      if (P.usable(k, alphabet)) return P.state(k.x, y);
    }
    return P.move(s, dir, alphabet);
  },
  nearestKey(s, dir, alphabet) {
    if (s.back) return P.move(s, dir, alphabet);
    const cur = P.keyAt(s.x, s.y), lo = cur.x, hi = cur.x + cur.size - 1;
    const n = nearestKeyOnSide(lo, hi, s.y, dir, alphabet);
    if (n || dir === 'up' || dir === 'down') return n || Object.assign({}, s, { back: true });
    // Nothing on that side: search again from just past the opposite edge of the row.
    const edge = dir === 'right' ? -1 : 6;
    const w = nearestKeyOnSide(edge, edge, s.y, dir, alphabet);
    return w && w.key !== s.key ? w : null;
  },
};

const AR = { up: '↑', down: '↓', left: '←', right: '→' };
const keyOf = (id) => N.KEY_BY_ID[id];
const ctr = (s) => { const k = P.ROWS[s.y].find((k) => k.id === s.key); return { x: k.x + (k.size - 1) / 2, y: s.y }; };
const isWrap = (st) => {
  if (st.to.back) return true;
  const a = ctr(st.from), b = ctr(st.to);
  return st.dir === 'right' ? b.x <= a.x : st.dir === 'left' ? b.x >= a.x : st.dir === 'down' ? b.y <= a.y : b.y >= a.y;
};

// Fewest presses with no wraparound (many users never discover it), then fewest
// sideways-landing vertical presses.
function route(rule, start, target, alphabet, allowWrap) {
  const move = RULES[rule];
  const best = new Map([[P.id(start), 0]]), q = [[0, start, []]];
  while (q.length) {
    q.sort((a, b) => a[0] - b[0]);
    const [c, s, path] = q.shift();
    if (!s.back && s.key === target) return path;
    for (const d of ['up', 'down', 'left', 'right']) {
      const n = move(s, d, alphabet); if (!n) continue;
      const step = { dir: d, from: s, to: n };
      if (!allowWrap && isWrap(step)) continue;
      const nc = c + 100 + (isWrap(step) ? 10 : 0) + (n.back ? 0 : Math.abs(ctr(n).x - ctr(s).x) * ((d === 'up' || d === 'down') ? 1 : 0));
      if (best.has(P.id(n)) && best.get(P.id(n)) <= nc) continue;
      best.set(P.id(n), nc); q.push([nc, n, path.concat([step])]);
    }
  }
  return null;
}

// A user who presses an arrow toward the target, looks, and repeats. `rows` fixes the
// row first, `cols` the column first. Lost on a revisit or when no toward-arrow moves.
function intuitive(rule, start, target, alphabet, habit) {
  const move = RULES[rule], t = keyOf(target);
  const steps = [], seen = new Set([P.id(start)]);
  let s = start;
  while (!(!s.back && s.key === target)) {
    if (steps.length > 20) return { steps, lost: 'too long' };
    let dirs;
    if (s.back) dirs = ['down'];
    else {
      const c = ctr(s), dy = t.row - c.y, dx = t.c0 - c.x;
      const v = dy > 0 ? 'down' : dy < 0 ? 'up' : null, h = dx > 0 ? 'right' : dx < 0 ? 'left' : null;
      dirs = (habit === 'rows' ? [v, h] : [h, v]).filter(Boolean);
    }
    let taken = null;
    for (const d of dirs) { const n = move(s, d, alphabet); if (n) { taken = { dir: d, from: s, to: n }; break; } }
    if (!taken) return { steps, lost: 'stuck' };
    steps.push(taken); s = taken.to;
    if (seen.has(P.id(s))) return { steps, lost: 'loop' };
    seen.add(P.id(s));
  }
  return { steps, lost: null };
}

const fmt = (start, r) => start.key + r.map((st) => ' ' + AR[st.dir] + (st.to.back ? 'BACK' : st.to.key) + (isWrap(st) ? '*' : '')).join('');

// Every letter leg in the wordlist: the typed prefix, the next letter, and its words.
function legs() {
  const out = new Map();
  for (const w of W) for (let i = 1; i < Math.min(4, w.length); i++) {
    const p = w.slice(0, i), id = p + '|' + w[i];
    if (!out.has(id)) out.set(id, { p, t: w[i], words: [] });
    out.get(id).words.push(w);
  }
  return [...out.values()];
}

function startState(prefix, alphabet) {
  const typed = keyOf(prefix[prefix.length - 1]);
  return P.afterLock(P.state(typed.c0, typed.row), alphabet);
}

module.exports = { RULES, route, intuitive, fmt, legs, startState, isWrap, ctr, AR };

if (require.main === module) {
  const rule = process.argv[2] || 'closest';
  const rows = [];
  let lostWords = 0;
  const lostSet = new Set();
  for (const L of legs()) {
    const a = N.nextAlphabet(W, L.p); if (a.length < 2) continue;
    const s = startState(L.p, a); if (s.key === L.t) continue;
    const r = route(rule, s, L.t, a, false) || route(rule, s, L.t, a, true);
    if (!r) continue;
    const other = rule === 'rowFirst' ? 'closest' : 'rowFirst';
    const ro = route(other, s, L.t, a, false) || route(other, s, L.t, a, true) || [];
    const t = keyOf(L.t), c = ctr(s);
    const direct = Math.abs(t.c0 - c.x) + Math.abs(t.row - c.y);
    const iu = { rows: intuitive(rule, s, L.t, a, 'rows'), cols: intuitive(rule, s, L.t, a, 'cols') };
    if (iu.rows.lost || iu.cols.lost) L.words.forEach((w) => lostSet.add(w));
    rows.push({ p: L.p, t: L.t, n: L.words.length, ex: L.words.slice(0, 3).join(','), start: s.key, presses: r.length, other: ro.length || Infinity, direct,
      path: fmt(s, r), otherPath: ro.length ? fmt(s, ro) : 'unreachable', rowsUser: fmt(s, iu.rows.steps) + (iu.rows.lost ? ' LOST:' + iu.rows.lost : ''),
      colsUser: fmt(s, iu.cols.steps) + (iu.cols.lost ? ' LOST:' + iu.cols.lost : ''), active: a.split('').sort().join('') });
  }
  console.log(rule, 'words with a letter where a rows-first or cols-first user gets lost:', lostSet.size);
  const score = (r) => (r.presses - r.direct) * 3 + Math.max(-10, r.presses - r.other) * 2 + Math.min(r.n, 20) / 5;
  rows.sort((x, y) => score(y) - score(x));
  for (const r of rows.slice(0, 30)) console.log(score(r).toFixed(1).padStart(5), (r.p + '→' + r.t).padEnd(7), String(r.n).padStart(3), r.ex.padEnd(24), '|', r.active.padEnd(12),
    '| direct', r.direct, rule, r.presses, ':', r.path.padEnd(22), '| other', r.other, ':', r.otherPath.padEnd(20), '| rowsU', r.rowsUser, '| colsU', r.colsUser);
}
