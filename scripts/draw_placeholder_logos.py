#!/usr/bin/env python3
"""ECX Signer: draw placeholder logos for sidechains that have no logo of their own.

Usage (from the repo root):
    python3 scripts/draw_placeholder_logos.py && python3 scripts/bake_drivechain_logos.py

Each is drawn at 1024 px and reduced to 96x96 PNG in components/seedsigner/assets/drivechain_logos/,
named *-placeholder.png. Replace a placeholder with the project's own logo once it publishes one.
"""
import math
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "components", "seedsigner", "assets", "drivechain_logos")
FONT = os.path.join(ROOT, "components", "seedsigner", "assets", "OpenSans-SemiBold.ttf")
S = 1024


def tile(colour):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, S - 1, S - 1), radius=220, fill=colour)
    return img, d


def solana():
    # Solana (slot 8): a Solana execution layer, so a sun ("sol") radiating fast, parallel work
    img, d = tile("#1b1f3b")
    c = S // 2
    for i in range(12):
        a = math.radians(i * 30)
        x1, y1 = c + 255 * math.cos(a), c + 255 * math.sin(a)
        x2, y2 = c + 385 * math.cos(a), c + 385 * math.sin(a)
        d.line((x1, y1, x2, y2), fill="#f5a524", width=64)
        for x, y in ((x1, y1), (x2, y2)):
            d.ellipse((x - 32, y - 32, x + 32, y + 32), fill="#f5a524")
    d.ellipse((c - 190, c - 190, c + 190, c + 190), fill="#f5a524")
    return img


def elements_plus():
    # Elements+ (slot 24): Elements, so a periodic-table tile, "E+" with its slot as atomic number
    img, d = tile("#0f5e63")
    d.rounded_rectangle((150, 150, S - 150, S - 150), radius=70, outline="#e6fffb", width=40)
    d.text((235, 215), "24", font=ImageFont.truetype(FONT, 140), fill="#e6fffb")
    d.text((S // 2, S // 2 + 70), "E+", font=ImageFont.truetype(FONT, 400), fill="#e6fffb", anchor="mm")
    return img


def shuttle():
    # Shuttle (slot 47): named for moving between chains, so a shuttle lifting off
    img, d = tile("#1e3a8a")
    white, dark = "#f1f5f9", "#94a3b8"
    d.polygon([(512, 760), (470, 900), (512, 850), (554, 900)], fill="#f59e0b")          # flame
    d.polygon([(434, 470), (230, 760), (434, 760)], fill=white)                          # wings
    d.polygon([(590, 470), (794, 760), (590, 760)], fill=white)
    d.polygon([(512, 140), (590, 320), (590, 760), (434, 760), (434, 320)], fill=white)  # body
    d.polygon([(512, 140), (590, 320), (434, 320)], fill=dark)                           # nose
    d.ellipse((480, 380, 544, 444), fill="#1e3a8a")                                      # window
    return img


def sidepot():
    # Sidepot (slot 88): named for a poker side pot, so a big chip with a smaller one beside it
    img, d = tile("#14532d")

    def chip(cx, cy, r, colour):
        d.ellipse((cx - r - 24, cy - r - 24, cx + r + 24, cy + r + 24), fill="#14532d")  # gap from the other chip
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=colour)
        for i in range(8):
            a = math.radians(i * 45 + 22.5)
            x, y = cx + r * 0.83 * math.cos(a), cy + r * 0.83 * math.sin(a)
            w = r * 0.13
            d.ellipse((x - w, y - w, x + w, y + w), fill="#ffffff")
        ri = r * 0.55
        d.ellipse((cx - ri, cy - ri, cx + ri, cy + ri), outline="#ffffff", width=max(8, int(r * 0.07)))

    chip(430, 440, 270, "#dc2626")
    chip(710, 715, 175, "#eab308")
    return img


def main():
    for name, draw in (("solana", solana), ("elementsplus", elements_plus), ("shuttle", shuttle), ("sidepot", sidepot)):
        path = os.path.join(OUT, f"{name}-placeholder.png")
        draw().resize((96, 96), Image.LANCZOS).save(path)
        print("Written:", path)


if __name__ == "__main__":
    main()
