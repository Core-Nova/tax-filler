"""Build docs/demo/firm-workspace-v2.html from firm-workspace.html.

Feature layers named v2-<feature>.js and v2-<feature>.css next to v2.js are included automatically.

Usage: python make_v2.py <v1 path> <v2 block js> <v2 block css> <out path> [--accept]

v2.js replaces some v1 screens and helpers whole (REPLACED below). A later change to one of them in v1 would
not reach v2, so the build compares each with the copy v2 was written against (v1-base.json, next to this
script) and stops when one differs. Port the change into v2.js, then run once with --accept.
"""
import glob
import hashlib
import json
import os
import re
import sys

src, js_path, css_path, out = sys.argv[1:5]
accept = "--accept" in sys.argv[5:]
h = open(src, encoding="utf-8").read()
js = open(js_path, encoding="utf-8").read()
css = open(css_path, encoding="utf-8").read()
# Feature layers next to v2.js (v2-<feature>.js and .css) are added after it, in name order.
layer_dir = os.path.dirname(os.path.abspath(js_path))
for extra in sorted(glob.glob(os.path.join(layer_dir, "v2-*.js"))):
    js += "\n" + open(extra, encoding="utf-8").read()
for extra in sorted(glob.glob(os.path.join(layer_dir, "v2-*.css"))):
    css += "\n" + open(extra, encoding="utf-8").read()


def cut(text, start, end, keep_end=True, repl=""):
    i = text.index(start)
    j = text.index(end, i)
    return text[:i] + repl + (text[j:] if keep_end else text[j + len(end):])


def sub1(text, old, new):
    assert text.count(old) == 1, (old[:60], text.count(old))
    return text.replace(old, new)


# --- v1 definitions that v2.js replaces whole; the last one in the file is the one v1 uses
REPLACED = ["R.client = ", "R.billing = ", "R.firm = ", "R.workflows = ", "PR.home = ",
            "function acts(", "function actBtn(", "function triSeg(", "function render("]
CLOSERS = {"}", "};", "});", "`;"}


def blocks(lines, start):
    """(first, end) line ranges of every top-level definition that begins with `start`."""
    found = []
    for i, line in enumerate(lines):
        if not line.startswith(start):
            continue
        j = i + 1
        while j < len(lines) and (lines[j] == "" or lines[j][0] in " \t" or lines[j] in CLOSERS):
            j += 1
        while lines[j - 1] == "":
            j -= 1
        found.append((i, j))
    return found


def check_base(text):
    lines = text.split("\n")
    now = {}
    for name in REPLACED:
        found = blocks(lines, name)
        assert found, "v1 no longer defines " + name
        i, j = found[-1]
        now[name.strip(" =(")] = hashlib.sha256("\n".join(lines[i:j]).encode("utf-8")).hexdigest()[:16]
    base_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "v1-base.json")
    base = json.load(open(base_path, encoding="utf-8")) if os.path.exists(base_path) else None
    if base is None or accept:
        json.dump(now, open(base_path, "w", encoding="utf-8", newline="\n"), indent=2)
        print("recorded the v1 definitions v2 replaces in", base_path)
        return
    changed = [k for k in now if base.get(k) != now[k]]
    if changed:
        sys.exit("v1 changed " + ", ".join(changed) + ", which v2.js replaces. Port the change into v2.js, "
                 "then run again with --accept. Nothing was written.")


def drop_replaced(text):
    """Remove v1's copies of the replaced screens (R.x and PR.x assignments; declarations stay, v2 assigns to them)."""
    lines = text.split("\n")
    gone = sorted((r for name in REPLACED if not name.startswith("function ") for r in blocks(lines, name)), reverse=True)
    for i, j in gone:
        del lines[i:j]
    print("dropped", len(gone), "v1 screen definitions that v2 replaces")
    return "\n".join(lines)


check_base(h)


# --- head: standalone file, charset, viewport, language, title
h = sub1(h, "<title>Danak Firm Workspace</title>",
         '<!doctype html>\n<html lang="en">\n<meta charset="utf-8">\n'
         '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
         "<title>Danak Firm Workspace v2</title>\n"
         '<meta name="claude:search" content="A clickable demo of a practice-management workspace for a Bulgarian '
         "accounting firm, with a client portal view and the journey of a private person who signs up for a tax return. Staff triage e-mail, move filing jobs through pipelines, open "
         "client records in side panels with tabs, bill clients and explore a map of every workflow and the design "
         'decisions behind it. A calm sidebar layout with dense lists and one blue accent, in light and dark.">')

# Only the two families the calm professional design uses.
h, n_fonts = re.subn(r'css2\?family=[^"]*display=swap', "css2?family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap", h)
assert n_fonts == 1, n_fonts

# --- CSS: only calm professional
h = cut(h, "\n.d-portal {", "/* ---------- shell strip ---------- */")
h = cut(h, "/* ---------- shell strip ---------- */", "/* ---------- shared components (all directions) ---------- */")
h = cut(h, "/* ================= PORTAL: top pills, friendly cards ================= */",
        "@media (prefers-reduced-motion: reduce)")
h = sub1(h, "/* ---------- shared components (all directions) ---------- */", "/* ---------- shared components ---------- */")
h = sub1(h, "#app { background: var(--bg); color: var(--fg); font-family: var(--fb); font-size: var(--base); min-height: calc(100vh - 80px); }",
         "#app { background: var(--bg); color: var(--fg); font-family: var(--fb); font-size: var(--base); min-height: 100vh; }")
# Fix 1: `#app button { color: inherit }` outranked .btn.pri, so primary text was 2.3–2.8:1.
h = sub1(h, "#app button, #app input, #app select, #app textarea { font: inherit; color: inherit; }",
         ":where(#app) :where(button, input, select, textarea) { font: inherit; color: inherit; }")
h = sub1(h, "@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }",
         css + "\n@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }")

# --- markup: drop the design strip; the demo controls move to the sidebar footer
h = cut(h, '<div class="strip" role="toolbar" aria-label="Demo controls">', '<div id="app"></div>')

# --- JS: only the calm professional frame
h = sub1(h, "try { const d = localStorage.getItem('fw-dir-v2'); if (d) S.dir = d; } catch (e) { /* storage unavailable */ }\n", "")
h = cut(h, "function framePortal(r, body) {", "const FRAMES = {")
h = sub1(h, "const FRAMES = { pro: framePro, portal: framePortal, classic: frameClassic, bold: frameBold };", "const FRAMES = { pro: framePro };")
h = sub1(h, '<button class="btn sm" data-go="firm">Team and cover</button>', '<button class="btn sm" data-go="firm-team">Team and cover</button>')

# Fix 5: real heading outline. Panel titles were styled spans.
n_before = h.count('class="h2"')
h = re.sub(r'<span class="h2">([^<]*)</span>', r'<h2 class="h2">\1</h2>', h)
h = re.sub(r'<b class="h2">([^<]*)</b>', r'<h2 class="h2">\1</h2>', h)
h = re.sub(r'<div class="h2">([^<]*)</div>', r'<h2 class="h2">\1</h2>', h)
h = re.sub(r'<span class="h1">([^<]*)</span>', r'<h1 class="h1">\1</h1>', h)
print("h2 conversions:", h.count('<h2 class="h2">'), "of", n_before, "h2 classes")

# Fix 3: one primary per area. These panel buttons competed with the page's main action.
h = sub1(h, 'class="btn sm pri" data-act="flow" data-arg="logtime"', 'class="btn sm" data-act="flow" data-arg="logtime"')
h = sub1(h, 'class="btn sm pri" data-act="flow" data-arg="upload|${g}"', 'class="btn sm" data-act="flow" data-arg="upload|${g}"')

# The enquiry list and the template panel no longer compete with the page's main action.
h = sub1(h, "acts('enq', q)", "acts('enq', q, 9)")
h = sub1(h, '<button class="btn pri" data-act="useTpl">', '<button class="btn" data-act="useTpl">')

h = drop_replaced(h)

# --- v2 layer goes in before boot
h = sub1(h, "(function boot() {", js + "\n(function boot() {")
h = sub1(h, "</script>\n", "</script>\n</html>\n") if h.rstrip().endswith("</script>") else h

open(out, "w", encoding="utf-8", newline="\n").write(h)
print("wrote", out, len(h), "chars,", h.count("\n"), "lines")
