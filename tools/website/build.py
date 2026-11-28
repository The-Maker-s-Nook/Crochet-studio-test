"""Run: python3 tools/website/build.py  (writes website/). Edit the text in design/ or policies/, then run it again.
Turns the Oct 27 website design (Claude Design canvas) into plain static pages for themakersnook.ca,
with Nov 28 updates: new brand header, Pro plan (no public price), Square free, every-craft wording,
store buttons 'coming soon', and the Nov 28 Privacy Policy / Terms drafts."""
import re, html, pathlib, markdown
HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / 'design'
OUT = HERE.parent.parent / 'website'
OUT.mkdir(parents=True, exist_ok=True)
POL = HERE / 'policies'
ACCENT = '#B23A62'
PAGES = {'Main.dc.html': 'index.html', 'Support.dc.html': 'help/index.html', 'DeleteAccount.dc.html': 'delete-account/index.html',
         'Privacy.dc.html': 'privacy/index.html', 'Terms.dc.html': 'terms/index.html'}
LINKS = {'Main.dc.html': '/', 'Support.dc.html': '/help/', 'DeleteAccount.dc.html': '/delete-account/', 'Privacy.dc.html': '/privacy/', 'Terms.dc.html': '/terms/'}
HOUSE = '<svg viewBox="0 0 48 44" width="38" height="35" aria-hidden="true"><path d="M33 4H38a1 1 0 0 1 1 1V17.7L32 11.8V5a1 1 0 0 1 1-1Z" fill="currentColor"/><path d="M4 22L24 5L44 22" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 13L38 25V38a2 2 0 0 1-2 2H28V30H20V40H12a2 2 0 0 1-2-2V25Z" fill="currentColor"/></svg>'
BRAND = f'<span class="brand">{HOUSE}<span class="brand-name"><span class="brand-the">The</span>Makers Nook</span></span>'
EXTRA_CSS = """.brand{display:flex;align-items:center;gap:10px;color:#111}.brand-name{font-family:'Sour Gummy','Nunito',sans-serif;font-weight:600;font-size:24px;line-height:1;white-space:nowrap}.brand-the{display:block;font-size:12px;margin:0 0 1px 1px}
.soon{opacity:.75;cursor:default}
.doc table{width:100%;border-collapse:collapse;margin:0 0 18px;font-size:15px;background:#fff;border-radius:14px;overflow:hidden}.doc th,.doc td{text-align:left;vertical-align:top;padding:10px 12px;border-bottom:1px solid #EDE6FA;color:#3F2E5E;line-height:1.5}.doc th{background:#EDE6FA;color:#2E1F47}
.doc blockquote{margin:0 0 16px;background:#EDE6FA;border-radius:16px;padding:12px 18px}.doc blockquote p{margin:0}
@media (max-width:640px){.doc table{display:block;overflow-x:auto}h1{font-size:40px!important}a[href^="mailto:"]{max-width:100%;box-sizing:border-box;font-size:15px!important;padding-left:16px!important;padding-right:16px!important}}"""
FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Calistoga&family=Nunito:wght@500;600;700;800&family=Sour+Gummy:wght@600&display=swap">'

def shell(title, desc, helmet_css, body):
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)}</title><meta name="description" content="{html.escape(desc)}">
<meta name="theme-color" content="#C9B5EE"><link rel="icon" type="image/png" href="/icons/icon-192.png"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
{FONTS}
<style>{helmet_css}
{EXTRA_CSS}</style></head>
<body>
{body}
</body></html>
"""

def common(s, name):
    helm = re.search(r'<helmet>(.*?)</helmet>', s, re.S).group(1)
    css = '\n'.join(re.findall(r'<style>(.*?)</style>', helm, re.S))
    body = s[s.find('</helmet>') + 9:s.find('</x-dc>')]
    body = body.replace('{{accent}}', ACCENT)
    for k, v in LINKS.items():
        body = body.replace(f'href="{k}"', f'href="{v}"')
    # new brand in the header and footer
    body = re.sub(r'<svg width="36" height="36" viewBox="0 0 36 36".*?</svg>\s*<span style="font-family: \'Calistoga\', Georgia, serif; font-size: 22px">The Makers Nook</span>', BRAND, body, flags=re.S)
    # plan name and wording
    body = re.sub(r'\bMaker\b(?! *·)', 'Pro', body)
    body = body.replace('Go Pro', 'Get Pro').replace(' (Maker plan)', '').replace(' (Pro plan)', '').replace('Pro members with a Square account can send card payments straight to Square.', 'If you have a Square account, card payments can go straight to Square on any plan.')
    body = body.replace('#top" style="display: flex; align-items: center; gap: 10px; text-decoration: none; color: #2E1F47"', '/" style="display: flex; align-items: center; gap: 10px; text-decoration: none; color: #2E1F47"')
    return css, body

def store_buttons(body):
    # no store listings yet: show the buttons as "coming soon" and point people to the web app
    body = re.sub(r'<a ([^>]*?)>(\s*(?:<svg.*?</svg>)?\s*(?:<span[^>]*>)?[^<]*(?:</span>)?\s*(?:<span[^>]*>)?\s*(Get it on Google Play|Download on the App Store))', r'<a \1 class="soon" aria-disabled="true">\2', body, flags=re.S)
    return body

def build_main():
    s = (SRC / 'Main.dc.html').read_text()
    css, body = common(s, 'Main')
    # slideshow: sc-if -> slides
    for i in range(4):
        body = re.sub(r'<sc-if value="\{\{s%d\}\}"[^>]*>' % i, f'<div class="slide" data-i="{i}"' + ('' if i == 0 else ' hidden') + '>', body)
    body = body.replace('</sc-if>', '</div>')
    tabs = ['Home', 'Products', 'Materials', 'Patterns', 'Markets', 'Reports']
    body = re.sub(r'<sc-for list="\{\{tabs\}\}".*?</sc-for>', ''.join(f'<span data-tab="{t}"' + (' style="color: #8E2A4C; font-weight: 800"' if t == 'Home' else '') + f'>{t}</span>' for t in tabs), body, flags=re.S)
    names = ['Home', 'Markets', 'Checkout', 'Reports']
    dots = ''.join(f'<button type="button" class="dot" data-i="{i}" aria-label="Show {n} screen" aria-pressed="{str(i == 0).lower()}" style="width: {28 if i == 0 else 12}px; height: 12px; padding: 0; border: none; border-radius: 999px; cursor: pointer; background: {"#B23A62" if i == 0 else "#D9CDEF"}"></button>' for i, n in enumerate(names))
    body = re.sub(r'<sc-for list="\{\{dots\}\}".*?</sc-for>', dots, body, flags=re.S)
    body = body.replace('onClick="{{prev}}"', 'id="prev"').replace('onClick="{{next}}"', 'id="next"')
    body = body.replace('{{slideName}}', '<span id="slideName">Home</span>').replace('aria-label="{{slideAlt}}"', 'id="phone" aria-label="The app home screen with the next market and stats"')
    assert '{{' not in body, re.findall(r'\{\{[^}]*\}\}', body)[:5]
    # pricing: Pro without a public price yet
    body = re.sub(r'(<span style="font-family: \'Calistoga\', Georgia, serif; font-size: 52px">)\$8</span><span[^>]*>[^<]*</span>', r'\1Price coming soon</span>', body)
    assert 'Price coming soon' in body and 'of $800 goal' in body
    body = body.replace('Unlimited markets</', 'Unlimited markets</').replace('Square card payments</', 'Reports by market</')
    body = body.replace('Checkout with card, e-transfer or cash</', 'Checkout with card, e-transfer or cash, and Square card payments</')
    # every craft
    body = body.replace('Crochet first. More crafts soon.', 'Made for every craft.')
    body = re.sub(r"The Makers Nook starts with yarn, because that's where we live\. It's built so knitters, candle makers and other crafters can join the nook next\.",
                  "The Makers Nook started with crochet, because that's where we live. It's worded for every kind of maker, from knitting and sewing to candles and jewellery, and a short setup will soon tailor your supply categories to your craft.", body)
    body = body.replace('Ring up sales at your booth with card, e-transfer or cash. Paid plans hand card payments straight to Square.', 'Ring up sales at your booth with card, e-transfer or cash. Card payments can go straight to Square, on any plan.')
    body = store_buttons(body)
    body = body.replace('Free to start. No ads, ever. Android and iPhone.', 'Coming soon to Google Play and the App Store. Free to start, no ads, ever.')
    body = body.replace('Free to download. Upgrade to Pro anytime.', 'Coming soon to Google Play and the App Store. Testers can use it now at <a href="https://app.themakersnook.ca/" style="color: inherit">app.themakersnook.ca</a>.')
    js = """<script>
(function(){var names=['Home','Markets','Checkout','Reports'],alts=['The app home screen with the next market and stats','The Markets and Sales screen','The Review sale checkout screen','The Reports screen with profit by market'],active=['Home','Markets','Markets','Reports'],cur=0,timer=null;
function show(i){cur=(i+4)%4;document.querySelectorAll('.slide').forEach(function(s){s.hidden=+s.dataset.i!==cur});
document.querySelectorAll('.dot').forEach(function(d){var on=+d.dataset.i===cur;d.setAttribute('aria-pressed',on);d.style.width=(on?28:12)+'px';d.style.background=on?'#B23A62':'#D9CDEF'});
document.querySelectorAll('[data-tab]').forEach(function(t){var on=t.dataset.tab===active[cur];t.style.color=on?'#8E2A4C':'';t.style.fontWeight=on?'800':''});
document.getElementById('slideName').textContent=names[cur];document.getElementById('phone').setAttribute('aria-label',alts[cur]);}
function restart(){clearInterval(timer);if(!matchMedia('(prefers-reduced-motion: reduce)').matches)timer=setInterval(function(){show(cur+1)},5000);}
document.getElementById('prev').onclick=function(){show(cur-1);restart()};document.getElementById('next').onclick=function(){show(cur+1);restart()};
document.querySelectorAll('.dot').forEach(function(d){d.onclick=function(){show(+d.dataset.i);restart()}});restart();})();
</script>"""
    return shell('The Makers Nook: your craft business, all in one cozy nook', 'Track products and supplies, check out customers at markets, and see what sells. Made for makers, by the maker behind CrochetWBay.', css, body + js)

def build_simple(name, title, desc):
    s = (SRC / name).read_text()
    css, body = common(s, name)
    body = body.replace('{{accent}}', ACCENT)
    assert '{{' not in body
    return shell(title, desc, css, body)

def build_policy(name, md_file, title, chips):
    s = (SRC / name).read_text()
    css, body = common(s, name)
    md = (POL / md_file).read_text()
    md = md.split('\n---\n*Notes for review')[0]
    md = re.sub(r'^# .*\n', '', md, count=1)
    md = re.sub(r'^>.*\n', '', md, flags=re.M)
    md = md.replace('**Effective date:** [EFFECTIVE DATE]', '')
    md = md.replace('themakersnook.ca/delete-account', '[themakersnook.ca/delete-account](/delete-account/)')
    inner = markdown.markdown(md, extensions=['tables'])
    # anchors for the chips: number each h2 as s1, s2...
    n = [0]
    def h2(m):
        n[0] += 1
        return f'<h2 id="s{n[0]}">'
    inner = re.sub(r'<h2>', h2, inner)
    chip = ''.join(f'<a href="#s{i}" style="background: #FFFFFF; border: 1px solid #D9CDEF; border-radius: 999px; padding: 8px 14px; font-size: 14px; font-weight: 700; text-decoration: none; color: #4A3570">{t}</a>' for i, t in chips)
    main = f'''<main class="doc" style="max-width: 820px; margin: 0 auto; padding: 64px 24px 88px">
<p style="margin: 0 0 12px; font-weight: 800; font-size: 14px; letter-spacing: 0.08em; text-transform: uppercase; color: #6B5596">Legal</p>
<h1 style="margin: 0 0 12px; font-family: 'Calistoga', Georgia, serif; font-weight: 400; font-size: 52px; line-height: 1.08; color: #4A3570">{title}</h1>
<p style="color: #5B4782; font-weight: 700">Last updated: November 28, 2026</p>
<nav aria-label="On this page" style="display: flex; flex-wrap: wrap; gap: 8px; margin: 24px 0 32px">{chip}</nav>
{inner}
</main>'''
    body = re.sub(r'<main class="doc".*?</main>', lambda m: main, body, flags=re.S)
    return shell(f'{title} · The Makers Nook', f'The Makers Nook {title}.', css, body)

files = {
    'index.html': build_main(),
    'help/index.html': build_simple('Support.dc.html', 'Help & support · The Makers Nook', 'Answers to common questions and how to reach us.'),
    'delete-account/index.html': build_simple('DeleteAccount.dc.html', 'Delete your account · The Makers Nook', 'How to delete your The Makers Nook account and data.'),
    'privacy/index.html': build_policy('Privacy.dc.html', 'privacy-policy-draft.md', 'Privacy Policy', [(1, 'Short version'), (2, 'What we collect'), (6, 'Who we share with'), (7, 'How long we keep it'), (8, 'Your choices'), (12, 'Contact')]),
    'terms/index.html': build_policy('Terms.dc.html', 'terms-of-service-draft.md', 'Terms of Service', [(3, 'Your account'), (5, 'Your content'), (9, 'Subscriptions'), (10, 'Card payments'), (14, 'Liability'), (21, 'Contact')]),
}
for path, text in files.items():
    p = OUT / path; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text)
    print(path, len(text))
