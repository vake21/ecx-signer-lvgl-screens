# Notice

This is ECX Signer's fork of
[kdmukAI-bot/seedsigner-lvgl-screens](https://github.com/kdmukAI-bot/seedsigner-lvgl-screens)
by Keith Mukai. Upstream has **no published licence** (as of 2026-12-02): all rights in the
original work remain with its author. GitHub's terms permit viewing and forking it on GitHub; a
licence has been requested. ECX Signer's changes are offered on the same terms as the original
until one is granted.

Bundled third-party work keeps its own licence:

- **LVGL** (`third_party/lvgl`): MIT, © LVGL Kft. See `third_party/lvgl/LICENCE.txt`.
- **Fonts** baked into `components/seedsigner/fonts/`: Open Sans and Inconsolata (SIL Open Font
  License 1.1); icon glyphs from Font Awesome Free 6 by @fontawesome — https://fontawesome.com
  (icons CC BY 4.0, font SIL OFL 1.1); SeedSigner's icon font (MIT, © 2021 SeedSigner).
- **The eCash logo** (`components/seedsigner/images/src/ecash-logo.svg`, from
  [ecash-com/ecash-wallet-mobile](https://github.com/ecash-com/ecash-wallet-mobile) commit
  `7465d94`): GPL-2.0, text in `components/seedsigner/images/src/ecash-logo.GPL-2.0.txt`. The
  `btc_logo_img*`, `ecx_coin_icon_img*` and `seedsigner_logo_img*` image arrays and their PNG
  sources are renderings of it (scaled; the wordmark adds the text "ECX Signer" in Open Sans),
  regenerated with `scripts/png_to_lvgl.py`. The logo identifies the eCash network; ECX Signer is
  not affiliated with or endorsed by eCash.com.

The full set of firmware notices is in ecx-signer-builder's `THIRD-PARTY-NOTICES.md`.
