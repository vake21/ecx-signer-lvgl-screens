#!/usr/bin/env node
// Released v0.8.7 vs the unreleased LVGL port vs the mockup's default configuration,
// over all 2048 BIP-39 words, counting every press of a whole word (arrows, ENTER,
// KEY1/2/3).
//
//   node compare_default.js              # accept only once the word is first in the list
//   node compare_default.js --reach 6    # accept once it is visible (top + 5 below at 240x240)
//   node compare_default.js --skip       # adds skip_variants.js's skip rules
//
// v087     the released keyboard (seedsigner 0.8.7: gui/keyboard.py + SeedMnemonicEntryScreen):
//          full grid, dimmed keys reachable; LEFT/RIGHT wrap within the row; UP past the
//          top row or DOWN past the bottom (or into an empty spot) goes to the back
//          button, and from there DOWN/UP re-enter at the top/bottom row; after a lock-in
//          the cursor stays on the typed letter; a letter is previewed only once the
//          joystick moves onto it; the candidate list shows from the first letter.
// lvgl     this repo's current LVGL port (unreleased): the same, except LEFT/RIGHT continue
//          onto the next row (lv_buttonmatrix order), DOWN past the bottom does nothing,
//          and the candidate list waits for two letters.
// default  packed rows (each row keeps its active letters, slid left; rows stay in
//          place); LEFT/RIGHT wrap within the row, UP/DOWN wrap through the back
//          button; after a lock-in the cursor goes to the active letter nearest on screen
//          to where it was (ties: fewer expected presses, then most likely), except that
//          a typed letter that can repeat stays; the entry box always previews the letter
//          under the cursor.
// best     the same, but placing the cursor on the letter with the fewest expected
//          presses to the next letter (ties: most likely); the previous default.
// With --skip, the skip-inactive rules of skip_variants.js (PR #1012, closest letter,
// Android's focus rule, nearest by key steps, column first) on the v0.8.7 keyboard, once
// as v0.8.7 otherwise behaves and once with the default's extras (nearest-letter
// placement, preview after a lock-in, list from two letters), to separate the layout from
// the extras.
//
// Players per word:
//   intuitive  heads for each letter the obvious way (--habit: by default the axis with
//              more distance left first, never pressing into a wrap it can see coming,
//              such as RIGHT at the end of a short row) and accepts from the candidate
//              list as soon as the word shows within the top LIST_REACH entries (KEY3 to it,
//              then KEY2). Default 1: people keep typing until the word is first. A loop or dead end is counted, then the letter is finished by
//              the shortest route.
//   best       the fewest presses possible (BFS over letters typed x cursor state).

'use strict';

const Nav = require('./nav.js');
const WORDS = require('./wordlist.js');
const DEL = Nav.DEL;
// Accept from the list once the word is within the top LIST_REACH entries (--reach N).
const reachArg = process.argv.indexOf('--reach');
const LIST_REACH = reachArg !== -1 ? Number(process.argv[reachArg + 1]) : 1;
// How the user heads for each letter (--habit): 'sensible' (default) presses toward the
// letter on the axis with more distance left, but never into a wrap it can see coming;
// 'rows' goes to the letter's row first, then along it; 'greedy' is 'sensible' without
// the wrap check (the literal model the earlier numbers used).
const habitArg = process.argv.indexOf('--habit');
const HABIT = habitArg !== -1 ? process.argv[habitArg + 1] : 'sensible';
if (['sensible', 'rows', 'greedy'].indexOf(HABIT) === -1) throw new Error('--habit must be sensible, rows or greedy');

// --- Word statistics ------------------------------------------------------------------

const countCache = new Map();
function nextCounts(prefix) {
    if (!countCache.has(prefix)) {
        const counts = {};
        for (const w of WORDS) if (w.length > prefix.length && w.startsWith(prefix)) counts[w[prefix.length]] = (counts[w[prefix.length]] || 0) + 1;
        countCache.set(prefix, counts);
    }
    return countCache.get(prefix);
}
// The screen treats the first letter as unconstrained.
const alphabetFor = (prefix) => (prefix ? Object.keys(nextCounts(prefix)).sort().join('') : Nav.LETTERS);
// Position of `word` in the candidate list for `prefix` (-1: absent or list not shown).
const matchCache = new Map();
function listIndex(prefix, word, minLetters) {
    const id = prefix + '|' + word + '|' + minLetters;
    if (!matchCache.has(id)) matchCache.set(id, prefix.length >= minLetters ? Nav.matchingWords(WORDS, prefix).indexOf(word) : -1);
    return matchCache.get(id);
}

// --- v0.8.7: the released keyboard ---------------------------------------------------------
// state = { x, y, key, back }; x is the column the keyboard tracks (DEL covers x 2-3).
function v087KeyAt(x, y) {
    if (y < 4) return x >= 0 && x < 6 ? Nav.KEYS[y * 6 + x] : null;
    return x === 0 ? Nav.KEY_BY_ID.y : x === 1 ? Nav.KEY_BY_ID.z : (x === 2 || x === 3) ? Nav.KEY_BY_ID[DEL] : null;
}
const v087State = (x, y, back) => ({ x, y, back, key: v087KeyAt(x, y).id });
function v087Move(s, dir) {
    if (s.back) {
        if (dir === 'down') return v087State(s.x, 0, false);                       // ENTER_TOP
        if (dir === 'up') { let y = 4; while (!v087KeyAt(s.x, y)) y--; return v087State(s.x, y, false); }   // ENTER_BOTTOM
        return null;
    }
    const key = v087KeyAt(s.x, s.y);
    if (dir === 'right') {
        const x = key.c1 + 1;
        return v087KeyAt(x, s.y) ? v087State(x, s.y, false) : v087State(0, s.y, false);   // WRAP_RIGHT
    }
    if (dir === 'left') {
        if (key.c0 - 1 >= 0) return v087State(key.c0 - 1, s.y, false);
        const row = Nav.KEYS.filter((k) => k.row === s.y);
        return v087State(row[row.length - 1].c0, s.y, false);                     // WRAP_LEFT
    }
    const step = dir === 'down' ? 1 : -1;
    for (let y = s.y + step; ; y += step) {
        if (y < 0 || y > 4) return Object.assign({}, s, { back: true });          // EXIT_TOP / EXIT_BOTTOM
        if (v087KeyAt(s.x, y)) return v087State(s.x, y, false);
    }
}

// --- Default configuration: packed rows ------------------------------------------------

// Screen geometry from index.html (240x240 keyboard area; keys grow as rows shorten),
// so "nearest" is measured exactly as the page measures it.
const AREA = { x: 8, y: 88, w: 120, h: 144 }, GAP = 2, GROW_MAX = 40;

const layoutCache = new Map();
function packedLayout(alphabet) {
    if (layoutCache.has(alphabet)) return layoutCache.get(alphabet);
    const lines = [0, 1, 2, 3, 4].map((r) => Nav.KEYS.filter((k) => k.id !== DEL && k.row === r && alphabet.includes(k.id)));
    const cols = Math.max(lines[4].length + 2, ...lines.slice(0, 4).map((line) => line.length));
    const keyW = Math.min(GROW_MAX, (AREA.w - (cols - 1) * GAP) / cols), keyH = Math.min(GROW_MAX, (AREA.h - 4 * GAP) / 5);
    const place = (id, row, navRow, col, span) => ({ id, row, navRow, col, span,
        x: AREA.x + col * (keyW + GAP), y: AREA.y + row * (keyH + GAP), w: span * keyW + (span - 1) * GAP, h: keyH });
    const keys = {};
    let navRow = 0;
    for (let r = 0; r < 5; r++) {
        if (!lines[r].length && r < 4) continue;
        lines[r].forEach((k, i) => (keys[k.id] = place(k.id, r, navRow, i, 1)));
        if (r === 4) keys[DEL] = place(DEL, r, navRow, lines[r].length, 2);
        navRow++;
    }
    const list = Object.values(keys).sort((a, b) => a.navRow - b.navRow || a.col - b.col);
    const rows = [];
    for (const k of list) (rows[k.navRow] = rows[k.navRow] || []).push(k.id);
    const layout = { keys, rows };
    layoutCache.set(alphabet, layout);
    return layout;
}

function nearestInRow(layout, row, center) {
    let best = null, bestDistance = Infinity;
    for (const id of layout.rows[row]) {
        const k = layout.keys[id], d = Math.abs(k.col + k.span / 2 - center);
        if (d < bestDistance - 1e-9) { best = id; bestDistance = d; }
    }
    return best;
}

// state = { key, back }; returns the new state or null (no move).
function packedMove(layout, s, dir) {
    if (s.back) {
        if (dir !== 'up' && dir !== 'down') return null;
        const k = layout.keys[s.key];
        return { key: nearestInRow(layout, dir === 'down' ? 0 : layout.rows.length - 1, k.col + k.span / 2), back: false };
    }
    const cur = layout.keys[s.key];
    if (dir === 'left' || dir === 'right') {
        const row = layout.rows[cur.navRow];
        const i = row.indexOf(s.key) + (dir === 'right' ? 1 : -1);
        if (i >= 0 && i < row.length) return { key: row[i], back: false };
        return row.length > 1 ? { key: row[(i + row.length) % row.length], back: false } : null;
    }
    const r = cur.navRow + (dir === 'down' ? 1 : -1);
    if (r < 0 || r >= layout.rows.length) return { key: s.key, back: true };
    return { key: nearestInRow(layout, r, cur.col + cur.span / 2), back: false };
}

const DIRS = ['up', 'down', 'left', 'right'];
const sid = (s) => s.key + (s.back ? '^' : '');

function packedDistances(layout, from) {
    const dist = { [from]: 0 }, seen = new Set([from]), queue = [[{ key: from, back: false }, 0]];
    for (let h = 0; h < queue.length; h++) {
        const [s, d] = queue[h];
        for (const dir of DIRS) {
            const n = packedMove(layout, s, dir);
            if (!n || seen.has(sid(n))) continue;
            seen.add(sid(n));
            if (!n.back && dist[n.key] === undefined) dist[n.key] = d + 1;
            queue.push([n, d + 1]);
        }
    }
    return dist;
}

// Every possible next letter as a cursor spot, best first: fewest expected presses to
// the next letter (a word-weighted sum), then most likely, then alphabetical.
const scoreCache = new Map();
function scoredPlacements(prefix) {
    if (scoreCache.has(prefix)) return scoreCache.get(prefix);
    const counts = nextCounts(prefix), layout = packedLayout(alphabetFor(prefix));
    const scored = Object.keys(counts).map((c) => {
        const d = packedDistances(layout, c);
        let cost = 0;
        for (const [l, n] of Object.entries(counts)) cost += n * (d[l] === undefined ? 99 : d[l]);
        return { letter: c, likely: counts[c], cost };
    }).sort((a, b) => a.cost - b.cost || b.likely - a.likely || (a.letter < b.letter ? -1 : 1));
    scoreCache.set(prefix, scored);
    return scored;
}

// Where the cursor lands after locking in the last letter of `prefix`, for a policy.
function packedPlacement(policy, prefix, typed) {
    const alphabet = alphabetFor(prefix);
    if (alphabet.length === 1) return alphabet;
    if (typed && alphabet.includes(typed)) return typed;   // a letter that can repeat stays (apple)
    const scored = scoredPlacements(prefix);
    if (policy === 'best') return scored[0].letter;
    // Nearest on screen to where the typed key was (in the layout before the lock-in).
    const from = packedLayout(alphabetFor(prefix.slice(0, -1))).keys[typed];
    const layout = packedLayout(alphabet);
    const cx = from.x + from.w / 2, cy = from.y + from.h / 2;
    const distance = (l) => Math.hypot(layout.keys[l].x + layout.keys[l].w / 2 - cx, layout.keys[l].y + layout.keys[l].h / 2 - cy);
    const nearest = Math.min(...alphabet.split('').map(distance));
    return scored.find((s) => distance(s.letter) - nearest < 1e-6).letter;
}

// --- The two configurations behind one interface -----------------------------------------

const CONFIGS = {
    v087: {
        start: () => v087State(0, 0, false),
        move: (prefix, s, dir) => v087Move(s, dir),
        afterLock: (prefix, typedState) => {
            const alphabet = alphabetFor(prefix);
            if (alphabet.length !== 1) return typedState;                          // the cursor stays
            const k = Nav.KEY_BY_ID[alphabet];
            return v087State(k.c0, k.row, false);                                  // lone letter: selected
        },
        previewAfterLock: false,
        listMin: 1,
        position: (prefix, s) => (s.back ? { row: -1, c0: 0, c1: 0 } : Nav.KEY_BY_ID[s.key]),
        id: (s) => s.x + ',' + s.y + (s.back ? '^' : ''),
    },
    lvgl: {
        start: () => Nav.initialState('a'),
        move: (prefix, s, dir) => { const r = Nav.move('free', s, dir, alphabetFor(prefix), {}); return r.moved ? r.state : null; },
        afterLock: (prefix, typedState) => Nav.afterAlphabetChange(typedState, alphabetFor(prefix), {}),
        previewAfterLock: false,
        listMin: 2,
        position: (prefix, s) => Nav.position(s),
        id: (s) => Nav.stateId(s),
    },
};
for (const policy of ['nearest', 'best']) {
    CONFIGS[policy === 'nearest' ? 'default' : 'best'] = {
        start: () => ({ key: 'a', back: false }),
        move: (prefix, s, dir) => packedMove(packedLayout(alphabetFor(prefix)), s, dir),
        afterLock: (prefix, typedState) => ({ key: packedPlacement(policy, prefix, typedState.key), back: false }),
        previewAfterLock: true,
        listMin: 2,
        position: (prefix, s) => {
            if (s.back) return { row: -1, c0: 0, c1: 0 };
            const k = packedLayout(alphabetFor(prefix)).keys[s.key];
            return { row: k.navRow, c0: k.col, c1: k.col + k.span - 1 };
        },
        id: sid,
    };
}

// --- With --skip: skip-inactive rules on the v0.8.7 keyboard ---------------------------

const SKIP = process.argv.includes('--skip');
const SKIP_RULES = [['rowFirst', 'PR #1012'], ['closest', 'closest'], ['android', 'Android'], ['nearestKey', 'nearest key'], ['columnFirst', 'column 1st']];
if (SKIP) {
    const Skip = require('./skip_variants.js'), PR = require('./pr1012.js');
    // The default's placement on the full grid: the active letter nearest on screen to
    // the typed key (ties: fewer expected presses under the rule, then most likely); a
    // letter that can repeat stays.
    const skipPlacement = (rule, prefix, typedState) => {
        const alphabet = alphabetFor(prefix), counts = nextCounts(prefix);
        const at = (l) => { const k = Nav.KEY_BY_ID[l]; return PR.state(k.c0, k.row); };
        if (alphabet.length === 1) return at(alphabet);
        if (alphabet.includes(typedState.key)) return typedState;
        const typed = Nav.KEY_BY_ID[typedState.key];
        const distance = (l) => { const k = Nav.KEY_BY_ID[l]; return Math.hypot((k.c0 - typed.c0) * 20, (k.row - typed.row) * 29); };
        const expected = (l) => {
            let cost = 0;
            for (const [t, n] of Object.entries(counts)) if (t !== l) { const r = Skip.route(rule, at(l), t, alphabet, true); cost += n * (r ? r.length : 99); }
            return cost;
        };
        const nearest = Math.min(...alphabet.split('').map(distance));
        const ties = alphabet.split('').filter((l) => distance(l) - nearest < 1e-6);
        ties.sort((a, b) => expected(a) - expected(b) || counts[b] - counts[a]);
        return at(ties[0]);
    };
    for (const [rule] of SKIP_RULES) {
        CONFIGS[rule] = Object.assign({}, CONFIGS.v087, { move: (prefix, s, dir) => Skip.RULES[rule](s, dir, alphabetFor(prefix)) });
        CONFIGS[rule + '+'] = Object.assign({}, CONFIGS[rule], {
            afterLock: (prefix, typedState) => skipPlacement(rule, prefix, typedState), previewAfterLock: true, listMin: 2 });
    }
}

// Greedy toward-the-target arrows for a position (larger remaining distance first).
// The arrows toward the target, in the order the user's habit tries them: the axis with
// the larger remaining distance first (ties: across), or the target's row first.
function toward(pos, target) {
    const dr = target.row - pos.row;
    const dc = target.c0 > pos.c1 ? target.c0 - pos.c1 : target.c1 < pos.c0 ? target.c1 - pos.c0 : 0;
    const h = dc > 0 ? 'right' : dc < 0 ? 'left' : null, v = dr > 0 ? 'down' : dr < 0 ? 'up' : null;
    const acrossFirst = HABIT === 'rows' ? !v : Math.abs(dc) >= Math.abs(dr);
    return (acrossFirst ? [h, v] : [v, h]).filter(Boolean);
}

// A press the user can see will wrap (RIGHT at the end of a row, DOWN off the bottom):
// it does not move the cursor in the pressed direction within the grid.
function visiblyWraps(cfg, prefix, from, to, dir) {
    if (to.back) return true;
    const a = cfg.position(prefix, from), b = cfg.position(prefix, to);
    if (dir === 'right') return !(b.row === a.row && b.c0 > a.c0);
    if (dir === 'left') return !(b.row === a.row && b.c1 < a.c1);
    return dir === 'down' ? b.row <= a.row : b.row >= a.row;
}

function shortestTo(cfg, prefix, start, letter) {
    const queue = [[start, 0]], seen = new Set([cfg.id(start)]);
    for (let h = 0; h < queue.length; h++) {
        const [s, d] = queue[h];
        if (!s.back && s.key === letter) return { state: s, presses: d };
        for (const dir of DIRS) {
            const n = cfg.move(prefix, s, dir);
            if (!n || seen.has(cfg.id(n))) continue;
            seen.add(cfg.id(n));
            queue.push([n, d + 1]);
        }
    }
    return null;
}

// The intuitive player: returns { presses, lost, zeroMoveLetters, acceptedWithoutMoving }.
function intuitive(cfgName, word) {
    const cfg = CONFIGS[cfgName];
    let state = cfg.start(), locked = '', presses = 0, lost = 0, zeroMove = 0, previewOn = false;
    const tryAccept = (preview) => {
        const index = listIndex(locked + preview, word, cfg.listMin);
        if (index >= 0 && index < LIST_REACH) { presses += index + 1; return true; }
        return false;
    };
    const alphabetActive = (key) => key !== DEL && alphabetFor(locked).includes(key);
    for (;;) {
        const letter = word[locked.length];
        // What the list shows before any move this letter.
        const preview = previewOn && !state.back && alphabetActive(state.key) ? state.key : '';
        if (tryAccept(preview)) return { presses, lost, zeroMove, acceptedWithoutMoving: true };
        if (!state.back && state.key === letter) zeroMove++;
        // Head for the letter.
        const target = cfg.position(locked, { key: letter, back: false });
        const seen = new Set([cfg.id(state)]);
        let failed = false;
        while (state.back || state.key !== letter) {
            let next = null;
            for (const dir of state.back ? ['down'] : toward(cfg.position(locked, state), target)) {
                const candidate = cfg.move(locked, state, dir);
                // Only the literal 'greedy' habit presses into a wrap it can see coming.
                if (candidate && (HABIT === 'greedy' || state.back || !visiblyWraps(cfg, locked, state, candidate, dir))) { next = candidate; break; }
            }
            if (!next || seen.has(cfg.id(next))) { failed = true; break; }
            seen.add(cfg.id(next));
            state = next;
            presses++;
        }
        if (failed) {
            lost++;
            const rescue = shortestTo(cfg, locked, state, letter);
            if (!rescue) return { stranded: true };      // no way to the letter from here
            presses += rescue.presses;
            state = rescue.state;
        }
        // Landing on the letter previews it (both configurations).
        if (tryAccept(letter)) return { presses, lost, zeroMove, acceptedWithoutMoving: false };
        presses++;                       // ENTER
        locked += letter;
        if (locked === word) return { presses: presses + 1, lost, zeroMove, acceptedWithoutMoving: false };   // KEY2 on the exact word
        state = cfg.afterLock(locked, state);
        previewOn = cfg.previewAfterLock;
    }
}

// Fewest presses possible: BFS over (letters typed, cursor state, preview shown?).
function best(cfgName, word) {
    const cfg = CONFIGS[cfgName];
    const start = { locked: 0, state: cfg.start(), previewOn: false, cost: 0 };
    const queue = [start], seen = new Set();
    let bestCost = Infinity;
    for (let h = 0; h < queue.length; h++) {
        const { locked, state, previewOn, cost } = queue[h];
        if (cost + 1 >= bestCost) break;
        const id = locked + '|' + cfg.id(state) + '|' + previewOn;
        if (seen.has(id)) continue;
        seen.add(id);
        const prefix = word.slice(0, locked);
        const onKey = !state.back && state.key !== DEL && alphabetFor(prefix).includes(state.key);
        const preview = previewOn && onKey ? state.key : '';
        const index = listIndex(prefix + preview, word, cfg.listMin);
        if (index >= 0) bestCost = Math.min(bestCost, cost + index + 1);
        if (!state.back && state.key === word[locked]) {
            const nextPrefix = word.slice(0, locked + 1);
            if (nextPrefix === word) bestCost = Math.min(bestCost, cost + 2);
            else queue.push({ locked: locked + 1, state: cfg.afterLock(nextPrefix, state), previewOn: cfg.previewAfterLock, cost: cost + 1 });
        }
        for (const dir of DIRS) {
            const n = cfg.move(prefix, state, dir);
            if (n) queue.push({ locked, state: n, previewOn: true, cost: cost + 1 });
        }
    }
    return bestCost;
}

// --- Run ------------------------------------------------------------------------------------

const COLUMNS = SKIP
    ? [['v087', 'v0.8.7']].concat(SKIP_RULES, SKIP_RULES.map(([rule, label]) => [rule + '+', label + '+']), [['default', 'packed rows']])
    : [['v087', 'v0.8.7'], ['lvgl', 'LVGL port'], ['default', 'new default'], ['best', 'fewest-moves']];
const results = {};
for (const [name] of COLUMNS) {
    let presses = 0, bestPresses = 0, lostWords = 0, lostLetters = 0, zeroMove = 0, noMoveAccepts = 0, stranded = 0;
    const perWord = [];
    for (const word of WORDS) {
        const r = intuitive(name, word);
        // Averages cover the words the user can finish.
        if (r.stranded) { stranded++; perWord.push({ word, presses: NaN, best: NaN }); continue; }
        const b = best(name, word);
        presses += r.presses; bestPresses += b;
        lostLetters += r.lost; if (r.lost) lostWords++;
        zeroMove += r.zeroMove; if (r.acceptedWithoutMoving) noMoveAccepts++;
        perWord.push({ word, presses: r.presses, best: b });
    }
    const finished = WORDS.length - stranded;
    results[name] = { presses: presses / finished, best: bestPresses / finished, lostWords, lostLetters, zeroMove, noMoveAccepts, stranded, perWord };
}

const cell = (v, digits) => (typeof v === 'number' ? v.toFixed(digits) : String(v)).padStart(13);
console.log('Whole-word presses (arrows + ENTER + KEY1/2/3), all 2048 words; habit ' + HABIT + '; list accepted within the top ' + LIST_REACH);
console.log(''.padEnd(32) + COLUMNS.map(([, label]) => label.padStart(13)).join(''));
const row = (label, fn, digits) => console.log(label.padEnd(32) + COLUMNS.map(([n]) => cell(fn(results[n]), digits)).join(''));
row('typical user, presses/word', (r) => r.presses, 2);
row('fewest possible, presses/word', (r) => r.best, 2);
row('24-word seed, typical user', (r) => 24 * r.presses, 0);
row('words with a wrap loop', (r) => r.lostWords);
row('cursor already on next letter', (r) => r.zeroMove);
row('done with no arrow after lock-in', (r) => r.noMoveAccepts);
if (COLUMNS.some(([n]) => results[n].stranded)) row('words stranded (not averaged)', (r) => r.stranded);
for (const [name, label] of COLUMNS.slice(1)) {
    let better = 0, worse = 0, same = 0;
    const deltas = [];
    for (let i = 0; i < WORDS.length; i++) {
        const delta = results[name].perWord[i].presses - results.v087.perWord[i].presses;
        if (Number.isNaN(delta)) continue;                  // stranded under this configuration
        if (delta < 0) better++; else if (delta > 0) worse++; else same++;
        deltas.push({ word: WORDS[i], base: results.v087.perWord[i].presses, other: results[name].perWord[i].presses, delta });
    }
    deltas.sort((a, b) => b.delta - a.delta);
    console.log(label + ' vs v0.8.7: fewer presses ' + better + ', same ' + same + ', more ' + worse
        + ' | largest regressions: ' + deltas.slice(0, 4).map((w) => w.word + ' ' + w.base + '→' + w.other).join(', ')
        + ' | largest gains: ' + deltas.slice(-4).reverse().map((w) => w.word + ' ' + w.base + '→' + w.other).join(', '));
}
