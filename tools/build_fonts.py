#!/usr/bin/env python3
"""Build self-hosted font files from GitHub repositories.

    pip install fonttools brotli uharfbuzz
    python tools/build_fonts.py tools/candidates.json build/

For every entry it downloads one font file and the licence at a pinned commit,
checks the licence, and writes:

    build/<slug>/<slug>.woff2   original font, only WOFF2-compressed (never subset)
    build/<slug>/name.svg       the family name as outlines, for the list
    build/<slug>/OFL.txt        licence text from the repository
    build/index.json            data for the app
    build/rejected.json         entries that failed, with the reason

Rule: a font passes only if the repository AND the font file do not contradict each other.
"""
import io, json, re, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

POLISH = "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ"
OFL = re.compile(r"open\s?font\s?licen[cs]e|openfontlicense|scripts\.sil\.org/ofl|\bofl\b", re.I)
BASE = dict(zip(POLISH, "acelnoszzACELNOSZZ"))
EMBEDDING = {2: "restricted", 4: "preview and print", 8: "editable"}


def fetch(repo, sha, path):
    url = f"https://raw.githubusercontent.com/{repo}/{sha}/{urllib.parse.quote(path)}"
    with urllib.request.urlopen(url, timeout=60) as res:
        return res.read()


def check_licence(text, font):
    """Return (reason for rejection or None, notes for a human)."""
    name = lambda i: (font["name"].getDebugName(i) or "").strip()
    if not OFL.search(text):
        return "licence file in the repository is not the OFL", []
    inside = f"{name(13)} {name(14)}".strip()
    if inside and not OFL.search(inside):
        return f"font file names another licence: {inside[:160]}", []
    notes = []
    if not inside:
        notes.append("font file carries no licence information")
    bits = font["OS/2"].fsType & 0xF
    if bits:
        notes.append(f"embedding flag in the font: {EMBEDDING.get(bits, bits)}")
    return None, notes


def fake_polish(font):
    """Polish letters that exist in the font but look exactly like the plain letter."""
    glyphs, cmap = font.getGlyphSet(), font.getBestCmap()

    def outline(char):
        pen = SVGPathPen(glyphs)
        glyphs[cmap[ord(char)]].draw(pen)
        return pen.getCommands()

    return "".join(c for c in POLISH if outline(c) in ("", outline(BASE[c])))


def name_svg(data, font, text):
    face = hb.Face(data)
    hbf = hb.Font(face)
    location = {}
    if "fvar" in font:
        for axis in font["fvar"].axes:
            if axis.axisTag == "wght":
                location["wght"] = min(max(400, axis.minValue), axis.maxValue)
        hbf.set_variations(location)
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(hbf, buf)
    glyphs, order = font.getGlyphSet(location=location or None), font.getGlyphOrder()
    scale = 1000 / font["head"].unitsPerEm
    x, path = 0, []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        pen = SVGPathPen(glyphs, ntos=lambda v: str(round(v)))
        glyphs[order[info.codepoint]].draw(TransformPen(
            pen, (scale, 0, 0, -scale, (x + pos.x_offset) * scale, -pos.y_offset * scale)))
        path.append(pen.getCommands())
        x += pos.x_advance
    label = text.replace("&", "&amp;").replace("<", "&lt;")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -1000 {round(x * scale) + 80} 1400" '
            f'role="img" aria-label="{label}"><path fill="currentColor" d="{"".join(path)}"/></svg>')


def build(entry, out):
    raw = fetch(entry["repo"], entry["sha"], entry["file"])
    licence = fetch(entry["repo"], entry["sha"], entry["licence"]).decode("utf-8", "replace")
    font = TTFont(io.BytesIO(raw))
    reason, notes = check_licence(licence, font)
    missing = "".join(c for c in POLISH if ord(c) not in font.getBestCmap())
    if not reason and missing:
        reason = f"missing Polish characters: {missing}"
    fake = "" if missing else fake_polish(font)
    if not reason and fake:
        reason = f"Polish characters without their accents: {fake}"
    if reason:
        return None, {**entry, "reason": reason}

    folder = out / entry["slug"]
    folder.mkdir(parents=True, exist_ok=True)
    woff2 = raw
    if font.flavor != "woff2":
        buf = io.BytesIO()
        font.flavor = "woff2"
        font.save(buf)
        woff2 = buf.getvalue()
    # HarfBuzz reads plain OpenType, so undo the compression in memory only
    plain, font = io.BytesIO(), TTFont(io.BytesIO(woff2))
    font.flavor = None
    font.save(plain)
    (folder / f"{entry['slug']}.woff2").write_bytes(woff2)
    (folder / "name.svg").write_text(
        name_svg(plain.getvalue(), TTFont(io.BytesIO(plain.getvalue())), entry["family"]), "utf-8")
    (folder / "OFL.txt").write_text(licence, "utf-8")

    axes = {a.axisTag: [a.minValue, a.maxValue] for a in font["fvar"].axes} if "fvar" in font else {}
    name = lambda i: (font["name"].getDebugName(i) or "").strip()
    return {
        "slug": entry["slug"], "family": entry["family"], "kind": entry["kind"],
        "author": entry.get("author") or name(9) or name(8), "copyright": name(0),
        "repo": f"https://github.com/{entry['repo']}", "commit": entry["sha"], "file": entry["file"],
        "licence": "OFL-1.1", "reservedName": bool(re.search(
            "reserved font name", licence.split("PREAMBLE")[0].split("-----")[0] + name(0), re.I)),
        "axes": axes, "kb": round(len(woff2) / 1024), "notes": notes,
    }, None


def main():
    entries = json.loads(Path(sys.argv[1]).read_text("utf-8"))
    out = Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)

    def safe(entry):
        try:
            return build(entry, out)
        except Exception as err:  # one broken repository must not stop the batch
            return None, {**entry, "reason": f"{type(err).__name__}: {err}"}

    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(safe, entries))
    good = [r[0] for r in results if r[0]]
    bad = [r[1] for r in results if r[1]]
    dump = lambda p, d: (out / p).write_text(json.dumps(d, ensure_ascii=False, indent=1), "utf-8")
    dump("index.json", good)
    dump("rejected.json", bad)
    print(f"{len(good)} ok, {len(bad)} rejected")
    for b in bad:
        print(f"  {b['family']}: {b['reason']}")


if __name__ == "__main__":
    main()
