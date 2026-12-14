#!/usr/bin/env python3
# CONSOL DÉPÔT — Assemblage de production (équivalent Python de tools/inline-legacy.mjs, pour les machines sans Node).
# Réintègre le code historique (assets/js/legacy/*.js, assets/css/legacy-*.css) directement dans index.html.
# Usage : python3 tools/inline-legacy.py index.src.html index.html
import re, sys, pathlib

src, out = sys.argv[1], sys.argv[2]
root = pathlib.Path(src).resolve().parent
html = pathlib.Path(src).read_text(encoding='utf-8')
n = 0

def read(rel):
    return (root / rel.split('?')[0]).read_text(encoding='utf-8')

def css(m):
    global n
    n += 1
    rel = m.group(1)
    return '<style data-src="%s">\n%s\n</style>' % (rel, re.sub(r'</style', r'<\\/style', read(rel), flags=re.I))

def js(m):
    global n
    rel = m.group(1)
    code = read(rel)
    if re.search(r'</script', code, re.I):
        raise SystemExit('%s contient "</script" : integration impossible' % rel)
    n += 1
    return '<script data-src="%s">\n%s\n</script>' % (rel, code)

html = re.sub(r'<link rel="stylesheet" href="(assets/css/legacy-(?:head|body)\.css)">', css, html)
html = re.sub(r'<script src="(assets/js/legacy/[0-9]{2}-[a-z0-9-]+\.js)"></script>', js, html)
o = pathlib.Path(out)
o.parent.mkdir(parents=True, exist_ok=True)
o.write_text(html, encoding='utf-8')
print('index.html assemble : %d fichiers integres, %d Ko' % (n, round(len(html) / 1024)))
