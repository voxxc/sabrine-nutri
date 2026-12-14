# Copia o site nutrisabrine.com.br (Lovable/TanStack) para public/nutrisabrine.
# Uso: python -I scripts/baixar-ns.py <pasta-original>  e depois  python -I scripts/patch-ns.py <pasta-original> public/nutrisabrine
import os, re, shutil, sys
ori, dst = sys.argv[1], sys.argv[2]
P = '/nutrisabrine'
if os.path.exists(dst): shutil.rmtree(dst)
os.makedirs(dst)
def copia(rel, novo=None):
    d = os.path.join(dst, novo or rel); os.makedirs(os.path.dirname(d), exist_ok=True); shutil.copy2(os.path.join(ori, rel), d)
RAIZ_ARQ = ['favicon.ico','favicon.png','favicon-16.png','favicon-32.png','favicon-48.png','favicon-96.png','android-chrome-192.png','android-chrome-512.png','apple-touch-icon.png','site.webmanifest','og-preview.png']
for r in RAIZ_ARQ: copia(r)
for f in os.listdir(os.path.join(ori,'assets')): copia('assets/'+f)
for dp,_,fs in os.walk(os.path.join(ori,'__l5e','assets-v1')):
    for f in fs:
        rel = os.path.relpath(os.path.join(dp,f), ori).replace('\\','/')
        copia(rel, rel.replace('__l5e/assets-v1/','midia/'))
def trocar(t, js=False):
    t = t.replace('/__l5e/assets-v1/', P + '/midia/')
    t = re.sub(r'(["\'(])/assets/', r'\1' + P + '/assets/', t)
    for r in RAIZ_ARQ: t = t.replace('"/' + r + '"', '"' + P + '/' + r + '"')
    t = re.sub(r'https://pub-bb2e103a32db4e198524a2e9ed8f35b4\.r2\.dev/[^"\']+\.png', 'https://neuropaladar.vouti.com.br' + P + '/og-preview.png', t)
    # links comuns (<a href>), que não passam pelo roteador
    t = t.replace('href:"/#', 'href:"' + P + '/#').replace('href:"/curso"', 'href:"' + P + '/curso"').replace('href:"/"', 'href:"' + P + '/"')
    return t
for f in os.listdir(os.path.join(dst,'assets')):
    p = os.path.join(dst,'assets',f)
    if f.endswith(('.js','.css')):
        t = open(p, encoding='utf8').read(); t = trocar(t, True)
        # a pasta /curso/ é servida com barra no fim: o cabeçalho compara o caminho com "/curso"
        t = t.replace('pathname})==="/curso"', 'pathname}).replace(/\\/$/,"")==="/curso"')
        t = t.replace('s.href==="/curso"', 's.href.endsWith("/curso")')
        if f.startswith('index-D4wDlBKG'):
            a = 'const c=this.options.basepath??"/"'; assert a in t; t = t.replace(a, 'const c=this.options.basepath??"' + P + '"')
            a = 'n.update({basepath:"",serializationAdapters:i})'; assert a in t; t = t.replace(a, 'n.update({basepath:"' + P + '",serializationAdapters:i})')
            a = 'TT=function(n){return"/"+n}'; assert a in t; t = t.replace(a, 'TT=function(n){return"' + P + '/"+n}')
        open(p,'w',encoding='utf8',newline='\n').write(t)
m = os.path.join(dst,'site.webmanifest'); t = open(m,encoding='utf8').read()
open(m,'w',encoding='utf8').write(re.sub(r'"/(android|favicon|apple)', '"' + P + r'/\1', t).replace('"start_url": "/"', '"start_url": "' + P + '/"'))
for src, out in (('index.html','index.html'), ('curso.html','curso/index.html')):
    t = open(os.path.join(ori,src), encoding='utf8').read()
    t = re.sub(r'<script defer src="/__l5e/events[^>]*></script>', '', t)
    # o que a Cloudflare do site antigo injeta: fontes reescritas (/cf-fonts) e o script de desafio (cdn-cgi)
    FONTES = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&amp;family=Inter:wght@300;400;500;600&amp;display=swap'
    t, n = re.subn(r'<style type="text/css">@font-face.*?</style>', '<link rel="stylesheet" href="' + FONTES + '"/>', t, count=1, flags=re.S)
    if n == 0:
        t = t.replace('data-precedence="default"/>', 'data-precedence="default"/><link rel="stylesheet" href="' + FONTES + '"/>', 1)
    t, n = re.subn(r'<script>\(function\(\)\{function c\(\)\{var b=a\.contentDocument.*?</script>', '', t, count=1, flags=re.S)
    assert 'cf-fonts' not in t and 'cdn-cgi' not in t
    t = trocar(t)
    t = re.sub(r'href="/(#|curso|")', lambda m: 'href="' + P + '/' + ('"' if m.group(1)=='"' else m.group(1)), t)
    o = os.path.join(dst,out); os.makedirs(os.path.dirname(o), exist_ok=True)
    open(o,'w',encoding='utf8',newline='\n').write(t)
print('ok')
