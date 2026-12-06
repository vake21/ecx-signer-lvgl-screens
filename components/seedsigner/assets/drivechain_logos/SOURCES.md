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

No logo of their own was found (checked 2026-12-02) for Solana (8), Elements+ (24),
Shuttle (47), Sidepot (88) or Tally (131); the screen shows their initial on a plain tile.

To add one: put a square PNG here, add it to LOGOS in scripts/bake_drivechain_logos.py,
list its source above and re-run the script.
