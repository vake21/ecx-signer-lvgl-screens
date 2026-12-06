# Sidechain logos

Shown on the "Deposit to …" screen, above the amount, so the user can recognise the
sidechain they are depositing to. Each logo is the project's own mark, taken from its own
repository or website on 2026-12-02 and resized to 96×96 PNG; each remains its project's
property and is used here only to identify that sidechain.

| Slot | Chain | File | Source |
|---|---|---|---|
| 9 | Thunder | thunder.png | https://raw.githubusercontent.com/LayerTwo-Labs/bitwindow/master/thunder/macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_1024.png |
| 46 | Flush | flush.png | https://raw.githubusercontent.com/block-fabric/backbone-flush/main/src/webui/app/public/icon-256.png |
| 98 | zSide | zside.png | https://raw.githubusercontent.com/LayerTwo-Labs/bitwindow/master/zside/macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_1024.png |
| 130 | FreeBank | freebank.png | https://raw.githubusercontent.com/mbdrivechains/freebank-app/main/src-tauri/icons/src/freebank-1024.png |

## Placeholders

No logo of their own was found (checked 2026-12-02) for these, so ECX Signer draws a
placeholder of its own (scripts/draw_placeholder_logos.py). They are not the projects'
marks; replace each with the project's own logo once it publishes one.

| Slot | Chain | File | Drawn as |
|---|---|---|---|
| 8 | Solana | solana-placeholder.png | A sun ("sol"): the sidechain runs a Solana execution layer |
| 24 | Elements+ | elementsplus-placeholder.png | A periodic-table tile "E+", atomic number 24 (its slot): it runs Elements |
| 47 | Shuttle | shuttle-placeholder.png | A shuttle lifting off, from the name (no description found) |
| 88 | Sidepot | sidepot-placeholder.png | Two poker chips, a pot and a side pot, from the name (its spec page could not be read) |

Tally (131) has neither; the screen shows its initial on a plain tile.

To add one: put a square PNG here, add it to LOGOS in scripts/bake_drivechain_logos.py,
list its source above and re-run the script.
