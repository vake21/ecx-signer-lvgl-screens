#!/usr/bin/env node
// Writes naive_examples.json for draw_naive_examples.py: one panel per example, each a
// skip-inactive-letters rule from ../skip_variants.js on the v0.8.7 keyboard. After an
// opener where PR #1012 skips well, each panel shows either a surprise that holds up (the
// press toward the letter is the obvious one, ideally the only one) or how the next rule
// fixes the surprise before it. A panel draws the rule's shortest route without
// wraparound, a given press sequence (what a user would naturally press, heading for the
// letter along the axis with more distance left), or, with options, each press toward the
// letter from the start as an alternative.
// With family set, its word list gathers every leg that starts on the same key and makes
// the same landings, minus words the rule makes untypable elsewhere. With also set, the
// listed rules must make the same landings too, and the panel speaks for all of them.
// With group set, a panel shares the previous one's number (4a, 4b).
// node demos/naive_examples.js
const path = require('path');
const DIR = path.join(__dirname, '..') + '/';
const V = require(DIR + 'skip_variants.js');
const N = require(DIR + 'nav.js'), W = require(DIR + 'wordlist.js');

const EXAMPLES = [
  { rule: 'rowFirst', prefix: 'r', target: 'o', presses: ['left'], family: true, sample: ['road', 'problem', 'broken'] },
  { rule: 'rowFirst', prefix: 'r', target: 'e', presses: ['up', 'right', 'up', 'right'], family: true },
  { rule: 'nearestKey', prefix: 'r', target: 'e', presses: ['up'], family: true, sample: ['ready', 'present', 'tree'] },
  { rule: 'nearestKey', prefix: 'w', target: 'e', presses: ['up'], family: true },
  { rule: 'nearestKey', prefix: 'b', target: 'e', presses: ['right', 'right', 'left'], family: true, sample: ['beach', 'because', 'become'], group: true },
  { rule: 'columnFirst', prefix: 'd', target: 'i', options: ['down', 'left'], family: true, sample: ['diagram', 'diamond', 'diary'] },
];

function simulate(rule, start, presses, alphabet) {
  const steps = [];
  let s = start;
  for (const dir of presses) {
    const n = V.RULES[rule](s, dir, alphabet);
    if (!n || n.back) throw new Error('press ' + dir + ' from ' + s.key + ' does not land on a key');
    steps.push({ dir, from: s, to: n });
    s = n;
  }
  return steps;
}

const landings = (steps) => steps.map((st) => st.dir + st.to.key).join(' ');

// Words with a letter the rule can never reach, wraparound included.
function untypable(rule) {
  const out = new Set();
  for (const L of V.legs()) {
    const a = N.nextAlphabet(W, L.p); if (a.length < 2) continue;
    const s = V.startState(L.p, a);
    if (s.key !== L.t && !V.route(rule, s, L.t, a, true)) L.words.forEach((w) => out.add(w));
  }
  return [...out].sort();
}

const out = [];
for (const ex of EXAMPLES) {
  const lost = untypable(ex.rule);
  const a = N.nextAlphabet(W, ex.prefix), s = V.startState(ex.prefix, a);
  // The example's presses from any start: a sequence, or each option on its own.
  const run = (rule, start, alphabet, dirs) => (ex.options
    ? ex.options.map((d) => simulate(rule, start, [d], alphabet)[0]) : simulate(rule, start, dirs, alphabet));
  const steps = ex.presses || ex.options ? run(ex.rule, s, a, ex.presses) : V.route(ex.rule, s, ex.target, a, false);
  const dirs = steps.map((st) => st.dir);
  const rules = [ex.rule].concat(ex.also || []);
  for (const rule of rules) {
    if (landings(run(rule, s, a, dirs)) !== landings(steps)) throw new Error(rule + ' lands differently');
  }
  const reached = ex.options ? steps.some((st) => st.to.key === ex.target) : steps[steps.length - 1].to.key === ex.target;
  const reachable = !!V.route(ex.rule, s, ex.target, a, true);

  // Every leg that starts on the same key, aims at the same letter, and lands the same.
  const legWords = [];
  for (const L of ex.family ? V.legs() : []) {
    const la = N.nextAlphabet(W, L.p); if (la.length < 2 || L.t !== ex.target) continue;
    const ls = V.startState(L.p, la); if (ls.key !== s.key) continue;
    let same;
    try { same = rules.every((rule) => landings(run(rule, ls, la, dirs)) === landings(steps)); } catch (e) { same = false; }
    if (!same || reachable !== !!V.route(ex.rule, ls, ex.target, la, true)) continue;
    const words = L.words.filter((w) => !lost.includes(w));
    if (words.length) legWords[L.p === ex.prefix ? 'unshift' : 'push']([L.p + L.t, words]);
  }
  if (!ex.family) legWords.push([ex.prefix + ex.target, W.filter((w) => w.startsWith(ex.prefix + ex.target))]);
  const count = legWords.reduce((n, [, words]) => n + words.length, 0);
  for (const w of ex.sample || []) if (!legWords.some(([, words]) => words.includes(w))) throw new Error(w + ' is not in this example');

  out.push({ rule: ex.rule, rules, prefix: ex.prefix, target: ex.target, start: s.key, active: a.split('').sort().join(''),
    steps: steps.map((x) => ({ dir: x.dir, from: x.from.key, to: x.to.key })), options: !!ex.options, group: !!ex.group, reached, reachable,
    legWords, sample: ex.sample || null, untypable: lost });
  console.log(rules.join('+').padEnd(17), (ex.prefix + '→' + ex.target).padEnd(7), V.fmt(s, steps).padEnd(18), reached ? 'reached' : 'NOT reached',
    reachable ? '' : '(unreachable)', '| words', count, legWords.map(([p]) => p).join(' '), '| untypable under rule', lost.length);
}
require('fs').writeFileSync(path.join(__dirname, 'naive_examples.json'), JSON.stringify(out));
console.log('wrote', path.join(__dirname, 'naive_examples.json'));
