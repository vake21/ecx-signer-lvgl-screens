#!/usr/bin/env python3
"""Compose frames captured by demos/capture_words.js into a looping GIF (no captions).

    python3 tools/mockups/mnemonic_nav/demos/compose_gif.py <out.gif> [packed|v087|reflow]
"""
import json
import os
import sys

from PIL import Image

FRAMES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '..', 'review', 'mnemonic_nav', 'frames',
                      sys.argv[2] if len(sys.argv) > 2 else 'packed')
frames = json.load(open(os.path.join(FRAMES, 'frames.json')))
out = [Image.open(f['file']).convert('RGB').quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for f in frames]
out[0].save(sys.argv[1], save_all=True, append_images=out[1:], duration=[f['ms'] for f in frames], loop=0, disposal=1)
print('wrote %s: %.1f s' % (sys.argv[1], sum(f['ms'] for f in frames) / 1000))
