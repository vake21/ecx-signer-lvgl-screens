#!/usr/bin/env node
// Simulate entering every BIP-39 English word under each navigation mode and rank the
// most awkward navigation moments.
//
//   node analyze.js            # writes analysis-report.md, plus its data as analysis.js
//
// Each word is typed for its first four letters (BIP-39's uniqueness rule). A "leg" is
// one letter's navigation: from where the cursor sits after the previous lock-in to
// the next letter. Lock-in resets all navigation state, so a leg depends only on the
// typed prefix and the next letter; legs are computed once and weighted by the number
// of words that share them.
//
// Players per leg:
//   - intuitive, three habits (nav.js towardDirections): greedy (larger remaining
//     distance first, re-decided every press), cols (line up the column, then the
//     row), rows (row, then column). They press toward the target, look, and repeat;
//     they never wrap on purpose, so any wrap they hit is involuntary. A loop or a
//     dead end is a failure; the leg is then finished with the best path so press
//     totals stay comparable.
//   - best: the shortest route (BFS), scored twice: wrap-aware, and wrap-unaware
//     (every wrap move disabled), since many users never discover wraparound.

'use strict';

const fs = require('fs');
const path = require('path');
const Nav = require('./nav.js');
const WORDLIST = require('./wordlist.js');

const VARIANTS = [
    { id: 'free',          mode: 'free',    opts: {},                          label: 'Current: free float' },
    { id: 'lvgl',          mode: 'lvgl',    opts: {},                          label: 'Skip A: LVGL disabled keys' },
    { id: 'spatial',       mode: 'spatial', opts: {},                          label: 'Skip B: nearest active key' },
    { id: 'bands',         mode: 'bands',   opts: {},                          label: 'Bands' },
    { id: 'bands_goal',    mode: 'bands',   opts: { goalMemory: true },        label: 'Bands + goal memory' },
    { id: 'lines_reading', mode: 'lines',   opts: { lineWrap: 'reading' },     label: 'Skip empty lines, reading-order wrap' },
    { id: 'lines',         mode: 'lines',   opts: {},                          label: 'Skip empty lines, same-row wrap' },
    { id: 'lines_edge',    mode: 'lines',   opts: { noWrap: true },            label: 'Skip empty lines, edge stops' },
    { id: 'bands_delstop', mode: 'bands',   opts: { delOnlyInOwnRow: false },  label: 'Bands, DEL a stop from every row' },
];
const POLICY_VARIANTS = ['lvgl', 'spatial', 'bands', 'bands_goal', 'lines_reading'];
const LETTERS_TYPED = 4;
const ARROW = { up: '↑', down: '↓', left: '←', right: '→' };
const HABIT_LABEL = {
    greedy: 'Greedy', cols: 'Columns first', rows: 'Rows first',
    colsCommit: 'Column, then commit to rows', rowsCommit: 'Row, then commit to columns',
};

// --- Shared tables ---

const alphabetCache = {};
function alphabetFor(prefix) {
    if (alphabetCache[prefix] === undefined) alphabetCache[prefix] = Nav.nextAlphabet(WORDLIST, prefix);
    return alphabetCache[prefix];
}

// Distinct legs + the words that use each one.
const LEGS = new Map();
const WORD_LEGS = WORDLIST.map((word) => {
    const ids = [];
    for (let i = 0; i < Math.min(LETTERS_TYPED, word.length); i++) {
        const prefix = word.slice(0, i), target = word[i];
        const id = prefix + '|' + target;
        if (!LEGS.has(id)) LEGS.set(id, { id, prefix, target, letterIndex: i, example: word, words: 0 });
        LEGS.get(id).words++;
        ids.push(id);
    }
    return { word, ids };
});

function keyLabel(state) { return state.back ? 'BACK' : state.key; }

function describePath(start, steps) {
    return keyLabel(start) + steps.map((s) => ' ' + ARROW[s.dir] + keyLabel(s.to) + (s.wrapped ? '*' : '')).join('');
}

// Per-press geometry: how far the cursor jumped, whether it landed farther from the
// target than before, whether the axis the user did NOT press changed, and whether
// the press wrapped.
function measureSteps(steps, target) {
    const out = { travel: 0, wrongWay: 0, offAxis: 0, wraps: 0, maxJump: 0 };
    for (const step of steps) {
        const a = Nav.position(step.from), b = Nav.position(step.to);
        const dx = (b.c0 + b.c1) / 2 - (a.c0 + a.c1) / 2, dy = b.row - a.row;
        const jump = Math.abs(dx) + Math.abs(dy);
        out.travel += jump;
        out.maxJump = Math.max(out.maxJump, jump);
        if (Nav.gridDistance(step.to, target) > Nav.gridDistance(step.from, target)) out.wrongWay++;
        const horizontal = step.dir === 'left' || step.dir === 'right';
        if (horizontal ? dy !== 0 : dx !== 0) out.offAxis++;
        if (step.wrapped) out.wraps++;
    }
    return out;
}

function legStart(leg, opts) {
    if (!leg.prefix) return Nav.initialState('a');
    const typed = Nav.initialState(leg.prefix[leg.prefix.length - 1]);
    return Nav.afterAlphabetChange(typed, alphabetFor(leg.prefix), opts);
}

function computeLeg(variant, opts, leg) {
    const alphabet = alphabetFor(leg.prefix);
    const start = legStart(leg, opts);
    const target = Nav.KEY_BY_ID[leg.target];
    const noWrapOpts = Object.assign({}, opts, { noWrap: true });
    const bestWrap = Nav.bestPath(variant.mode, start, target.id, alphabet, opts);
    const bestNoWrap = Nav.bestPath(variant.mode, start, target.id, alphabet, noWrapOpts);

    const habits = {};
    for (const habit of Nav.HABITS) {
        const run = Nav.intuitivePath(variant.mode, start, target.id, alphabet, opts, habit);
        let presses = run.steps.length;
        if (!run.reached) {
            const rescue = Nav.bestPath(variant.mode, run.state, target.id, alphabet, opts);
            presses = rescue.reached ? presses + rescue.steps.length : Infinity;
        }
        habits[habit] = Object.assign({
            presses, failure: run.failure, steps: run.steps.length,
            path: describePath(start, run.steps) + (run.failure ? ' ✗' + run.failure : ''),
        }, measureSteps(run.steps, target));
    }
    return {
        leg, from: keyLabel(start),
        active: alphabet.length,
        direct: Nav.gridDistance(start, target),
        unreachable: !bestWrap.reached,
        bestWrap: bestWrap.reached ? bestWrap.steps.length : Infinity,
        bestNoWrap: bestNoWrap.reached ? bestNoWrap.steps.length : Infinity,
        bestWrapPath: describePath(start, bestWrap.steps),
        bestNoWrapPath: bestNoWrap.reached ? describePath(start, bestNoWrap.steps) : '(needs a wrap)',
        habits,
    };
}

function mean(values) {
    const finite = values.filter(Number.isFinite);
    return finite.length ? finite.reduce((a, b) => a + b, 0) / finite.length : NaN;
}

function summarize(variant, policy, legResults, withFullEntry) {
    const opts = Object.assign({}, variant.opts, { lockPolicy: policy });
    const perWord = WORD_LEGS.map(({ word, ids }) => {
        const results = ids.map((id) => legResults.get(id));
        const sum = (fn) => results.reduce((s, r) => s + fn(r), 0);
        const habits = {};
        for (const habit of Nav.HABITS) habits[habit] = sum((r) => r.habits[habit].presses);
        return {
            word, results,
            unreachable: results.some((r) => r.unreachable),
            bestWrap: sum((r) => r.bestWrap),
            bestNoWrap: sum((r) => r.bestNoWrap),
            habits,
        };
    });

    // Leg-level rates over letters 2-4 (where the alphabet is constrained), counted
    // once per word that types them.
    const constrained = [];
    for (const w of perWord) for (const r of w.results) if (r.leg.letterIndex > 0) constrained.push({ word: w.word, r });
    const pct = (n) => 100 * n / constrained.length;

    const habitStats = {};
    for (const habit of Nav.HABITS) {
        const runs = constrained.map(({ r }) => r.habits[habit]);
        const presses = runs.reduce((s, h) => s + h.steps, 0);
        habitStats[habit] = {
            movesPerWord: mean(perWord.map((w) => w.habits[habit])),
            failLegsPct: pct(runs.filter((h) => h.failure).length),
            failWords: new Set(constrained.filter(({ r }) => r.habits[habit].failure).map(({ word }) => word)).size,
            wrongWayLegsPct: pct(runs.filter((h) => h.wrongWay > 0).length),
            wrapPressPct: 100 * runs.reduce((s, h) => s + h.wraps, 0) / Math.max(1, presses),
            offAxisPressPct: 100 * runs.reduce((s, h) => s + h.offAxis, 0) / Math.max(1, presses),
            avgJump: runs.reduce((s, h) => s + h.travel, 0) / Math.max(1, presses),
            maxJump: Math.max(...runs.map((h) => h.maxJump)),
        };
    }

    const summary = {
        id: variant.id, label: variant.label, policy,
        unreachableWords: perWord.filter((w) => w.unreachable).length,
        unreachableLegs: [...legResults.values()].filter((r) => r.unreachable).length,
        bestWrapPerWord: mean(perWord.map((w) => w.bestWrap)),
        bestNoWrapPerWord: mean(perWord.map((w) => w.bestNoWrap)),
        wordsNeedingWrap: perWord.filter((w) => !w.unreachable && !Number.isFinite(w.bestNoWrap)).length,
        wordsFasterWithWrap: perWord.filter((w) => Number.isFinite(w.bestNoWrap) && w.bestWrap < w.bestNoWrap).length,
        habits: habitStats,
    };

    if (withFullEntry) {
        const cache = {}, noWrapCache = {};
        const noWrapOpts = Object.assign({}, opts, { noWrap: true });
        summary.fullEntryWrap = mean(WORDLIST.map((w) => Nav.bestPresses(variant.mode, w, WORDLIST, opts, cache)));
        summary.fullEntryNoWrap = mean(WORDLIST.map((w) => Nav.bestPresses(variant.mode, w, WORDLIST, noWrapOpts, noWrapCache)));
    }
    return summary;
}

function awkwardScore(r) {
    if (r.unreachable) return 1e6;
    const g = r.habits.greedy;
    const failures = Nav.HABITS.filter((h) => r.habits[h].failure).length;
    const baseline = Number.isFinite(r.bestNoWrap) ? r.bestNoWrap : r.bestWrap;
    return failures * 1000 + g.wrongWay * 25 + (g.presses - baseline) * 10 + g.wraps * 8 + (g.travel - r.direct);
}

function worstLegs(legResults) {
    return [...legResults.values()]
        .filter((r) => r.leg.letterIndex > 0 && awkwardScore(r) > 0)
        .sort((a, b) => awkwardScore(b) - awkwardScore(a) || b.leg.words - a.leg.words)
        .slice(0, 12)
        .map((r) => ({
            prefix: r.leg.prefix, target: r.leg.target, example: r.leg.example, words: r.leg.words,
            from: r.from, active: r.active, direct: r.direct, unreachable: r.unreachable,
            bestWrap: r.bestWrap, bestNoWrap: r.bestNoWrap,
            bestWrapPath: r.bestWrapPath, bestNoWrapPath: r.bestNoWrapPath,
            habits: Object.fromEntries(Nav.HABITS.map((h) => [h, {
                presses: r.habits[h].presses, failure: r.habits[h].failure, path: r.habits[h].path,
            }])),
            score: Math.round(awkwardScore(r)),
        }));
}

// --- Run ---

const modeResults = [];
const policyResults = [];
for (const variant of VARIANTS) {
    for (const policy of Nav.LOCK_POLICIES) {
        const isDefault = policy === 'stay';
        if (!isDefault && POLICY_VARIANTS.indexOf(variant.id) === -1) continue;
        const opts = Object.assign({}, variant.opts, { lockPolicy: policy });
        const legResults = new Map();
        for (const leg of LEGS.values()) legResults.set(leg.id, computeLeg(variant, opts, leg));
        const summary = summarize(variant, policy, legResults, isDefault);
        if (isDefault) modeResults.push({ summary, worst: worstLegs(legResults) });
        if (POLICY_VARIANTS.indexOf(variant.id) !== -1) policyResults.push(summary);
    }
}

// --- Report ---

const f = (n, digits) => (Number.isFinite(n) ? n.toFixed(digits === undefined ? 1 : digits) : '∞');
const failCell = (h) => f(h.failLegsPct) + '% (' + h.failWords + ')';
const HABIT_COLUMNS = '| Greedy | Columns first | Rows first | Column, then commit to rows | Row, then commit to columns |';
const lines = [];
lines.push('# Mnemonic keyboard navigation: simulation over all 2048 BIP-39 words');
lines.push('');
lines.push('Generated by `node analyze.js` (' + LEGS.size + ' distinct letter legs). Each word is typed for its first '
    + LETTERS_TYPED + ' letters. Move counts are arrow presses only; ENTER and the candidate list cost the same in '
    + 'every mode, except in "full entry", which counts everything with the best use of the candidate list. Leg '
    + 'percentages cover letters 2-4, where the alphabet is constrained, counted once per word that types them. '
    + 'Lock-in placement is "stay" except in the lock-in table.');
lines.push('');
lines.push('## Effort');
lines.push('');
lines.push('"Wrap-aware" may use wraparound; "no wrap" never does (a user who never discovered it).');
lines.push('');
lines.push('| Mode | Unreachable words | Best moves/word, wrap-aware | Best moves/word, no wrap | Words faster with a wrap | Full entry, wrap-aware | Full entry, no wrap | Greedy user moves/word |');
lines.push('|---|---|---|---|---|---|---|---|');
for (const { summary: s } of modeResults) {
    lines.push('| ' + [s.label, s.unreachableWords, f(s.bestWrapPerWord, 2),
        f(s.bestNoWrapPerWord, 2) + (s.wordsNeedingWrap ? ' (' + s.wordsNeedingWrap + ' words need a wrap)' : ''),
        s.wordsFasterWithWrap, f(s.fullEntryWrap, 2), f(s.fullEntryNoWrap, 2), f(s.habits.greedy.movesPerWord, 2),
    ].join(' | ') + ' |');
}
lines.push('');
lines.push('## Intuitive users who get lost');
lines.push('');
lines.push('Share of letter legs where a habit loops or dead-ends (words affected). Habits press toward the target, look, '
    + 'and repeat; they never wrap on purpose.');
lines.push('');
lines.push('| Mode ' + HABIT_COLUMNS);
lines.push('|---|---|---|---|---|---|');
for (const { summary: s } of modeResults) {
    lines.push('| ' + [s.label].concat(Nav.HABITS.map((h) => failCell(s.habits[h]))).join(' | ') + ' |');
}
lines.push('');
lines.push('Moves per word for each habit (arrow presses, including finishing a failed leg by the best route):');
lines.push('');
lines.push('| Mode ' + HABIT_COLUMNS);
lines.push('|---|---|---|---|---|---|');
for (const { summary: s } of modeResults) {
    lines.push('| ' + [s.label].concat(Nav.HABITS.map((h) => f(s.habits[h].movesPerWord, 2))).join(' | ') + ' |');
}
lines.push('');
lines.push('## Surprise (greedy user)');
lines.push('');
lines.push('| Mode | Legs with a wrong-way landing | Involuntary wraps (% of presses) | Off-axis presses | Avg jump per press (keys) |');
lines.push('|---|---|---|---|---|');
for (const { summary: s } of modeResults) {
    const g = s.habits.greedy;
    lines.push('| ' + [s.label, f(g.wrongWayLegsPct, 2) + '%', f(g.wrapPressPct, 2) + '%', f(g.offAxisPressPct) + '%',
        f(g.avgJump, 2)].join(' | ') + ' |');
}
lines.push('');
lines.push('## Lock-in placement (when the typed letter goes inactive)');
lines.push('');
lines.push('| Mode | Policy | Unreachable words | Best moves/word, no wrap | Greedy moves/word ' + HABIT_COLUMNS);
lines.push('|---|---|---|---|---|---|---|---|---|---|');
for (const s of policyResults) {
    lines.push('| ' + [s.label, s.policy, s.unreachableWords, f(s.bestNoWrapPerWord, 2), f(s.habits.greedy.movesPerWord, 2)]
        .concat(Nav.HABITS.map((h) => failCell(s.habits[h]))).join(' | ') + ' |');
}
lines.push('');
lines.push('## Most awkward moments per mode (lock-in placement: stay)');
lines.push('');
lines.push('Ranked by: unreachable, then how many habits fail, then wrong-way landings, extra presses, and wraps for '
    + 'the greedy user. Paths: `→i` = pressed RIGHT, landed on i; `*` = that press wrapped; `✗loop`/`✗stuck` = the '
    + 'habit gave up there.');
lines.push('');
for (const { summary: s, worst } of modeResults) {
    lines.push('### ' + s.label);
    lines.push('');
    lines.push('| Typed | Next | Words | Active | Greedy user | Habits that fail | Best, no wrap | Best, wrap-aware |');
    lines.push('|---|---|---|---|---|---|---|---|');
    for (const leg of worst) {
        const failing = Nav.HABITS.filter((h) => leg.habits[h].failure).map((h) => HABIT_LABEL[h]).join(', ') || 'none';
        lines.push('| `' + leg.prefix + '` (' + leg.example + ') | ' + leg.target + ' | ' + leg.words + ' | ' + leg.active
            + ' | `' + leg.habits.greedy.path + '` | ' + failing
            + ' | ' + (leg.unreachable ? '**unreachable**' : '`' + leg.bestNoWrapPath + '`')
            + ' | ' + (leg.unreachable ? '' : leg.bestWrap < leg.bestNoWrap ? '`' + leg.bestWrapPath + '`' : 'same') + ' |');
    }
    lines.push('');
}
const report = lines.join('\n');
fs.writeFileSync(path.join(__dirname, 'analysis-report.md'), report + '\n');
fs.writeFileSync(path.join(__dirname, 'analysis.js'),
    '// Generated by analyze.js; do not edit by hand.\nvar MNEMONIC_NAV_ANALYSIS = '
    + JSON.stringify({ lettersTyped: LETTERS_TYPED, legs: LEGS.size, modes: modeResults, policies: policyResults }) + ';\n');
console.log(report);
