# Mnemonic keyboard navigation mockup

An exploration of letting the seed-word keyboard skip inactive letters, with a browser
mockup and whole-wordlist simulations. Findings and rationale:
[`docs/knowledge/mnemonic-keyboard-skip-inactive-navigation.md`](../../../docs/knowledge/mnemonic-keyboard-skip-inactive-navigation.md)
and
[`docs/knowledge/mnemonic-candidate-list-two-letter-minimum.md`](../../../docs/knowledge/mnemonic-candidate-list-two-letter-minimum.md).

## The mockup

`index.html` reproduces the 240x240 screen with a mode dropdown (today's free float, skip
empty lines, collapse, pack each row, reflow, plus reference modes including the released
v0.8.7 keyboard), cursor placement after a lock-in, wraparound options, a text-cursor
style option, and a practice seed (a deliberately invalid mnemonic to type). The default
is pack each row with nearest-letter placement, both wraps on, and the gray block cursor.
Every setting is mirrored into the URL (query string on a normal page, a `#c1....` share
code inside the claude.ai artifact viewer, which passes no query string). The page models
joystick (hardware) input only: with touch input, the keyboard keeps its full structure in
every mode.

`mnemonic-nav-mockup.html` is the same page as one self-contained file (scripts and fonts
inlined), committed so it can be downloaded and opened with no server or hosted copy.
Rebuild it after changing the page:
`python3 tools/mockups/mnemonic_nav/bundle.py -o tools/mockups/mnemonic_nav/mnemonic-nav-mockup.html`.

```bash
bash tools/mockups/mnemonic_nav/serve.sh            # http://<host>:8020/, LAN-reachable
python3 tools/mockups/mnemonic_nav/bundle.py        # one double-click HTML file in review/mnemonic_nav/
python3 tools/mockups/mnemonic_nav/bundle.py --artifact \
    --share-url https://claude.ai/artifact/Te6Lw7FjnHFtKadbj83Z1T -o <file>   # artifact variant
```

## Models and analyses (Node)

| File | What it is |
|---|---|
| `nav.js` | Navigation models on the full grid (LVGL free float, disabled-key skip, nearest-key skip, bands, skip empty lines), simulated user habits, shortest paths |
| `pr1012.js` | SeedSigner PR #1012's skip rules on the v0.8.7 keyboard, ported from its diff |
| `analyze.js` | Whole-wordlist comparison of the `nav.js` modes; writes `analysis-report.md` |
| `compare_default.js` | v0.8.7 vs the LVGL port vs the mockup's default, whole-word presses; `--reach 1` (wait for the top match, default) or `--reach 6` (scroll to a visible word); `--habit sensible\|rows\|greedy`; `--skip` swaps in the `skip_variants.js` rules, as shipped and with the default's extras |
| `worst_words.js` | The default's largest regressions vs v0.8.7, with each press spelled out |
| `pr1012_rank.js` | PR #1012 letter steps ranked by how far the route wanders; `--no-wrap` |
| `skip_variants.js` | Five skip-inactive rules on the v0.8.7 keyboard: PR #1012 (nearest row first), closest letter on screen, Android's d-pad focus rule, nearest letter (rows plus columns), and column first; `node skip_variants.js <rule>` ranks a rule's awkward legs |

## Demos

- `demos/naive_examples.js` then `demos/draw_naive_examples.py`: a catalog of standalone
  16:9 panels (1920x1080) in `review/mnemonic_nav/skip-thread/`: PR #1012 skipping well,
  then a surprise for each skip rule that holds up (the press drawn is the obvious one,
  ideally the only one; a panel can show several presses toward the letter as
  alternatives). Each panel states its rules, so it can be posted on its own. Arrows leave
  a key the way it was pressed and turn at most once to enter the landing key; arrows
  sharing a row or column get separate lanes.
- `demos/capture_words.js [packed|v087|reflow]` then `demos/compose_gif.py <out.gif>
  [packed|v087|reflow]`: an animated GIF of typing glare, crawl, and lady with the default
  configuration (`three-words-packed-rows.gif`) or the released v0.8.7 keyboard
  (`three-words-v087.gif`), or of close, surge, and pumpkin with reflow
  (`three-words-reflow.gif`), words picked because each lock-in moves the next letter far
  from its spot on the full keyboard. All are played by `compare_default.js`'s intuitive
  player (needs `serve.sh` running and `playwright-core`, path in `PLAYWRIGHT_CORE`).
  Screenshots alone cannot catch CSS transitions at exact moments, so the capture pauses
  every running transition with `document.getAnimations()` and steps `currentTime` in 40
  ms increments before each screenshot.