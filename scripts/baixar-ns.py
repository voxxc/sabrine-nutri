import re, sys, os, urllib.request
raiz = sys.argv[1]; base = 'https://nutrisabrine.com.br'
os.chdir(raiz)
PAT = re.compile(r'''(/__l5e/[^"'\s)\\]+|/?assets/[A-Za-z0-9_.\-]+\.[a-z0-9]+|/(?:favicon[\w.-]*|android-chrome-\d+\.png|apple-touch-icon\.png|site\.webmanifest|robots\.txt|og[\w.-]*\.(?:png|jpe?g|webp)))''')
fila = ['index.html', 'curso.html']; vistos = set()
def caminho(u): return u.lstrip('/')
while fila:
    f = fila.pop()
    if f in vistos: continue
    vistos.add(f)
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f) or '.', exist_ok=True)
        try:
            req = urllib.request.Request(base + '/' + f, headers={'User-Agent': 'Mozilla/5.0'})
            open(f, 'wb').write(urllib.request.urlopen(req, timeout=40).read()); print('ok', f)
        except Exception as e: print('ERRO', f, e); continue
    if f.endswith(('.html', '.js', '.css', '.webmanifest')):
        t = open(f, encoding='utf8', errors='replace').read()
        for u in PAT.findall(t):
            u = u.split('?')[0]
            if u.startswith('assets/') or u.startswith('/'): fila.append(caminho(u))
print(len(vistos), 'arquivos')
