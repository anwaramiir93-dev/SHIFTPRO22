#!/usr/bin/env python3
"""One build version for the whole shell.

Reads VERSION at the repo root and applies it to:
  - index.html      every local js/ and css/ reference gets ?v=<VERSION>
  - js/app.js       the service-worker registration query
  - service-worker.js  SW_VERSION

Usage:  echo 6.5.29-build1 > VERSION && python3 scripts/bump-build.py
"""
import re
import pathlib

root = pathlib.Path(__file__).resolve().parent.parent
version = (root / 'VERSION').read_text(encoding='utf-8').strip()
if not version:
    raise SystemExit('VERSION is empty')

# ---------- index.html ----------
html_path = root / 'index.html'
html = html_path.read_text(encoding='utf-8')

def tag_repl(match):
    prefix, path, _old = match.group(1), match.group(2), match.group(3)
    return '%s%s?v=%s' % (prefix, path, version)

# only local files, never http(s)
html = re.sub(r'((?:src|href)=")((?:(?:js|css|locales)/)[^"?]+)(?:\?v=[^"]*)?(")',
              lambda m: m.group(1) + m.group(2) + '?v=' + version + m.group(3),
              html)
html_path.write_text(html, encoding='utf-8')

# ---------- js/app.js ----------
app_path = root / 'js' / 'app.js'
app = app_path.read_text(encoding='utf-8')
app = re.sub(r"service-worker\.js\?v=[^'\"\)]*",
             'service-worker.js?v=' + version, app)
app_path.write_text(app, encoding='utf-8')

# ---------- service-worker.js ----------
sw_path = root / 'service-worker.js'
sw = sw_path.read_text(encoding='utf-8')
sw = re.sub(r"const SW_VERSION = '[^']*';",
            "const SW_VERSION = 'shiftpro-shell-v%s';" % version, sw)
sw_path.write_text(sw, encoding='utf-8')

# ---------- index.html: the About sheet shows the build ----------
html = html_path.read_text(encoding='utf-8')
html = re.sub(r'(<span class="muted" data-i18n="about\.version">[^<]*</span><strong>)[^<]*(</strong>)',
              lambda m: m.group(1) + version + m.group(2), html)
html_path.write_text(html, encoding='utf-8')

# ---------- service-worker.js: precache the versioned URLs ----------
# A cache-first worker that precaches plain paths serves whatever the CDN
# had when it installed. GitHub Pages keeps the previous file for a minute
# or two after a push, so a fresh install could cache old code and then keep
# serving it until the next build. Precaching the same ?v= URL the page
# asks for makes every install fetch a URL the CDN has never seen.
sw = sw_path.read_text(encoding='utf-8')
def ver(match):
    path = match.group(1)
    if '?v=' in path or not path.startswith('./'):
        return match.group(0)
    if path in ('./',) or path.endswith('.png') or path.endswith('.ico'):
        return match.group(0)
    return "'" + path + '?v=' + version + "'"
sw = re.sub(r"'(\./[^']+)'", ver, sw)
sw_path.write_text(sw, encoding='utf-8')

print('build version applied:', version)
