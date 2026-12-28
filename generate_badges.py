"""Draw the README badges as pixel-art SVGs. CI runs this after each push to main."""
import argparse
import random
import re
from pathlib import Path

SCALE = 2           # px per font pixel
HEIGHT = 28         # px
PAD = 10            # px
DIVIDER = 12        # px

PLATE = "#0b0b0f"
PLATE_LINE = "#101016"
VALUE_PLATE = "#1a090d"
VALUE_LINE = "#220b11"
GRIT = "#2b2b34"
VALUE_GRIT = "#4a1420"
FRAME = "#7a1c2a"
RED = "#ff3b4e"
RED_WORN = "#b32637"
WHITE = "#ece8e1"
WHITE_WORN = "#9a968f"
SHADOW = "#5c1420"

# 5x7 glyphs, one row per group, "1" = lit
FONT = {
    "A": "01110 10001 10001 11111 10001 10001 10001",
    "B": "11110 10001 10001 11110 10001 10001 11110",
    "C": "01111 10000 10000 10000 10000 10000 01111",
    "D": "11110 10001 10001 10001 10001 10001 11110",
    "E": "11111 10000 10000 11110 10000 10000 11111",
    "F": "11111 10000 10000 11110 10000 10000 10000",
    "G": "01111 10000 10000 10011 10001 10001 01111",
    "H": "10001 10001 10001 11111 10001 10001 10001",
    "I": "11111 00100 00100 00100 00100 00100 11111",
    "J": "00111 00001 00001 00001 10001 10001 01110",
    "K": "10001 10010 10100 11000 10100 10010 10001",
    "L": "10000 10000 10000 10000 10000 10000 11111",
    "M": "10001 11011 10101 10101 10001 10001 10001",
    "N": "10001 11001 10101 10101 10011 10001 10001",
    "O": "01110 10001 10001 10001 10001 10001 01110",
    "P": "11110 10001 10001 11110 10000 10000 10000",
    "Q": "01110 10001 10001 10001 10101 10010 01101",
    "R": "11110 10001 10001 11110 10100 10010 10001",
    "S": "01111 10000 10000 01110 00001 00001 11110",
    "T": "11111 00100 00100 00100 00100 00100 00100",
    "U": "10001 10001 10001 10001 10001 10001 01110",
    "V": "10001 10001 10001 10001 10001 01010 00100",
    "W": "10001 10001 10001 10101 10101 11011 10001",
    "X": "10001 10001 01010 00100 01010 10001 10001",
    "Y": "10001 10001 01010 00100 00100 00100 00100",
    "Z": "11111 00001 00010 00100 01000 10000 11111",
    "0": "01110 10001 10011 10101 11001 10001 01110",
    "1": "00100 01100 00100 00100 00100 00100 01110",
    "2": "01110 10001 00001 00110 01000 10000 11111",
    "3": "11110 00001 00001 01110 00001 00001 11110",
    "4": "10010 10010 10010 11111 00010 00010 00010",
    "5": "11111 10000 11110 00001 00001 10001 01110",
    "6": "01110 10000 10000 11110 10001 10001 01110",
    "7": "11111 00001 00010 00100 00100 00100 00100",
    "8": "01110 10001 10001 01110 10001 10001 01110",
    "9": "01110 10001 10001 01111 00001 00001 01110",
    ".": "0 0 0 0 0 0 1",
    "-": "000 000 000 111 000 000 000",
    "/": "00001 00001 00010 00100 01000 10000 10000",
    " ": "00 00 00 00 00 00 00",
    "?": "01110 10001 00001 00110 00100 00000 00100",
}


def text_pixels(text):
    """Return (lit font pixels as (x, y), width), both in font pixels."""
    lit, x = [], 0
    for char in text.upper():
        rows = FONT.get(char, FONT["?"]).split()
        lit += [(x + i, y) for y, row in enumerate(rows) for i, bit in enumerate(row) if bit == "1"]
        x += len(rows[0]) + 1
    return lit, max(x - 1, 0)


def draw_text(grid, lit, left, colour, worn, rng, shadow=None):
    top = (HEIGHT - 7 * SCALE) // 2
    cells = [(left + x * SCALE + i, top + y * SCALE + j)
             for x, y in lit for i in range(SCALE) for j in range(SCALE)]
    if shadow:
        for x, y in cells:
            grid[y + 1][x + 1] = shadow
    for x, y in cells:
        grid[y][x] = worn if rng.random() < 0.06 else colour


def render_badge(label, value, alert=False):
    rng = random.Random(label)
    label_lit, label_width = text_pixels(label)
    value_lit, value_width = text_pixels(value)
    split = PAD + label_width * SCALE + PAD
    width = split + DIVIDER + value_width * SCALE + PAD

    grid = []
    for y in range(HEIGHT):
        edge = split + (HEIGHT - y) * DIVIDER // HEIGHT
        row = []
        for x in range(width):
            in_value = x >= edge
            line = y % 3 == 0
            if in_value and alert:
                colour = RED_WORN if line or rng.random() < 0.04 else RED
            elif in_value:
                colour = VALUE_LINE if line else VALUE_PLATE
                colour = VALUE_GRIT if rng.random() < 0.03 else colour
            else:
                colour = PLATE_LINE if line else PLATE
                colour = GRIT if rng.random() < 0.03 else colour
            if edge - 3 <= x < edge:
                colour = RED if rng.random() > 0.12 else FRAME
            row.append(colour)
        grid.append(row)

    draw_text(grid, label_lit, PAD, WHITE, WHITE_WORN, rng, SHADOW)
    if alert:
        draw_text(grid, value_lit, split + DIVIDER, PLATE, PLATE, rng)
    else:
        draw_text(grid, value_lit, split + DIVIDER, RED, RED_WORN, rng, SHADOW)

    for x in range(width):
        grid[0][x] = grid[-1][x] = FRAME
    for y in range(HEIGHT):
        grid[y][0] = grid[y][-1] = FRAME
    chip_edges(grid, rng)
    return to_svg(grid, f"{label}: {value}")


def chip_edges(grid, rng):
    width = len(grid[0])
    for row in (0, HEIGHT - 1):
        x = 0
        while x < width:
            run = rng.randint(1, 5) if rng.random() < 0.06 else 0
            for i in range(x, min(x + run, width)):
                grid[row][i] = None
            x += run + 1
    for y in range(HEIGHT):
        for x in (0, width - 1):
            if rng.random() < 0.1:
                grid[y][x] = None
    for top in (True, False):
        for left in (True, False):
            size = rng.randint(2, 5)
            for j in range(size):
                for i in range(size - j):
                    y = j if top else HEIGHT - 1 - j
                    x = i if left else width - 1 - i
                    grid[y][x] = None


def to_svg(grid, title):
    width = len(grid[0])
    paths = {}
    for y, row in enumerate(grid):
        x = 0
        while x < width:
            end = x
            while end < width and row[end] == row[x]:
                end += 1
            if row[x]:
                paths.setdefault(row[x], []).append(f"M{x} {y}h{end - x}v1H{x}z")
            x = end
    title = title.replace("&", "&amp;").replace("<", "&lt;")
    body = "".join(f'<path fill="{c}" d="{"".join(d)}"/>' for c, d in paths.items())
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{HEIGHT}" '
            f'viewBox="0 0 {width} {HEIGHT}" shape-rendering="crispEdges" role="img">'
            f'<title>{title}</title>{body}</svg>\n')


def tests_badge(log, ci_passed):
    """Return (value, alert) from unittest's closing summary."""
    ran = re.findall(r"\bRan (\d+) tests?\b", log)
    verdict = re.findall(r"\b(OK|FAILED)\b(?: \(([^)]*)\))?", log)
    if not ran or not verdict:
        return "unknown", not ci_passed
    total = int(ran[-1])
    status, detail = verdict[-1]
    counts = {k: int(n) for k, n in re.findall(r"([a-z ]+)=(\d+)", detail)}
    counts = {k.strip(): n for k, n in counts.items()}
    total -= counts.get("skipped", 0)
    bad = sum(counts.get(k, 0) for k in ("failures", "errors", "unexpected successes"))
    if status == "FAILED":
        return f"{max(total - bad, 0)}/{total}", True
    return f"{total} passing", False


def license_name(path):
    first = Path(path).read_text(encoding="utf-8").strip().splitlines()[0]
    return re.sub(r"\s+license$", "", first.strip(), flags=re.IGNORECASE)


def build_badges(ci_result, log, python_version, licence):
    passed = ci_result == "success"
    tests, tests_alert = tests_badge(log, passed)
    return {
        "ci": render_badge("CI", "passing" if passed else "failing", not passed),
        "tests": render_badge("TESTS", tests, tests_alert),
        "python": render_badge("PYTHON", python_version or "unknown"),
        "license": render_badge("LICENSE", licence),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ci-result", required=True, help="GitHub job result, e.g. success or failure")
    parser.add_argument("--test-log", required=True, help="File holding unittest output")
    parser.add_argument("--python-version", default="")
    parser.add_argument("--output", required=True, help="Folder for the SVGs")
    args = parser.parse_args()

    log = Path(args.test_log).read_text(encoding="utf-8", errors="replace")
    licence = license_name(Path(__file__).with_name("LICENSE"))
    out = Path(args.output)
    out.mkdir(parents=True, exist_ok=True)
    for name, svg in build_badges(args.ci_result, log, args.python_version, licence).items():
        (out / f"{name}.svg").write_text(svg, encoding="utf-8")


if __name__ == "__main__":
    main()
