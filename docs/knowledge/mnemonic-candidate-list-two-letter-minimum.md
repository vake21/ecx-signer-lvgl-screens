# Mnemonic candidate list: the two-letter minimum costs presses that v0.8.7 does not

`seed_mnemonic_entry_screen.cpp` hides the candidate-word list until the prefix (locked
letters plus the previewed one) has two letters (`SEED_MNEMONIC_ENTRY_MATCH_MIN_LETTERS =
2`). The comment there gives the reason: with one letter, up to about 250 words match, and
rebuilding that many candidate widgets stalled the ESP32-P4 for a visible beat.

## What v0.8.7 does

The released Python screen (`SeedMnemonicEntryScreen` at the `0.8.7` tag) recomputes
`possible_words` whenever the joystick floats onto an active letter, and renders the list
whenever it is non-empty. So the list appears with the first previewed letter: moving onto
`o` shows the `o` words with `oak` on top, and KEY2 accepts it immediately.

## What the minimum costs

In a whole-wordlist simulation (`tools/mockups/mnemonic_nav/compare_default.js` on branch
`explore/mnemonic-keyboard-nav-bands`), the LVGL port's keyboard is worse than v0.8.7 for
25 words when users keep typing until their word is first in the list (better for 1), and
for 144 words when they scroll to a word once it is visible (better for 4). The losers sit
at or near the top of their first letter's list: `rabbit` and `wage` go from 8 presses to
16, `zebra` from 6 to 14, and with scrolling `raccoon`, `race`, and `rack` from 9-11 to
17-19. For the packed-rows redesign the minimum
accounts for most of its regressions: lowering it to one letter cuts words worse than
v0.8.7 from 71 to 46 (users who wait for the top match) and from 194 to 66 (users who
scroll to a visible word).

## Why the stall rationale may not apply to joystick mode

The stall is the touch panel's: `seed_mnemonic_entry_render_matches_touch` builds one
`lv_obj` row per candidate. The hardware panel, `seed_mnemonic_entry_render_matches_hardware`,
only sets the text of a fixed set of labels (the highlight plus 3 above and 7 below), and
`possible_words` is already computed at every stage for the key dimming. So a one-letter
minimum in hardware mode, keeping two letters for touch, should be cheap. This has not
been measured on the Pi Zero or the P4.
