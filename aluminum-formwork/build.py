from pathlib import Path
import re

root = Path(__file__).resolve().parent
dist = root / 'dist'
dist.mkdir(exist_ok=True)

# The current release is the shipped standalone HTML, not a legacy build.
(dist / 'index.html').write_bytes((root / 'index.html').read_bytes())

# Regenerate the previous version only for its existing regression suite.
html = (root / 'template.html').read_text(encoding='utf-8')
for marker, name in [('STYLE', 'style.css'), ('ENGINE', 'engine.js'), ('APP', 'app.js')]:
    text = (root / name).read_text(encoding='utf-8')
    if marker != 'STYLE':
        text = re.sub(r'</script', r'<\\/script', text, flags=re.I)
    html = html.replace('/*__' + marker + '__*/', text)
assert '/*__' not in html
(dist / 'legacy.html').write_text(html, encoding='utf-8')
print('Staged current standalone HTML and built legacy regression fixture.')
