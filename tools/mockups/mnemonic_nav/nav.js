// Navigation models for the seed_mnemonic_entry 6x5 letter grid.
//
// Pure logic, no DOM: the browser mockup (index.html) and the Node analysis script
// (analyze.js) both load this file, so the numbers in the analysis come from the same
// code the mockup runs.
//
// Grid (LVGL button-index order a..z then DEL; row/column spans are inclusive):
//
//     a b c d e f
//     g h i j k l
//     m n o p q r
//     s t u v w x
//     y z [DEL]        DEL spans columns 2-3; columns 4-5 of the last row are empty
//
// Navigation state:
//   key      the matrix selection (kept while focus is parked on the back button)
//   back     true when focus is on the top-nav back button
//   col      anchor column inside the key's span (only differs from c0 on DEL)
//   goalRow  the row the user last chose with UP/DOWN (bands + goal memory)
//   goalCol0, goalCol1
//            the column span the user last chose with LEFT/RIGHT (bands + goal
//            memory); a span because the column band covers both of DEL's columns

(function (root) {
    'use strict';

    const COLS = 6;
    const ROWS = 5;
    const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
    const DEL = 'DEL';

    const KEYS = [];
    for (let i = 0; i < 26; i++) {
        KEYS.push({ id: LETTERS[i], index: i, row: Math.floor(i / COLS), c0: i % COLS, c1: i % COLS });
    }
    KEYS.push({ id: DEL, index: 26, row: 4, c0: 2, c1: 3 });

    const KEY_BY_ID = {};
    for (const key of KEYS) KEY_BY_ID[key.id] = key;

    // Abstract pixel geometry, close to the real 240x240 layout (keys ~19 px wide on
    // a ~20 px pitch, 27 px tall on a 29 px pitch, 2 px gaps). Used where the real
    // algorithm is pixel-based: LVGL's up/down column match and the spatial scorer.
    const COL_PITCH = 20, KEY_W = 18, ROW_PITCH = 29, KEY_H = 27, GAP = 2;
    function keyX1(key) { return key.c0 * COL_PITCH; }
    function keyX2(key) { return key.c1 * COL_PITCH + KEY_W; }
    function keyY1(key) { return key.row * ROW_PITCH; }
    function keyY2(key) { return key.row * ROW_PITCH + KEY_H; }

    // Distance (in columns) from column c to a key's span; 0 when c is inside it.
    function colDistance(key, c) {
        if (c < key.c0) return key.c0 - c;
        if (c > key.c1) return c - key.c1;
        return 0;
    }

    // Gap (in columns) between a key's span and the span c0..c1; 0 when they overlap.
    function spanGap(key, c0, c1) {
        if (key.c1 < c0) return c0 - key.c1;
        if (key.c0 > c1) return key.c0 - c1;
        return 0;
    }

    function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }

    function initialState(keyId) {
        const key = KEY_BY_ID[keyId || 'a'];
        return { key: key.id, back: false, col: key.c0, goalRow: key.row, goalCol0: key.c0, goalCol1: key.c1 };
    }

    // DEL is always active; letters are active when they can continue a word.
    function makeIsActive(alphabet) {
        return function (id) { return id === DEL || alphabet.indexOf(id) !== -1; };
    }

    function land(state, key, col, extra) {
        const out = Object.assign({}, state, { key: key.id, back: false, col: col === undefined ? key.c0 : col });
        return Object.assign({ state: out, moved: true }, extra || {});
    }
    function noop(state) { return { state: state, moved: false }; }
    function toBack(state) { return { state: Object.assign({}, state, { back: true }), moved: true, exit: 'back' }; }

    // -----------------------------------------------------------------------------
    // Free float (today's LVGL screen) and Skip A (the same widget with inactive keys
    // flagged LV_BUTTONMATRIX_CTRL_DISABLED). Both reproduce lv_buttonmatrix's own key
    // handling: LEFT/RIGHT step through button indices (crossing rows, wrapping at the
    // ends of the whole grid), UP/DOWN pick the nearest row whose key contains the
    // current key's center x. The screen's preprocess hook sends UP on the top row to
    // the back button. With skipInactive, disabled keys are passed over; a vertical
    // move with no enabled key in that column does nothing.
    // -----------------------------------------------------------------------------
    function moveLvgl(state, dir, isActive, skipInactive) {
        if (state.back) return dir === 'down' ? { state: Object.assign({}, state, { back: false }), moved: true } : noop(state);
        const current = KEY_BY_ID[state.key];
        const usable = (key) => !skipInactive || isActive(key.id);

        if (dir === 'left' || dir === 'right') {
            const step = dir === 'right' ? 1 : -1;
            let index = current.index;
            for (let n = 0; n < KEYS.length; n++) {
                index = (index + step + KEYS.length) % KEYS.length;
                if (index === current.index) break;
                if (usable(KEYS[index])) return land(state, KEYS[index]);
            }
            return noop(state);
        }

        if (dir === 'up' && current.row === 0) return toBack(state);

        // lv_buttonmatrix: pr_center = x1 + (width >> 1), with a col_gap tolerance on
        // the far edge (DOWN) or near edge (UP). Scans outward from the current index,
        // so the nearest row wins.
        const center = keyX1(current) + ((keyX2(current) - keyX1(current) + 1) >> 1);
        if (dir === 'up') {
            for (let index = current.index - 1; index >= 0; index--) {
                const key = KEYS[index];
                if (key.row < current.row && center >= keyX1(key) - GAP && center <= keyX2(key) && usable(key)) {
                    return land(state, key);
                }
            }
        } else {
            for (let index = current.index + 1; index < KEYS.length; index++) {
                const key = KEYS[index];
                if (key.row > current.row && center >= keyX1(key) && center <= keyX2(key) + GAP && usable(key)) {
                    return land(state, key);
                }
            }
        }
        return noop(state);
    }

    // -----------------------------------------------------------------------------
    // Skip B: spatial "nearest active key in that direction", a port of Android's
    // FocusFinder (isCandidate / beamBeats / getWeightedDistanceFor), the usual D-pad
    // and TV-remote focus search. Rects are left/top inclusive, right/bottom exclusive.
    // A candidate in the "beam" (same row for LEFT/RIGHT, overlapping columns for
    // UP/DOWN) wins outright horizontally, and vertically only when it is nearer than
    // the other candidate's far edge; otherwise the lowest 13*major^2 + minor^2 wins.
    // Android stops at the edge; here LEFT/RIGHT wrap around from the opposite edge
    // (as the Python keyboard does), UP goes to the back button, DOWN does nothing.
    // -----------------------------------------------------------------------------
    function keyRect(key) {
        return { left: keyX1(key), right: keyX2(key) + 1, top: keyY1(key), bottom: keyY2(key) + 1 };
    }

    function isCandidate(src, dest, dir) {
        if (dir === 'left')  return (src.right > dest.right || src.left >= dest.right) && src.left > dest.left;
        if (dir === 'right') return (src.left < dest.left || src.right <= dest.left) && src.right < dest.right;
        if (dir === 'up')    return (src.bottom > dest.bottom || src.top >= dest.bottom) && src.top > dest.top;
        return (src.top < dest.top || src.bottom <= dest.top) && src.bottom < dest.bottom;
    }

    function beamsOverlap(dir, a, b) {
        if (dir === 'left' || dir === 'right') return b.bottom > a.top && b.top < a.bottom;
        return b.right > a.left && b.left < a.right;
    }

    function isToDirectionOf(dir, src, dest) {
        if (dir === 'left')  return src.left >= dest.right;
        if (dir === 'right') return src.right <= dest.left;
        if (dir === 'up')    return src.top >= dest.bottom;
        return src.bottom <= dest.top;
    }

    function majorAxisDistance(dir, src, dest) {
        if (dir === 'left')  return Math.max(0, src.left - dest.right);
        if (dir === 'right') return Math.max(0, dest.left - src.right);
        if (dir === 'up')    return Math.max(0, src.top - dest.bottom);
        return Math.max(0, dest.top - src.bottom);
    }

    function majorAxisDistanceToFarEdge(dir, src, dest) {
        if (dir === 'left')  return Math.max(1, src.left - dest.left);
        if (dir === 'right') return Math.max(1, dest.right - src.right);
        if (dir === 'up')    return Math.max(1, src.top - dest.top);
        return Math.max(1, dest.bottom - src.bottom);
    }

    function minorAxisDistance(dir, src, dest) {
        if (dir === 'left' || dir === 'right') {
            return Math.abs((src.top + src.bottom) / 2 - (dest.top + dest.bottom) / 2);
        }
        return Math.abs((src.left + src.right) / 2 - (dest.left + dest.right) / 2);
    }

    function beamBeats(dir, src, rect1, rect2) {
        const rect1InBeam = beamsOverlap(dir, src, rect1);
        const rect2InBeam = beamsOverlap(dir, src, rect2);
        if (rect2InBeam || !rect1InBeam) return false;
        if (!isToDirectionOf(dir, src, rect2)) return true;
        if (dir === 'left' || dir === 'right') return true;
        return majorAxisDistance(dir, src, rect1) < majorAxisDistanceToFarEdge(dir, src, rect2);
    }

    function weightedDistance(dir, src, dest) {
        const major = majorAxisDistance(dir, src, dest), minor = minorAxisDistance(dir, src, dest);
        return 13 * major * major + minor * minor;
    }

    function spatialPick(src, sourceId, dir, isActive) {
        let best = null, bestRect = null;
        for (const key of KEYS) {
            if (key.id === sourceId || !isActive(key.id)) continue;
            const rect = keyRect(key);
            if (!isCandidate(src, rect, dir)) continue;
            const better = best === null
                || beamBeats(dir, src, rect, bestRect)
                || (!beamBeats(dir, src, bestRect, rect) && weightedDistance(dir, src, rect) < weightedDistance(dir, src, bestRect));
            if (better) { best = key; bestRect = rect; }
        }
        return best;
    }

    function moveSpatial(state, dir, isActive) {
        if (state.back) return dir === 'down' ? { state: Object.assign({}, state, { back: false }), moved: true } : noop(state);
        const current = KEY_BY_ID[state.key];
        const src = keyRect(current);

        let target = spatialPick(src, current.id, dir, isActive);
        if (target) return land(state, target);

        if (dir === 'left' || dir === 'right') {
            // Wrap: search again from just past the opposite edge of the same row.
            const width = src.right - src.left;
            const offEdge = dir === 'right'
                ? Object.assign({}, src, { left: -COL_PITCH - width, right: -COL_PITCH })
                : Object.assign({}, src, { left: (COLS + 1) * COL_PITCH, right: (COLS + 1) * COL_PITCH + width });
            target = spatialPick(offEdge, current.id, dir, isActive);
            if (target) return land(state, target, undefined, { wrapped: true });
            return noop(state);
        }
        if (dir === 'up') return toBack(state);
        return noop(state);
    }

    // -----------------------------------------------------------------------------
    // Bands: the pressed direction moves its own band to the next row or column that
    // holds an active key (skipping empty ones); the other band then snaps to the
    // active key in that line nearest to where it was. With goal memory, the snap aims
    // at the row/column the user last chose explicitly (like a text editor's goal
    // column), so RIGHT then LEFT returns to the starting key.
    //
    // DEL is always active, so it would make columns 2 and 3 a stop on every
    // horizontal move. With delOnlyInOwnRow (default), DEL only counts as a column
    // stop when the cursor is already on the bottom row; vertical moves always see it.
    // -----------------------------------------------------------------------------
    function moveBands(state, dir, isActive, opts) {
        if (state.back) return dir === 'down' ? { state: Object.assign({}, state, { back: false }), moved: true } : noop(state);
        const current = KEY_BY_ID[state.key];
        const goalMemory = !!opts.goalMemory;
        const delOnlyInOwnRow = opts.delOnlyInOwnRow !== false;

        if (dir === 'left' || dir === 'right') {
            const refRow = goalMemory ? state.goalRow : current.row;
            const step = dir === 'right' ? 1 : -1;
            const spanWidth = current.c1 - current.c0 + 1;
            let column = dir === 'right' ? current.c1 : current.c0;
            for (let n = 0; n < COLS - spanWidth; n++) {
                column = (column + step + COLS) % COLS;
                const candidates = KEYS.filter((key) => key.c0 <= column && column <= key.c1
                    && isActive(key.id) && key.id !== current.id
                    && !(key.id === DEL && delOnlyInOwnRow && current.row !== key.row));
                if (!candidates.length) continue;
                candidates.sort((a, b) => (Math.abs(a.row - refRow) - Math.abs(b.row - refRow)) || (a.row - b.row));
                const target = candidates[0];
                const wrapped = dir === 'right' ? column < current.c0 : column > current.c1;
                const result = land(state, target, column, { axis: 'x', wrapped: wrapped });
                // Remember the whole span the column band now covers (both columns on DEL).
                result.state.goalCol0 = target.c0;
                result.state.goalCol1 = target.c1;
                if (!goalMemory) result.state.goalRow = target.row;
                return result;
            }
            return noop(state);
        }

        // Vertical snap: nearest to the column band's span (the remembered one with goal
        // memory), so leaving DEL (columns 2-3) treats both columns as "straight up".
        // Ties go to the column the cursor entered from, so UP from DEL returns to the
        // key you came down from; then to the left.
        const refC0 = goalMemory ? state.goalCol0 : current.c0;
        const refC1 = goalMemory ? state.goalCol1 : current.c1;
        const anchor = clamp(state.col, refC0, refC1);
        const step = dir === 'down' ? 1 : -1;
        for (let row = current.row + step; row >= 0 && row < ROWS; row += step) {
            const candidates = KEYS.filter((key) => key.row === row && isActive(key.id));
            if (!candidates.length) continue;
            candidates.sort((a, b) => (spanGap(a, refC0, refC1) - spanGap(b, refC0, refC1))
                || (colDistance(a, anchor) - colDistance(b, anchor)) || (a.c0 - b.c0));
            const target = candidates[0];
            const result = land(state, target, clamp(anchor, target.c0, target.c1), { axis: 'y' });
            result.state.goalRow = row;
            if (!goalMemory) { result.state.goalCol0 = target.c0; result.state.goalCol1 = target.c1; }
            return result;
        }
        return dir === 'up' ? toBack(state) : noop(state);
    }

    // -----------------------------------------------------------------------------
    // Lines: free float's rules (the cursor may rest on a dimmed key and a press never
    // moves it sideways), except that a press skips any whole row or column holding
    // no active key. Every press moves exactly in its own direction, and the target's
    // own row and column are never empty, so a press toward the target always gets
    // closer. UP/DOWN keep the column (the bottom row has no keys under columns 4-5,
    // so those rows are passed over), and UP past the top reaches the back button.
    //
    // LEFT/RIGHT past the end of a row, by opts.lineWrap:
    //   'row'      wrap within the same row (Python's rule; the default)
    //   'reading'  continue onto the next row in reading order, as today's LVGL screen
    //              does (a..z, DEL, back to a), passing over keys in empty columns and
    //              empty rows
    // opts.noWrap (handled in move()) turns either into an edge stop.
    // -----------------------------------------------------------------------------
    function keyAt(row, col) {
        return KEYS.find((key) => key.row === row && key.c0 <= col && col <= key.c1) || null;
    }

    function moveLines(state, dir, isActive, opts) {
        if (state.back) return dir === 'down' ? { state: Object.assign({}, state, { back: false }), moved: true } : noop(state);
        const current = KEY_BY_ID[state.key];
        const delOnlyInOwnRow = opts.delOnlyInOwnRow !== false;
        const columnLive = (column) => KEYS.some((key) => key.c0 <= column && column <= key.c1 && isActive(key.id)
            && !(key.id === DEL && delOnlyInOwnRow && current.row !== key.row));
        const rowLive = (row) => KEYS.some((key) => key.row === row && isActive(key.id));

        if (dir === 'left' || dir === 'right') {
            const step = dir === 'right' ? 1 : -1;
            if (opts.lineWrap === 'reading') {
                // DEL itself is always a stop; a letter needs a live column, and a live
                // row unless it is on the cursor's own row.
                let index = current.index;
                for (let n = 0; n < KEYS.length - 1; n++) {
                    index = (index + step + KEYS.length) % KEYS.length;
                    const key = KEYS[index];
                    if (key.id === DEL || (columnLive(key.c0) && (key.row === current.row || rowLive(key.row)))) {
                        return land(state, key);
                    }
                }
                return noop(state);
            }
            let column = dir === 'right' ? current.c1 : current.c0;
            for (let n = 0; n < COLS; n++) {
                column = (column + step + COLS) % COLS;
                const key = keyAt(current.row, column);
                if (!key || key.id === current.id || !columnLive(column)) continue;
                return land(state, key, column);
            }
            return noop(state);
        }

        const step = dir === 'down' ? 1 : -1;
        for (let row = current.row + step; row >= 0 && row < ROWS; row += step) {
            if (!rowLive(row)) continue;
            const key = keyAt(row, state.col);
            if (key) return land(state, key, state.col);
        }
        return dir === 'up' ? toBack(state) : noop(state);
    }

    // -----------------------------------------------------------------------------
    // v0.8.7: the released Python keyboard (gui/keyboard.py at the 0.8.7 tag), the same
    // rules as compare_default.js. Every key is reachable. LEFT/RIGHT wrap within the
    // row. UP/DOWN keep the tracked column (state.col: DEL covers columns 2-3), pass over
    // the empty spots right of DEL, and past the edge go to the back button; from there
    // DOWN enters the top row and UP the bottom row, in the same column.
    // -----------------------------------------------------------------------------
    function moveV087(state, dir) {
        const x = state.col;
        if (state.back) {
            if (dir === 'down') return land(state, keyAt(0, x), x);
            if (dir === 'up') {
                let row = ROWS - 1;
                while (!keyAt(row, x)) row--;
                return land(state, keyAt(row, x), x);
            }
            return noop(state);
        }
        const current = KEY_BY_ID[state.key];
        if (dir === 'right') {
            const next = keyAt(current.row, current.c1 + 1);
            return next ? land(state, next) : land(state, keyAt(current.row, 0));
        }
        if (dir === 'left') {
            if (current.c0 > 0) return land(state, keyAt(current.row, current.c0 - 1));
            const row = KEYS.filter((key) => key.row === current.row);
            return land(state, row[row.length - 1]);
        }
        const step = dir === 'down' ? 1 : -1;
        for (let row = current.row + step; row >= 0 && row < ROWS; row += step) {
            const key = keyAt(row, x);
            if (key) return land(state, key, x);
        }
        return toBack(state);
    }

    const MODES = {
        v087:    { label: 'v0.8.7 (released)',          move: (s, d) => moveV087(s, d) },
        free:    { label: 'Current: free float',        move: (s, d, a) => moveLvgl(s, d, a, false) },
        lvgl:    { label: 'Skip A: LVGL disabled keys', move: (s, d, a) => moveLvgl(s, d, a, true) },
        spatial: { label: 'Skip B: nearest active key', move: (s, d, a) => moveSpatial(s, d, a) },
        bands:   { label: 'Bands: axis-first + snap',   move: (s, d, a, o) => moveBands(s, d, a, o) },
        lines:   { label: 'Skip empty lines only',      move: (s, d, a, o) => moveLines(s, d, a, o) },
    };

    // A wrap is any press that makes no progress in its own direction: RIGHT landing
    // at or left of where it started (row-end wrap, LVGL's reading-order line wrap,
    // DEL -> a), DOWN landing at or above, and so on. Leaving the grid for the back
    // button is an exit, not a wrap. opts.noWrap turns every wrap into a no-op (an
    // edge stop), both as a design option and to score wrap-unaware play.
    function isWrap(dir, from, to) {
        if (to.back || from.back) return false;
        const a = KEY_BY_ID[from.key], b = KEY_BY_ID[to.key];
        const ax = (a.c0 + a.c1) / 2, bx = (b.c0 + b.c1) / 2;
        if (dir === 'right') return bx <= ax;
        if (dir === 'left') return bx >= ax;
        if (dir === 'down') return b.row <= a.row;
        return b.row >= a.row;
    }

    function move(mode, state, dir, alphabet, opts) {
        opts = opts || {};
        const result = MODES[mode].move(state, dir, makeIsActive(alphabet), opts);
        if (result.moved) {
            result.wrapped = isWrap(dir, state, result.state);
            if (result.wrapped && opts.noWrap) return noop(state);
        }
        return result;
    }

    // Where the cursor goes after the alphabet changes underneath it (lock-in /
    // delete). A lone possible next letter is always pre-selected (today's screen).
    // Otherwise, if the cursor's letter just went inactive, opts.lockPolicy decides:
    //   stay     leave it on the dimmed letter; the first press moves it (today's screen)
    //   nearest  the closest active letter (grid distance; ties go alphabetical)
    //   next     the next active letter alphabetically after it (wrapping to the start)
    //   first    the alphabetically first active letter
    // A still-active letter, and DEL, always keep the cursor. Goal memory resets to the
    // cursor: the intent it tracked was satisfied by the lock-in.
    const LOCK_POLICIES = ['stay', 'nearest', 'next', 'first'];

    function afterAlphabetChange(state, alphabet, opts) {
        const policy = (opts && opts.lockPolicy) || 'stay';
        let key = KEY_BY_ID[state.key];
        let col = state.col;
        const activeLetters = KEYS.filter((k) => k.id !== DEL && alphabet.indexOf(k.id) !== -1);
        if (activeLetters.length === 1) {
            key = activeLetters[0];
        } else if (policy !== 'stay' && key.id !== DEL && alphabet.indexOf(key.id) === -1 && activeLetters.length) {
            if (policy === 'first') {
                key = activeLetters[0];
            } else if (policy === 'next') {
                key = activeLetters.find((k) => k.index > key.index) || activeLetters[0];
            } else {
                const from = key;
                const distance = (k) => Math.abs(k.row - from.row) + Math.abs(k.c0 - from.c0);
                key = activeLetters.reduce((best, k) => (distance(k) < distance(best) ? k : best));
            }
        }
        if (key.id !== state.key) col = key.c0;
        return { key: key.id, back: false, col: col, goalRow: key.row, goalCol0: key.c0, goalCol1: key.c1 };
    }

    // -----------------------------------------------------------------------------
    // Word-entry model: a simplified port of the screen's matching state machine.
    // locked = locked-in letters; float = the hovered active letter previewed in the
    // live slot (cleared by hovering DEL, unchanged by hovering a dimmed key).
    // -----------------------------------------------------------------------------
    const MATCH_MIN_LETTERS = 2;

    function matchingWords(wordlist, prefix) {
        if (!prefix) return [];
        const out = [];
        for (const word of wordlist) if (word.startsWith(prefix)) out.push(word);
        return out;
    }

    function nextAlphabet(wordlist, locked) {
        if (!locked) return LETTERS;
        let alphabet = '';
        for (const word of wordlist) {
            if (word.length > locked.length && word.startsWith(locked)) {
                const letter = word[locked.length];
                if (alphabet.indexOf(letter) === -1) alphabet += letter;
            }
        }
        return alphabet;
    }

    // -----------------------------------------------------------------------------
    // Geometry helpers for path analysis. The back button sits above the grid's left
    // edge (row -1). Column offsets are measured span to span, so DEL (columns 2-3)
    // is "straight above/below" both u and v.
    // -----------------------------------------------------------------------------
    const DIRECTIONS = ['up', 'down', 'left', 'right'];

    function position(state) {
        if (state.back) return { row: -1, c0: 0, c1: 0 };
        return KEY_BY_ID[state.key];
    }

    // Signed column offset from span `from` to span `to` (0 when they overlap).
    function spanOffset(from, to) {
        if (to.c0 > from.c1) return to.c0 - from.c1;
        if (to.c1 < from.c0) return to.c1 - from.c0;
        return 0;
    }

    function gridDistance(state, target) {
        const pos = position(state);
        return Math.abs(target.row - pos.row) + Math.abs(spanOffset(pos, target));
    }

    function stateId(state) {
        return state.key + '|' + (state.back ? 1 : 0) + '|' + state.col + '|' + state.goalRow + '|' + state.goalCol0 + '|' + state.goalCol1;
    }

    function atTarget(state, targetId) { return !state.back && state.key === targetId; }

    // The arrows a user would consider "toward" the target, in the order a given habit
    // tries them. Every habit looks again after each press.
    //   greedy      the axis with the larger remaining distance leads (ties go
    //               horizontal)
    //   cols        fix the column whenever it is off, otherwise the row
    //   rows        fix the row whenever it is off, otherwise the column
    //   colsCommit  line up the column, then keep pressing UP/DOWN until the row
    //               matches even if the column drifts on the way (trusting the snap
    //               to come back); fix the column again only once on the right row
    //   rowsCommit  the same with the axes swapped
    // memo carries the commit flag across presses within one leg.
    const HABITS = ['greedy', 'cols', 'rows', 'colsCommit', 'rowsCommit'];

    function towardDirections(state, target, habit, memo) {
        if (state.back) return ['down'];
        memo = memo || {};
        const pos = position(state);
        const rowDelta = target.row - pos.row, colDelta = spanOffset(pos, target);
        const horizontal = colDelta > 0 ? 'right' : colDelta < 0 ? 'left' : null;
        const vertical = rowDelta > 0 ? 'down' : rowDelta < 0 ? 'up' : null;
        let horizontalFirst;
        if (habit === 'cols') {
            horizontalFirst = true;
        } else if (habit === 'rows') {
            horizontalFirst = false;
        } else if (habit === 'colsCommit') {
            if (colDelta === 0) memo.aligned = true;
            horizontalFirst = !(memo.aligned && rowDelta !== 0);
        } else if (habit === 'rowsCommit') {
            if (rowDelta === 0) memo.aligned = true;
            horizontalFirst = !!memo.aligned && colDelta !== 0;
        } else {
            horizontalFirst = Math.abs(colDelta) >= Math.abs(rowDelta);
        }
        const ordered = horizontalFirst ? [horizontal, vertical] : [vertical, horizontal];
        return ordered.filter(Boolean);
    }

    // Intuitive-user model: no lookahead (nobody can predict where a skip lands), so
    // press an arrow toward the target, look where the cursor went, and repeat. If that
    // arrow does nothing, try the other toward-arrow. Never presses away from the
    // target, so it never wraps on purpose (wraps it triggers are involuntary). Gives
    // up when it revisits a state (a loop) or no toward-arrow moves the cursor (stuck).
    function intuitivePath(mode, start, targetId, alphabet, opts, habit, maxPresses) {
        maxPresses = maxPresses || 40;
        const target = KEY_BY_ID[targetId];
        const steps = [];
        const memo = {};
        const seen = new Set([stateId(start) + '|']);
        let state = start;
        while (!atTarget(state, targetId)) {
            if (steps.length >= maxPresses) return { steps, state, reached: false, failure: 'too long' };
            let taken = null;
            for (const dir of towardDirections(state, target, habit, memo)) {
                const result = move(mode, state, dir, alphabet, opts);
                if (result.moved) { taken = { dir, from: state, to: result.state, wrapped: result.wrapped }; break; }
            }
            if (!taken) return { steps, state, reached: false, failure: 'stuck' };
            steps.push(taken);
            state = taken.to;
            const id = stateId(state) + '|' + (memo.aligned ? 1 : '');
            if (seen.has(id)) return { steps, state, reached: false, failure: 'loop' };
            seen.add(id);
        }
        return { steps, state, reached: true, failure: null };
    }

    // Shortest press sequence from `start` to the target key (BFS; all moves cost 1).
    function bestPath(mode, start, targetId, alphabet, opts) {
        if (atTarget(start, targetId)) return { steps: [], state: start, reached: true };
        const queue = [{ state: start, steps: [] }];
        const seen = new Set([stateId(start)]);
        for (let head = 0; head < queue.length; head++) {
            const node = queue[head];
            for (const dir of DIRECTIONS) {
                const result = move(mode, node.state, dir, alphabet, opts);
                if (!result.moved) continue;
                const id = stateId(result.state);
                if (seen.has(id)) continue;
                seen.add(id);
                const steps = node.steps.concat([{ dir, from: node.state, to: result.state, wrapped: result.wrapped }]);
                if (atTarget(result.state, targetId)) return { steps, state: result.state, reached: true };
                queue.push({ state: result.state, steps });
            }
        }
        return { steps: [], state: start, reached: false };
    }

    // -----------------------------------------------------------------------------
    // Fewest possible presses to enter `word` in a mode (a lower bound on real effort,
    // not a prediction of it). Strategy space: lock in letters one by one (moves +
    // ENTER each), and at any point once two letters are showing (locked + the hovered
    // one) scroll the candidate list with KEY3 and accept with KEY2. BFS over
    // (letters locked, navigation state), since every press costs 1.
    // -----------------------------------------------------------------------------
    function bestPresses(mode, word, wordlist, opts, cache) {
        cache = cache || {};
        const alphabetFor = (prefix) => {
            const k = 'a:' + prefix;
            if (cache[k] === undefined) cache[k] = nextAlphabet(wordlist, prefix);
            return cache[k];
        };
        const scrollCost = (prefix) => {
            const k = 'w:' + prefix + ':' + word;
            if (cache[k] === undefined) cache[k] = matchingWords(wordlist, prefix).indexOf(word);
            return cache[k];
        };

        const start = initialState('a');
        const queue = [{ cost: 0, locked: 0, state: start }];
        const seen = new Set(['0|' + stateId(start)]);
        let best = Infinity;
        const visit = (cost, locked, state) => {
            const id = locked + '|' + stateId(state);
            if (seen.has(id)) return;
            seen.add(id);
            queue.push({ cost, locked, state });
        };
        for (let head = 0; head < queue.length; head++) {
            const { cost, locked, state } = queue[head];
            // Every later option costs at least one more press.
            if (cost + 1 >= best) break;

            const alphabet = alphabetFor(word.slice(0, locked));
            const onNext = atTarget(state, word[locked]);
            if (onNext) {
                // Accept from the candidate list while hovering the next letter.
                if (locked + 1 >= MATCH_MIN_LETTERS) {
                    const index = scrollCost(word.slice(0, locked + 1));
                    if (index >= 0) best = Math.min(best, cost + index + 1);
                }
                // Or lock it in. Right after a lock-in the live slot is empty, so the
                // list shows the locked prefix and accepting needs no hover.
                const nextPrefix = word.slice(0, locked + 1);
                if (locked + 1 >= MATCH_MIN_LETTERS) {
                    const index = scrollCost(nextPrefix);
                    if (index >= 0) best = Math.min(best, cost + 1 + index + 1);
                }
                if (locked + 1 < word.length) {
                    visit(cost + 1, locked + 1, afterAlphabetChange(state, alphabetFor(nextPrefix), opts));
                }
            }
            for (const dir of DIRECTIONS) {
                const result = move(mode, state, dir, alphabet, opts);
                if (result.moved) visit(cost + 1, locked, result.state);
            }
        }
        return best;
    }

    const api = {
        COLS, ROWS, LETTERS, DEL, KEYS, KEY_BY_ID, MODES, MATCH_MIN_LETTERS, DIRECTIONS, HABITS,
        LOCK_POLICIES, initialState, move, isWrap, afterAlphabetChange, makeIsActive,
        matchingWords, nextAlphabet, bestPresses,
        position, spanOffset, gridDistance, stateId, towardDirections, intuitivePath, bestPath,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.MnemonicNav = api;
})(typeof window !== 'undefined' ? window : this);
