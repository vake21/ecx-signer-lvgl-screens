// SeedSigner PR #1012 ("Skip inactive letters on seed entry when navigating") on top of the
// v0.8.7 keyboard, ported from its keyboard.py diff. state = { x, y, back } where x is the
// keyboard's selected_key["x"] (index_x of the selected key).
const DIR = __dirname + '/';
const N = require(DIR + 'nav.js');
const ROWS = [0, 1, 2, 3].map((r) => N.KEYS.slice(r * 6, r * 6 + 6).map((k) => ({ id: k.id, x: k.c0, size: 1 })))
  .concat([[{ id: 'y', x: 0, size: 1 }, { id: 'z', x: 1, size: 1 }, { id: 'DEL', x: 2, size: 2 }]]);
const keyAt = (x, y) => ROWS[y].find((k) => x >= k.x && x < k.x + k.size) || null;
const usable = (k, alphabet) => k && (k.id === 'DEL' || alphabet.includes(k.id));
function nearestUsable(row, preferX, alphabet) {           // _nearest_usable_key_in_row
  let best = null, bestDist = null;
  for (const k of ROWS[row]) {
    if (!usable(k, alphabet)) continue;
    const end = k.x + k.size - 1;
    const d = preferX < k.x ? k.x - preferX : preferX > end ? preferX - end : 0;
    if (best === null || d < bestDist) { best = k; bestDist = d; if (d === 0) break; }
  }
  return best;
}
const state = (x, y, back) => ({ x, y, back: !!back, key: keyAt(x, y).id });
function move(s, dir, alphabet) {
  if (s.back) {                                            // top nav: DOWN = ENTER_TOP, UP = ENTER_BOTTOM
    if (dir !== 'up' && dir !== 'down') return null;
    const order = dir === 'down' ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0];
    for (const y of order) { const k = nearestUsable(y, s.x, alphabet); if (k) return state(k.x, y); }
    return null;
  }
  if (dir === 'left' || dir === 'right') {                 // _move_horizontal, WRAP_LEFT/RIGHT on
    const row = ROWS[s.y], n = row.length, step = dir === 'right' ? 1 : -1;
    const cur = row.indexOf(keyAt(s.x, s.y));
    for (let k = 1; k <= n; k++) {
      const i = (((cur + step * k) % n) + n) % n;
      if (usable(row[i], alphabet) && i !== cur) return state(row[i].x, s.y);
      if (i === cur) break;
    }
    return null;
  }
  const rows = dir === 'up' ? [...Array(s.y).keys()].reverse() : [...Array(4 - s.y).keys()].map((i) => s.y + 1 + i);
  for (const y of rows) { const k = nearestUsable(y, s.x, alphabet); if (k) return state(k.x, y); }
  return Object.assign({}, s, { back: true });             // EXIT_TOP / EXIT_BOTTOM: the top nav
}
// After a lock-in (screen code, unchanged from v0.8.7): the cursor stays; a lone letter is selected.
function afterLock(s, alphabet) {
  if (alphabet.length !== 1) return s;
  const k = N.KEY_BY_ID[alphabet]; return state(k.c0, k.row);
}
const id = (s) => s.x + ',' + s.y + (s.back ? '^' : '');
function shortest(start, target, alphabet) {
  const q = [[start, []]], seen = new Set([id(start)]);
  for (let h = 0; h < q.length; h++) {
    const [s, path] = q[h];
    if (!s.back && s.key === target) return path;
    for (const d of ['up', 'down', 'left', 'right']) {
      const n = move(s, d, alphabet); if (!n || seen.has(id(n))) continue;
      seen.add(id(n)); q.push([n, path.concat([{ dir: d, from: s, to: n }])]);
    }
  }
  return null;
}
module.exports = { ROWS, keyAt, usable, nearestUsable, move, afterLock, shortest, state, id };
