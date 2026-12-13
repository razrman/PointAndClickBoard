#!/usr/bin/env python3
# Builds renderer/help/index.html (offline in-app help) from README.md, copying its screenshots next to it.
import html, os, re, shutil
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
src = open(os.path.join(root, 'README.md'), encoding='utf-8').read()
out_dir = os.path.join(root, 'renderer', 'help')
os.makedirs(out_dir, exist_ok=True)

def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'!\[([^\]]*)\]\(([^)]+)\)', lambda m: '<img alt="%s" src="%s">' % (m.group(1), os.path.basename(m.group(2))), t)
    t = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', lambda m: '<a href="%s">%s</a>' % (m.group(2) if m.group(2).startswith(('http', '#')) else '#', m.group(1)), t)
    t = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'(?<![\w*])\*([^*]+)\*(?!\w)', r'<em>\1</em>', t)
    return t

def slug(t):
    t = re.sub(r'[^\w\- ]', '', t.lower()).strip()
    return t.replace(' ', '-')

lines = src.split('\n')
out = []
i = 0
list_stack = []
def close_lists(level=0):
    while len(list_stack) > level:
        out.append('</%s>' % list_stack.pop())

while i < len(lines):
    line = lines[i]
    if line.startswith('```'):
        close_lists()
        i += 1
        buf = []
        while i < len(lines) and not lines[i].startswith('```'):
            buf.append(lines[i]); i += 1
        out.append('<pre><code>' + html.escape('\n'.join(buf)) + '</code></pre>')
        i += 1
        continue
    if line.startswith('|'):
        close_lists()
        rows = []
        while i < len(lines) and lines[i].startswith('|'):
            rows.append(lines[i]); i += 1
        out.append('<table>')
        for n, r in enumerate(rows):
            cells = [c.strip() for c in r.strip().strip('|').split('|')]
            if all(re.fullmatch(r':?-+:?', c) for c in cells):
                continue
            tag = 'th' if n == 0 else 'td'
            out.append('<tr>' + ''.join('<%s>%s</%s>' % (tag, inline(c), tag) for c in cells) + '</tr>')
        out.append('</table>')
        continue
    m = re.match(r'^(#{1,3}) (.*)', line)
    if m:
        close_lists()
        lvl = len(m.group(1))
        out.append('<h%d id="%s">%s</h%d>' % (lvl, slug(m.group(2)), inline(m.group(2)), lvl))
        i += 1
        continue
    m = re.match(r'^(\s*)([-*]|\d+\.) (.*)', line)
    if m:
        indent = len(m.group(1))
        level = 1 if indent < 2 else 2
        kind = 'ol' if m.group(3 - 1)[0].isdigit() else 'ul'
        if len(list_stack) < level:
            out.append('<%s>' % kind); list_stack.append(kind)
        else:
            close_lists(level)
            if not list_stack:
                out.append('<%s>' % kind); list_stack.append(kind)
        text = m.group(3)
        # continuation lines
        while i + 1 < len(lines) and lines[i + 1].startswith('  ') and not re.match(r'^\s*([-*]|\d+\.) ', lines[i + 1]) and lines[i + 1].strip():
            i += 1
            text += ' ' + lines[i].strip()
        out.append('<li>' + inline(text) + '</li>')
        i += 1
        continue
    if not line.strip():
        i += 1
        continue
    close_lists()
    para = [line.strip()]
    while i + 1 < len(lines) and lines[i + 1].strip() and not re.match(r'^(#|\||```|\s*([-*]|\d+\.) )', lines[i + 1]):
        i += 1
        para.append(lines[i].strip())
    text = ' '.join(para)
    if text.startswith('!['):
        out.append('<figure>' + inline(text) + '</figure>')
    else:
        out.append('<p>' + inline(text) + '</p>')
    i += 1
close_lists()

css = '''body{font:15px/1.55 -apple-system,"Segoe UI",Ubuntu,sans-serif;color:#1d1d1f;margin:0;background:#fff}
main{max-width:920px;margin:0 auto;padding:24px 32px 60px}
h1{font-size:30px} h2{margin-top:34px;border-bottom:1px solid #e3e3e8;padding-bottom:4px}
img{max-width:100%;border:1px solid #ddd;border-radius:8px;margin:6px 0}
figure{margin:10px 0}
code{background:#f2f2f5;border-radius:4px;padding:1px 4px;font-size:13px}
pre{background:#f6f6f8;border:1px solid #e3e3e8;border-radius:8px;padding:10px 12px;overflow:auto}
pre code{background:none;padding:0}
table{border-collapse:collapse} td,th{border:1px solid #ddd;padding:4px 8px;text-align:left}
a{color:#0a58ca}'''
doc = '<!doctype html><html><head><meta charset="utf-8"><title>On-Screen Keyboard Help</title><style>' + css + '</style></head><body><main>\n' + '\n'.join(out) + '\n</main></body></html>\n'
open(os.path.join(out_dir, 'index.html'), 'w', encoding='utf-8').write(doc)
for name in sorted(set(re.findall(r'\]\(docs/([^)]+)\)', src))):
    p = os.path.join(root, 'docs', name)
    if os.path.exists(p):
        shutil.copy(p, os.path.join(out_dir, name))
    else:
        print('missing', name)
print('help written', len(out), 'blocks')
