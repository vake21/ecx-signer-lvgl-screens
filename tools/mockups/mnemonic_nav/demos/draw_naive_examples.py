"""Draw one standalone panel per skip-inactive-letters example (naive_examples.json),
numbered in thread order.

Each panel states its rule, so it can be posted on its own. Panels are 16:9, laid out in
1200x675 base units and rendered at SCALE.
"""
import json
import math
import os

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
OUT_DIR = os.path.join(REPO, 'review', 'mnemonic_nav', 'skip-thread')
FONTS = os.path.join(HERE, '..', 'fonts') + '/'
DEJAVU = '/usr/share/fonts/truetype/dejavu/'

SCALE = 1.6                                  # 1200x675 base units -> 1920x1080 pixels
WIDTH, HEIGHT, MARGIN = 1200, 675, 48

BG, LINE = (22, 22, 22), (52, 52, 52)
TEXT, DIM = (232, 232, 232), (160, 160, 160)
KEY_ON, KEY_OFF, LABEL_ON, LABEL_OFF = (44, 44, 44), (20, 20, 20), (232, 232, 232), (85, 85, 85)
ACCENT, TARGET = (255, 159, 10), (48, 209, 88)

KW, KH = 55, 80                              # the 240x240 keys (18x27) at about 3x
GAP = 12                                     # the real 2 px gap is 6 here; widened for arrows
BOARD_W, BOARD_H = 6 * KW + 5 * GAP, 5 * KH + 4 * GAP
SCREEN_PAD = 24
LANE = 26                                    # spacing between arrows sharing a line
HEAD = 18                                    # arrowhead length, shorter on short arrows
BADGE_R = 15
CLEAR = 6                                    # arrows start/end this far from a glyph's edge
WRAP_OUT = 14                                # a wrapping arrow's reach past the board's edge
TARGET_TRIM = 26                             # the target line stops this short of each key's center

LETTERS = 'abcdefghijklmnopqrstuvwxyz'
KEYS = dict((c, (i // 6, i % 6, 1)) for i, c in enumerate(LETTERS))
KEYS['DEL'] = (4, 2, 2)

# Keyed by the rules a panel speaks for, joined with '+'.
RULES = {
    'rowFirst': ('PR #1012: nearest row first',
                 '↑ ↓ go to the nearest row that has any active letter, then to the closest '
                 'letter in that row (ties go left). ← → go to the next active letter in the '
                 'same row, wrapping around. This is SeedSigner PR #1012.'),
    'nearestKey': ('PR #1012, modified: nearest letter',
                   'Like PR #1012, but each arrow goes to the nearest active letter on that side, '
                   'in any row, instead of to the nearest row (distance is rows plus columns). '
                   'Ties go to the letter more in line with the press.'),
    'columnFirst': ('Column first, then nearest row',
                    '↑ ↓ go straight up or down to the next active letter in the column, or, if '
                    'the column has none that way, to the nearest row that has one. ← → go to the '
                    'next active letter in the row, wrapping around; with nothing else in the row, '
                    '→ moves on to the next row and ← back to the previous one.'),
}
SLUGS = {'rowFirst': 'pr1012', 'nearestKey': 'nearest-letter', 'columnFirst': 'column-first'}

CAPTIONS = {
    ('rowFirst', 'r', 'o'): ('← (1 press). Without skipping, it takes 3.',
                             '← skips the dimmed q and p and lands on o, the next active letter in '
                             'the row. On the released keyboard, the cursor stops on each of them.'),
    ('rowFirst', 'r', 'e'): ('↑ → ↑ → (4 presses), and the first → goes left.',
                             'Nothing active sits to the right of i, so → wraps around to h (after '
                             'pr or tr, it does nothing). ↑ from h lands on a, the closest letter '
                             'above, and only then does → reach e. Without skipping, ↑ ↑ ← takes 3.'),
    ('nearestKey', 'b', 'e'): ('→ → ← (3 presses), though e is in the same row.',
                               'e is 3 keys to the right, but i is only 2 steps away, one over and one '
                               'down, so → drops to i. The next → goes on to l, and ← comes back up to '
                               'e. PR #1012 gets there with one →.'),
    ('nearestKey', 'r', 'e'): ('↑ (1 press) lands on e.',
                               'e is 3 steps away (one over, two up) and i is 4 (three over, one up), '
                               'so ↑ goes straight to e. PR #1012 needed 4 presses.'),
    ('nearestKey', 'w', 'e'): ('↑ (1 press) lands on r, not e.',
                               'e is straight above w, and ↑ is the only press toward it. But r, a '
                               "diagonal neighbor, is 2 steps away, against e's 3, so ↑ stops there. "
                               'Without skipping, ↑ ↑ ↑ goes straight up.'),
    ('columnFirst', 'd', 'i'): ('↓ or ←: both land farther from i.',
                                'i is one key down and to the left. ↓ runs straight down the column, '
                                'past three dimmed keys, to DEL. ← slides along the row, past '
                                "i's column, to a. PR #1012 reaches i with one ↓."),
}


class Pen:
    """ImageDraw in base units: scales coordinates, widths, radii, and font sizes."""

    def __init__(self, img):
        self.draw = ImageDraw.Draw(img)
        self.fonts = {}

    def font(self, name, size):
        key = (name, size)
        if key not in self.fonts:
            self.fonts[key] = ImageFont.truetype(name, round(size * SCALE))
        return self.fonts[key]

    @staticmethod
    def _xy(points):
        return [(x * SCALE, y * SCALE) for x, y in points]

    def rect(self, box, radius, fill=None, outline=None, width=1):
        self.draw.rounded_rectangle([v * SCALE for v in box], radius=radius * SCALE, fill=fill, outline=outline,
                                    width=max(1, round(width * SCALE)))

    def line(self, points, fill, width):
        self.draw.line(self._xy(points), fill=fill, width=round(width * SCALE), joint='curve')

    def polygon(self, points, fill):
        self.draw.polygon(self._xy(points), fill=fill)

    def ellipse(self, box, fill, outline=None, width=1):
        self.draw.ellipse([v * SCALE for v in box], fill=fill, outline=outline, width=round(width * SCALE))

    def text(self, xy, text, font, fill, anchor='la'):
        self.draw.text((xy[0] * SCALE, xy[1] * SCALE), text, font=font, fill=fill, anchor=anchor)

    def length(self, text, font):
        return self.draw.textlength(text, font=font) / SCALE


def wrap(pen, text, font, width):
    lines, line = [], ''
    for word in text.split(' '):
        trial = (line + ' ' + word).strip()
        if line and pen.length(trial, font) > width:
            lines.append(line)
            line = word
        else:
            line = trial
    return lines + [line]


def paragraph(pen, x, y, text, font, fill, width, leading):
    for line in wrap(pen, text, font, width):
        pen.text((x, y), line, font, fill)
        y += leading
    return y


def key_rect(origin, key):
    row, col, span = KEYS[key]
    x = origin[0] + col * (KW + GAP)
    y = origin[1] + row * (KH + GAP)
    return (x, y, x + span * KW + (span - 1) * GAP, y + KH)


def center(rect):
    return ((rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2)


_extents = {}


def clearance(key, side):
    """Distance from a key's center to where an arrow on that side starts or ends: just
    past the glyph's edge, so arrows between neighbors keep some length."""
    if key not in _extents:
        if key == 'DEL':
            _extents[key] = (-22, -15, 22, 15)       # the icon drawn by draw_del_icon
        else:
            font = ImageFont.truetype(FONTS + 'Inconsolata-SemiBold.ttf', round(50 * SCALE))
            _extents[key] = tuple(v / SCALE for v in font.getbbox(key, anchor='mm'))
    left, top, right, bottom = _extents[key]
    return CLEAR + dict(left=-left, top=-top, right=right, bottom=bottom)[side]


def draw_del_icon(pen, rect, color):
    cx, cy = center(rect)
    w, h = 44, 30
    left, top = cx - w / 2, cy - h / 2
    pen.polygon([(left, cy), (left + 12, top), (left + w, top), (left + w, top + h), (left + 12, top + h)], color)
    x0, x1 = left + 20, left + 34
    pen.line([(x0, cy - 7), (x1, cy + 7)], KEY_ON, 4)
    pen.line([(x0, cy + 7), (x1, cy - 7)], KEY_ON, 4)


def dashed_line(pen, a, b, color, width=3, dash=12, gap=9):
    length = math.dist(a, b)
    if length == 0:
        return
    ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
    pos = 0
    while pos < length:
        end = min(pos + dash, length)
        pen.line([(a[0] + ux * pos, a[1] + uy * pos), (a[0] + ux * end, a[1] + uy * end)], color, width)
        pos = end + gap


def badge(pen, point, number):
    r = BADGE_R
    pen.ellipse([point[0] - r, point[1] - r, point[0] + r, point[1] + r], ACCENT, (0, 0, 0), 3)
    pen.text(point, str(number), pen.font(DEJAVU + 'DejaVuSans-Bold.ttf', 18), (0, 0, 0), 'mm')


def corner(p, q, r, radius=14, steps=8):
    """Points rounding the corner at q on the path p -> q -> r."""
    d1 = (q[0] - p[0], q[1] - p[1])
    l1 = math.hypot(*d1)
    d2 = (r[0] - q[0], r[1] - q[1])
    l2 = math.hypot(*d2)
    rad = min(radius, l1 / 2, l2 / 2)
    a = (q[0] - d1[0] / l1 * rad, q[1] - d1[1] / l1 * rad)
    b = (q[0] + d2[0] / l2 * rad, q[1] + d2[1] / l2 * rad)
    return [((1 - t) ** 2 * a[0] + 2 * (1 - t) * t * q[0] + t ** 2 * b[0],
             (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * q[1] + t ** 2 * b[1]) for t in [i / steps for i in range(steps + 1)]]


def stroke(pen, points, head=True):
    """An orange path with a dark edge and, unless head is False, an arrowhead on its last
    segment."""
    if not head:
        pen.line(points, (0, 0, 0), 13)
        pen.line(points, ACCENT, 7)
        return
    (x1, y1), (x2, y2) = points[-2], points[-1]
    length = math.dist((x1, y1), (x2, y2))
    ux, uy = (x2 - x1) / length, (y2 - y1) / length
    px, py = -uy, ux
    head = max(10, min(HEAD, 0.55 * length))
    base = (x2 - ux * head, y2 - uy * head)
    body = points[:-1] + [base]
    pen.line(body, (0, 0, 0), 13)
    pen.polygon([(x2 + ux * 3, y2 + uy * 3), (base[0] + px * 14 - ux * 3, base[1] + py * 14 - uy * 3),
                 (base[0] - px * 14 - ux * 3, base[1] - py * 14 - uy * 3)], (0, 0, 0))
    pen.line(body, ACCENT, 7)
    pen.polygon([(x2, y2), (base[0] + px * 10, base[1] + py * 10), (base[0] - px * 10, base[1] - py * 10)], ACCENT)


def plan_arrow(origin, step):
    """The runs of one press. The arrow leaves the key the way it was pressed. A vertical
    press that lands in another column turns once, on the landing row, and enters the
    landing key from the side facing where it came from; a sideways press that lands in
    another row turns once, in the landing column, and enters from above or below. A
    sideways press that wraps around the row leaves past the board's far edge and comes
    back in from the near one (two runs marked wrap).

    Returns a list of runs: dicts with axis ('h' runs along a row, 'v' down a column),
    base (the row's center y or the column's center x), the span along the run, and kind
    (for ordering lanes: which way the arrow arrived or turns)."""
    ra, rb = key_rect(origin, step['from']), key_rect(origin, step['to'])
    (ax, ay), (bx, by) = center(ra), center(rb)
    d = step['dir']
    if d in ('left', 'right'):
        sign = 1 if d == 'right' else -1
        near, far = ('right', 'left') if sign > 0 else ('left', 'right')
        x0 = ax + sign * clearance(step['from'], near)
        if abs(ay - by) < 1 and (bx - ax) * sign < 0:
            exit_x, entry_x = origin[0] + BOARD_W + WRAP_OUT, origin[0] - WRAP_OUT
            if sign < 0:
                exit_x, entry_x = entry_x, exit_x
            x1 = bx - sign * clearance(step['to'], far)
            return [{'axis': 'h', 'base': ay, 'span': (x0, exit_x), 'kind': 0, 'wrap': True},
                    {'axis': 'h', 'base': ay, 'span': (entry_x, x1), 'kind': 0, 'wrap': True}]
        if abs(ay - by) < 1:
            x1 = bx - sign * clearance(step['to'], far)
            return [{'axis': 'h', 'base': ay, 'span': (x0, x1), 'kind': 0}]
        vsign = 1 if by > ay else -1
        return [{'axis': 'h', 'base': ay, 'span': (x0, bx), 'kind': -1 if vsign < 0 else 1},
                {'axis': 'v', 'base': bx, 'span': (ay, by - vsign * clearance(step['to'], 'top' if vsign > 0 else 'bottom')),
                 'kind': -2 if sign > 0 else 2}]
    sign = 1 if d == 'down' else -1
    y0 = ay + sign * clearance(step['from'], 'bottom' if sign > 0 else 'top')
    lo, hi = max(ra[0], rb[0]), min(ra[2], rb[2])
    if hi - lo > 1:
        # The keys share a column (DEL spans two): go straight, in a shared column.
        x = ax if lo <= ax <= hi else bx if lo <= bx <= hi else (lo + hi) / 2
        y1 = by - sign * clearance(step['to'], 'top' if sign > 0 else 'bottom')
        return [{'axis': 'v', 'base': x, 'span': (y0, y1), 'kind': 0 if d == 'down' else 1}]
    hsign = 1 if bx > ax else -1
    return [{'axis': 'v', 'base': ax, 'span': (y0, by), 'kind': -2 if hsign < 0 else 2},
            {'axis': 'h', 'base': by, 'span': (ax, bx - hsign * clearance(step['to'], 'left' if hsign > 0 else 'right')),
             'kind': -1 if d == 'down' else 1}]


def assign_lanes(arrows):
    """Offset runs that would overlap on the same row or column line. Along a row, arrows
    that came down sit above straight ones and arrows that came up sit below; down a
    column, arrows turning left sit left of straight ones and arrows turning right sit
    right. Each run gets an 'offset' across its line."""
    runs = [run for arrow in arrows for run in arrow]
    for run in runs:
        run['offset'] = 0
    for run in runs:
        lo, hi = sorted(run['span'])
        group = [run]
        for other in runs:
            if other is run or other['axis'] != run['axis'] or abs(other['base'] - run['base']) > 1:
                continue
            olo, ohi = sorted(other['span'])
            if min(hi, ohi) - max(lo, olo) > 4:
                group.append(other)
        if len(group) > 1:
            group.sort(key=lambda r: (r['kind'], runs.index(r)))
            for slot, member in enumerate(group):
                member['offset'] = (slot - (len(group) - 1) / 2) * LANE
    # Both halves of a wrap share one lane, so the exit and the re-entry line up.
    for arrow in arrows:
        if arrow[0].get('wrap'):
            arrow[1]['offset'] = arrow[0]['offset']


def run_line(run):
    """A run's two end points, lane offset applied."""
    across = run['base'] + run['offset']
    if run['axis'] == 'h':
        return (run['span'][0], across), (run['span'][1], across)
    return (across, run['span'][0]), (across, run['span'][1])


def draw_arrow(pen, runs):
    if runs[0].get('wrap'):
        stroke(pen, list(run_line(runs[0])), head=False)
        stroke(pen, list(run_line(runs[1])))
        return
    if len(runs) == 1:
        points = list(run_line(runs[0]))
    else:
        first, second = runs
        start, end = run_line(first)[0], run_line(second)[1]
        turn = (start[0], end[1]) if first['axis'] == 'v' else (end[0], start[1])
        points = [start] + corner(start, turn, end) + [end]
    stroke(pen, points)


def badge_spot(runs, placed, board_center_x):
    """Where an arrow's number goes: on its longest run, clear of the arrowhead and of
    badges already placed; beside the arrow when no run is long enough to carry it."""
    candidates = []
    visible = 18                             # arrow body left showing on each side
    for run in sorted(runs, key=lambda r: -abs(r['span'][1] - r['span'][0])):
        a, b = run_line(run)
        length = math.dist(a, b)
        tail = HEAD if run is runs[-1] else 0
        for t in (0.5, 0.35, 0.65, 0.25, 0.75):
            if t * length - BADGE_R >= visible and (1 - t) * length - BADGE_R - tail >= visible:
                candidates.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    for run in runs:
        (ax, ay), (bx, by) = run_line(run)
        mid = ((ax + bx) / 2, (ay + by) / 2)
        if run['axis'] == 'v':
            # Away from the turn if the arrow turns onto a row, otherwise toward the
            # board's middle.
            last = runs[-1]
            turn = last['span'][1] - last['span'][0] if len(runs) > 1 and last['axis'] == 'h' else 0
            side = -1 if turn > 0 else 1 if turn < 0 else 1 if mid[0] < board_center_x else -1
            candidates += [(mid[0] + side * 27, mid[1]), (mid[0] - side * 27, mid[1])]
        else:
            candidates += [(mid[0], mid[1] - 27), (mid[0], mid[1] + 27)]
    for spot in candidates:
        if all(math.dist(spot, other) >= 2 * BADGE_R + 1 for other in placed):
            return spot
    return candidates[0]


def draw_keyboard(pen, ex, origin):
    active = set(ex['active'])
    key_font = pen.font(FONTS + 'Inconsolata-SemiBold.ttf', 50)
    for key in KEYS:
        rect = key_rect(origin, key)
        on = key == 'DEL' or key in active
        pen.rect(rect, 8, fill=KEY_ON if on else KEY_OFF)
        if key == 'DEL':
            draw_del_icon(pen, rect, ACCENT)
        else:
            pen.text(center(rect), key, key_font, LABEL_ON if on else LABEL_OFF, 'mm')

    start, target = key_rect(origin, ex['start']), key_rect(origin, ex['target'])
    pen.rect(start, 8, outline=ACCENT, width=4)
    pen.rect([target[0] - 5, target[1] - 5, target[2] + 5, target[3] + 5], 11, outline=TARGET, width=5)
    # The target line starts and ends clear of both letters, so it never strikes a glyph.
    (ax, ay), (bx, by) = center(start), center(target)
    length = math.dist((ax, ay), (bx, by))
    ux, uy, trim = (bx - ax) / length, (by - ay) / length, min(TARGET_TRIM, length / 3)
    dashed_line(pen, (ax + ux * trim, ay + uy * trim), (bx - ux * trim, by - uy * trim), (210, 210, 210))

    arrows = [plan_arrow(origin, step) for step in ex['steps']]
    assign_lanes(arrows)
    for runs in arrows:
        draw_arrow(pen, runs)
    # Alternatives have no order, so they get no numbers.
    if not ex['options']:
        placed = []
        board_center_x = origin[0] + BOARD_W / 2
        for runs in arrows:
            placed.append(badge_spot(runs, placed, board_center_x))
        for number, spot in enumerate(placed, 1):
            badge(pen, spot, number)


def words_note(ex):
    legs = ex['legWords']
    count = sum(len(words) for _, words in legs)
    if count == 1:
        return legs[0][1][0]
    sample = ex['sample'] or ([words[0] for _, words in legs[:3]] if len(legs) > 1 else legs[0][1][:3])
    if count <= len(sample):
        return ', '.join(sample)
    return '%d words: %s, …' % (count, ', '.join(sample))


def draw_legend(pen, x, y, options=False):
    font = pen.font(DEJAVU + 'DejaVuSans.ttf', 16)
    dashed_line(pen, (x, y + 14), (x + 46, y + 14), (210, 210, 210))
    pen.text((x + 56, y + 14), 'where the target is', font, DIM, 'lm')
    x2 = x + 250
    pen.line([(x2, y + 14), (x2 + 34, y + 14)], ACCENT, 7)
    pen.polygon([(x2 + 48, y + 14), (x2 + 32, y + 4), (x2 + 32, y + 24)], ACCENT)
    pen.text((x2 + 60, y + 14), 'presses toward the target' if options else 'presses, in order', font, DIM, 'lm')
    y += 36
    for i, (fill, outline, label) in enumerate([(KEY_OFF, ACCENT, 'cursor after typing'),
                                                (KEY_ON, TARGET, 'target letter'),
                                                (KEY_OFF, LINE, 'inactive (dimmed)')]):
        sx = x + (0, 200, 365)[i]
        pen.rect([sx, y, sx + 20, y + 28], 5, fill=fill, outline=outline, width=3 if outline != LINE else 2)
        pen.text((sx + 30, y + 14), label, font, DIM, 'lm')


def panel(ex, label):
    img = Image.new('RGB', (round(WIDTH * SCALE), round(HEIGHT * SCALE)), BG)
    pen = Pen(img)

    # The keyboard on a black screen, left, vertically centered.
    screen_w, screen_h = BOARD_W + 2 * SCREEN_PAD, BOARD_H + 2 * SCREEN_PAD
    sx, sy = MARGIN, (HEIGHT - screen_h) / 2
    pen.rect([sx, sy, sx + screen_w, sy + screen_h], 12, fill=(0, 0, 0))
    draw_keyboard(pen, ex, (sx + SCREEN_PAD, sy + SCREEN_PAD))

    # The text column, right.
    x = sx + screen_w + MARGIN
    width = WIDTH - MARGIN - x
    kind = '+'.join(ex['rules'])
    name, rule = RULES[kind]
    y = sy - 4
    pen.text((x, y), name.upper(), pen.font(DEJAVU + 'DejaVuSans-Bold.ttf', 19), ACCENT)
    y = paragraph(pen, x, y + 34, rule, pen.font(DEJAVU + 'DejaVuSans.ttf', 17), DIM, width, 25)
    y += 16
    pen.line([(x, y), (x + width, y)], LINE, 1)
    y += 26
    pen.text((x, y), 'after "%s", reach %s' % (ex['prefix'], ex['target']),
             pen.font(DEJAVU + 'DejaVuSansMono-Bold.ttf', 34), TEXT)
    y = paragraph(pen, x, y + 50, words_note(ex), pen.font(DEJAVU + 'DejaVuSans.ttf', 17), DIM, width, 25)
    y += 22

    route, why = CAPTIONS[(kind, ex['prefix'], ex['target'])]
    y = paragraph(pen, x, y, route, pen.font(DEJAVU + 'DejaVuSans-Bold.ttf', 21), TEXT, width, 30)
    y = paragraph(pen, x, y + 8, why, pen.font(DEJAVU + 'DejaVuSans.ttf', 19), DIM, width, 28)

    legend_y = sy + screen_h - 64
    if y > legend_y - 16:
        print('  warning: text overlaps the legend by', round(y - legend_y + 16), 'units')
    draw_legend(pen, x, legend_y, ex['options'])

    name = '%s-%s-after-%s-reach-%s.png' % (label, SLUGS[kind], ex['prefix'], ex['target'])
    img.save(os.path.join(OUT_DIR, name))
    print('wrote', os.path.join(OUT_DIR, name), img.size)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for name in os.listdir(OUT_DIR):
        if name.endswith('.png'):
            os.remove(os.path.join(OUT_DIR, name))
    examples = json.load(open(os.path.join(HERE, 'naive_examples.json')))
    # A grouped example shares the previous panel's number; shared numbers get letters.
    numbers = []
    for ex in examples:
        numbers.append(numbers[-1] if ex['group'] and numbers else (numbers[-1] if numbers else 0) + 1)
    for i, ex in enumerate(examples):
        shared = [j for j, n in enumerate(numbers) if n == numbers[i]]
        letter = 'abcdefgh'[shared.index(i)] if len(shared) > 1 else ''
        panel(ex, '%d%s' % (numbers[i], letter))


if __name__ == '__main__':
    main()
