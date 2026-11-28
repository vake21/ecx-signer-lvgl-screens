# Mnemonic keyboard: why skipping inactive letters strands users, and what works instead

Users often ask for the seed-word keyboard (`seed_mnemonic_entry_screen`, Python
`SeedMnemonicEntryScreen`) to let the joystick skip the dimmed letters that can no longer
continue any word. SeedSigner PR #1012 ("Skip inactive letters on seed entry when
navigating") implements one version of that for v0.8.7. A 2026-10 study simulated every
candidate design over all 2048 BIP-39 words; this note records what it found. The models,
simulations, and an interactive mockup live under `tools/mockups/mnemonic_nav/` on branch
`explore/mnemonic-keyboard-nav-bands` (see its README).

## How it was measured

- Every word is typed letter by letter, carrying the cursor between letters exactly as the
  screen does. A "leg" is the navigation to one letter.
- Simulated users press toward the target letter, look where the cursor landed, and
  repeat. A user is "lost" on a leg when that loops or dead-ends.
- The baseline is the released v0.8.7 keyboard, modeled from the `0.8.7` tag
  (`gui/keyboard.py`, `SeedMnemonicEntryScreen`): LEFT/RIGHT wrap within the row, UP/DOWN
  past an edge go to the back button, the candidate list shows from the first previewed
  letter. The unreleased LVGL port differs (LEFT/RIGHT continue across rows in
  `lv_buttonmatrix` order; DOWN off the bottom does nothing; see the flagged divergence
  comments in `seed_mnemonic_entry_screen.cpp`), so never use it as "today".

## Findings

**1. Skipping individual dimmed keys always strands some users.** When a dimmed key sits
in a row and a column that both still hold active letters, a skip must either overshoot
along the line or jump sideways. Either way, a press toward the target can land farther
away.

| Design | Letters where a typical user gets lost |
|---|---|
| LVGL `LV_BUTTONMATRIX_CTRL_DISABLED` (the free option) | 15% of letter legs (800 words) |
| Nearest active key, Android FocusFinder rule | 11.5% (624 words); 3.7% if ties go vertical |
| Collapse empty lines, then skip the rest | 13-16%, no better than skipping on the full grid |

The disabled-key version also makes 465 words contain a letter reachable only through a
reading-order wrap, the "serpentine" paths users report. The nearest-key rule never
strands a user who goes to the target's row first, but nothing on screen teaches that.

**2. Removing dead keys from the layout never strands anyone.** If every key on screen is
valid, every press toward the target makes progress. All of these had zero lost users:
skip empty rows/columns (the cursor may still rest on dimmed keys), collapse empty
rows/columns (identical navigation to skip-empty-lines on all 2936 legs compared, just
visible), pack each row (each row keeps only its active letters, slid left), and reflow
(only active letters, packed into a near-square grid).

Reflow strands no one but defeats position memory. Users keep a rough sense of where each
letter sits on the full keyboard, and reflow places letters by their rank among the
active ones. Over every letter typed after the first in all 2048 words, reflow puts the
letter in a different row from its home row 34% of the time and on the other half of the
keyboard 32% of the time; packed rows never change its row and move it to the other half
8% of the time. `demos/capture_words.js reflow` records three words picked for the effect.

**3. PR #1012 on v0.8.7 has no unreachable letters, but its routes wander.** Its rules:
LEFT/RIGHT go to the next usable key in the same row, wrapping within the row; UP/DOWN go
to the nearest row with any usable key and land on the horizontally closest one, ties to
the leftmost. Brute force confirms the PR comment's claim that every letter is reachable,
with or without wraparound: ↑ ↓ stop at every row holding an active letter, and ← → walk
every active letter in a row.
The surprises come from the vertical snap and the in-row wrap:

- after `r`, reach `e` (48 words): the fewest presses are `↑ ↑ →`; each `↑` takes the
  leftmost tie, so the cursor swings out to `a` and back. Pressing `→` toward `e` after
  the first `↑` is worse: nothing active sits right of `i`, so it wraps left to `h` (after
  `pr` or `tr`, it does nothing), making `↑ → ↑ →`, one more than v0.8.7's `↑ ↑ ←`;
- after `ab`, reach `l` (able, the PR comment's example): `→` toward `l` wraps left to
  `a`; the route is `↓ →`;
- after `swa`, reach `m`: `m` is straight down, but the first `↓` jumps to `l` at the far
  right;
- after `att`, reach `e`: `→` does nothing and `↑` jumps to `r` at the far right.
- after `t`, reach `h` (that, this, they, and 13 more): `h` is straight up, and the plain
  v0.8.7 keyboard gets there with `↑ ↑`. The PR needs `↑ ↑ ←`: the first `↑` nudges right
  to `o` and the next goes straight up from `o`. In 34 letter legs (73 words counted per
  leg) the PR needs more presses than not skipping at all.

The obvious fix for the first case, "make ↑ go straight to the closest active letter in
any row", only trades problems (`skip_variants.js`, rule B). Its ← → keep PR #1012's
in-row behavior, except that on a row with no other active letter they go to the closest
active letter on that side, in any row. It reaches `e` from `r` in one press, leaves every
word typable, and against PR #1012 lowers a word's total presses for 429 words and raises
it for 132. But straight-line distance overshoots. After `r`, `↑` skips `i` (one row up)
for `e`, so the ri-/pri-/tri- words need `↑ ↓`; after `ar`, `↓` skips `t`'s row for DEL.
After `ho` or `so`, `↑` overshoots `l` to `c` and `↓` comes straight back to `o`, so a
user who presses toward the letter loops (27 words for a user who fixes the row first,
against none under PR #1012). Counts are fewest presses with wraparound allowed, summed
over each word.

The sideways fallback matters: with ← → locked to the row, 9 words become untypable
(bargain, early, earn, earth, patrol, regret, retreat, submit, and surge). A letter alone
in its row can then be reached only vertically, and it may never be the closest one from
anywhere: after `ea`, `↓` from `g` skips `r` for `s`, and `↑` from `s` skips it back to
`g`.

The usual answer to that overshoot, Android's directional focus search (FocusFinder, the
logic behind Android TV remotes, game controllers, and arrow keys; `android` in
`skip_variants.js`), scores 13 × (distance along the arrow)² + (distance across it)², so ↑
prefers the nearer row again, and ← → stay in the row only when it has an active letter on
that side. Its traps are a subset of PR #1012's: counting a word as trapped when no run of
presses toward the letter lands closer every time, Android traps 415 words and PR #1012
686, all of Android's shared. Its own row-leaving moves only stall a user where another
press toward the letter would work: after `d`, `→ ↓ →` circles between `e` and `i`, but
`→` from `e` drops two rows onto `r`.

Counting key steps instead (`nearestKey`: the nearest active letter on the pressed side,
rows plus columns, ties to the letter more in line with the press) fixes the nearer-row
swerves (after `m`, `↑` reaches `a`) and traps only 229 words. But a diagonal neighbor, 2
steps away, beats a letter three keys along the same row: after `b` (20 words), `→`, the
only press toward `e`, drops to `i`, and the route becomes `→ → ←`; after `l` and `d` the
same happens going left. It also misses some straight-line targets: after `w`, `e` is
straight up three rows and `↑` lands on the diagonal `r`, as it does under every rule
above.

Column first (`columnFirst`: ↑ ↓ to the next active letter straight up or down in the
column, else PR #1012's nearest row; ← → as PR #1012, except that with nothing else in the
row, → moves on to the next row and ← back to the previous one) never misses a
straight-line target and leaves every word typable, but it overshoots diagonal ones: after
`d` (29 words), `↓` toward the diagonal `i` runs down the column to DEL and `←` slides
past it to `a`. The row escape matters: without it, after `ki` every `↓` from the
reachable keys drops through columns 2-3 onto DEL, past the rows holding `n`, `s`, `t`,
and `w`, and 34 words become untypable.

Who an overshoot catches matters. Straight-line distance skips a target one row up only
when it sits at least three columns over (3 × 29² < 20² × (k² − j²) for a rival j columns
over, two rows up); counting keys instead of pixels, two columns. Either way the target is
farther sideways than up, so a user who heads along the axis with more distance left goes
sideways first: after `r`, `←` lands on `o`, straight under `i`, and `↑` reaches it.

A demonstration only convinces if the press it draws is the obvious one. What holds up:
the target sits in a straight line, so one press points at it, and that press lands off
the line; or every press toward the target lands farther away. A case that depends on the
user picking one of two equally good presses (the dr- circle, the closest-letter overshoot
after `r`) draws the reply "just press the other one".

`demos/draw_naive_examples.py` renders the catalog, limited to rules that count keys:
SeedSigner would not navigate by pixel distance, so closest letter and Android's rule stay
in the analysis only. The panels: PR #1012 skipping well (after `r`, `←` to `o`), PR
#1012's in-row wrap (after `r`, `→` toward `e` goes left to `h`), then nearest letter,
presented as PR #1012 modified to go to the nearest letter instead of the nearest row: its
fix for that case (after `r`, `↑` goes straight to `e`), its straight-up miss (after `w`,
`↑` toward `e` lands on `r`), and its same-row drop (after `b`, `→` toward `e` lands on
`i`), and finally column first's diagonal overshoot (after `d`, both presses toward `i`).

**4. Row/column "bands" need goal memory, which users found too confusing.** With bands
that step to the next line holding any active key and snap the other band to the nearest
key, some letters become unreachable (after `bo`, `a` cannot be reached). Remembering the
user's last chosen row/column fixes reachability, provided the remembered column is a
*span* (the column band covers both of DEL's columns), but the extra state read as
confusing in the mockup.

**5. The chosen direction.** Pack each row, empty rows left in place, wraparound on in
both axes (horizontal within the row, vertical through the back button), the cursor placed
on the nearest active letter after a lock-in (exact ties, about 8% of placements, go to
the letter with fewer expected presses), a letter that can repeat staying selected, and
the entry box always previewing the letter under the cursor in a block cursor.

All of this applies to joystick (hardware) input only. With touch input the keyboard keeps
its full structure, every key in its usual place and inactive ones dimmed: packing exists
to save joystick presses, and a tap reaches any key in one. In
`seed_mnemonic_entry_screen.cpp`, the `hardware` flag that already picks the candidate
panel (`input.mode`, else `input_profile_get_mode()`) is the gate for the packed layout.

Against v0.8.7 (joystick):

| | Waits until the word is first in the list | Scrolls once the word is visible |
|---|---|---|
| Presses per word, v0.8.7 / new | 14.4 / 11.0 (−24%) | 12.5 / 10.8 (−14%) |
| Words better / same / worse | 1,824 / 153 / 71 | 1,553 / 301 / 194 |

Most remaining regressions come from the candidate list's two-letter minimum, not the
layout; see `mnemonic-candidate-list-two-letter-minimum.md`.

Packing's edge over skipping is predictability, not speed. Given the same extras
(nearest-letter placement, preview after a lock-in, list from two letters), every skip
rule comes within 4% of packed rows for a typical user (`compare_default.js --skip`; each
cell is as shipped / with the extras):

| Rule | Typical user | User who goes to the row first | Fewest possible | Words where a typical user loops |
|---|---|---|---|---|
| PR #1012 | 12.43 / 11.21 | 11.40 / 10.68 | 9.44 / 9.11 | 392 / 482 |
| Closest letter | 12.29 / 11.16 | 11.38 / 10.71 | 9.31 / 8.90 | 402 / 493 |
| Android | 12.43 / 11.21 | 11.40 / 10.68 | 9.21 / 8.74 | 392 / 482 |
| Nearest key | 12.09 / 11.03 | 11.64 / 10.82 | 9.27 / 8.73 | 478 / 538 |
| Column first | 12.54 / 11.34 | 11.85 / 10.84 | 9.48 / 9.12 | 607 / 652 |
| Packed rows | 10.95 | 10.77 | 9.18 | 0 |

A user who goes to the row first loops on no word under PR #1012 or Android, but on 676
under nearest key and 415 under column first.

The typical user never presses into a wrap it can see coming, and counts any sideways
press that changes rows as one, so it never uses Android's row-leaving moves; its Android
numbers match PR #1012's. A literal greedy user, who does press them, puts Android with
the extras level with packed rows (11.00 vs 11.05) but loops on 690 words against 231.

## Modeling traps

- **The user model decides the "lost" numbers.** A literal greedy user that presses RIGHT
  at the end of a short packed row counted over 200 lost words; a user who never presses
  into a wrap they can see coming counts zero. Report the model with the number.
- **Tie-breaks matter as much as rules.** The same nearest-active-key design (finding 1's
  FocusFinder rule on the full grid) loses 624 words when diagonal ties go horizontal and
  222 when they go vertical.
- **Count whole words, not arrow presses.** ENTER and the candidate-list keys change the
  ranking: placing the cursor on a likely letter only pays off once the entry box previews
  it, because then the list can show the word with no press at all.
