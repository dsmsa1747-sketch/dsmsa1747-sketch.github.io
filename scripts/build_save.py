"""떠날돈 자료실(/save/) 생성기 — 한국어 전용, build.py 와 별개.

실행: PYTHONUTF8=1 py -3.12 scripts/build_save.py [--pdf]
  --pdf  무료 자료 PDF 2종도 다시 만든다(설치된 Chrome 사용).
글은 content/save/articles.json, 추천 물건은 content/save/shop.json 에서 고친다.
제휴 링크는 추천 물건 페이지에만 두고, 그 페이지에는 애드센스를 넣지 않는다(광고와 제휴 링크가 붙지 않게).
"""
import html, json, os, pathlib, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://dsmsa1747-sketch.github.io"
PUB = "2026-12-23"
e = html.escape
ART = json.loads((ROOT / "content/save/articles.json").read_text(encoding="utf-8"))
SHOP = json.loads((ROOT / "content/save/shop.json").read_text(encoding="utf-8"))["items"]
COUPANG = "이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."
PRIV = ("쿠키 없이 페이지 방문 수만 셉니다(페이지 경로·들어온 사이트 주소·캠페인 값만 기록, IP·브라우저 정보는 저장하지 않음). "
        "광고는 Google 애드센스가 표시하며 Google이 쿠키를 사용할 수 있습니다.")
ADS = ('<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8593643365115736" '
       'crossorigin="anonymous"></script>\n')
# v = ?v= 값, 없으면 utm_source.medium.content. 이 네 값만 읽으므로 fbclid 등은 전송되지 않는다. 수집기 제한에 맞춰 40자.
HIT = ('<script>(function(){try{var q=new URLSearchParams(location.search),r="",c=function(k){return(q.get(k)||"").replace(/[^A-Za-z0-9_-]/g,"").slice(0,40)};'
       'try{r=document.referrer?new URL(document.referrer).hostname:""}catch(e){}'
       'var v=c("v")||["utm_source","utm_medium","utm_content"].map(c).filter(Boolean).join(".").slice(0,40);'
       'if(navigator.sendBeacon)navigator.sendBeacon("https://34.22.65.119.nip.io/hit",new Blob([JSON.stringify({p:location.pathname,r:r,v:v})],{type:"text/plain"}))}catch(e){}})();</script>')
COPY = ('<script>document.addEventListener("click",function(ev){var b=ev.target.closest("[data-copy]");if(!b)return;'
        'var t=document.getElementById(b.dataset.copy).innerText,o=b.textContent,d=function(m){b.textContent=m;setTimeout(function(){b.textContent=o},1600)};'
        'if(navigator.clipboard)navigator.clipboard.writeText(t).then(function(){d("복사했어요")},function(){d("길게 눌러 복사해 주세요")});else d("길게 눌러 복사해 주세요")});</script>')
CSS = """*{box-sizing:border-box}
body{margin:0;font-family:"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;background:#f4f6f8;color:#1b2430;line-height:1.7;word-break:keep-all;overflow-wrap:anywhere}
.wrap{max-width:640px;margin:0 auto;padding:0 18px 32px}
.top{background:#fff;border-bottom:1px solid #e3e8ee}
.top nav{max-width:640px;margin:0 auto;padding:10px 18px;display:flex;flex-wrap:wrap;gap:4px 16px;font-size:15px}
.top a{color:#1b2430;text-decoration:none;padding:4px 0}.top a.home{font-weight:800}
.ad{background:#fff6d6;border:1px solid #ecd98a;border-radius:10px;font-size:14px;padding:10px 14px;margin:18px 0}
h1{font-size:26px;line-height:1.35;margin:28px 0 8px}h2{font-size:20px;margin:28px 0 8px}
p{margin:0 0 12px}.lede{color:#4a5563}a{color:#1a5fd0}
.no{color:#0b7355;font-weight:800}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0;margin:0;list-style:none}
.grid a{display:block;height:100%;background:#fff;border:1px solid #dde4ec;border-radius:12px;padding:14px;text-decoration:none;color:#1b2430;font-size:15px;line-height:1.45}
.grid b{display:block;color:#0b7355;font-size:17px}
.box{background:#fff;border-radius:14px;padding:18px;margin:24px 0 0;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.box h2{font-size:18px;margin:0 0 10px}.box ul{margin:0 0 12px;padding-left:20px}.box li{margin:0 0 6px}
.box ul.check{list-style:none;padding-left:0}.check li:before{content:"\\2610  "}
.btn{display:inline-block;border:0;font:inherit;font-weight:700;text-decoration:none;padding:10px 16px;border-radius:10px;color:#fff;background:#1a5fd0;margin:0 8px 8px 0;cursor:pointer}
code{display:block;background:#eef2f6;border-radius:8px;padding:10px;margin:0 0 8px;font-size:14px}
.note{font-size:14px;color:#55606d;margin:18px 0 0}
footer{font-size:13px;color:#55606d;text-align:center;margin-top:32px;line-height:1.8}footer a{color:inherit}
"""
CRUMB_CSS = ".crumbs{font-size:14px;color:#55606d;margin:16px 0 0}.crumbs a{color:inherit}\n"
NAV = [("/save/", "떠날돈 자료실"), ("/save/#guide", "번호 가이드"), ("/save/free/", "무료 자료"),
       ("/save/news/", "소식"), ("/save/shop/", "추천 물건"), ("/search/", "검색")]


def breadcrumb(path, label):
    """화면 경로 한 줄과 같은 내용의 BreadcrumbList."""
    trail = [("/", "홈"), ("/save/", "떠날돈 자료실")] + ([(path, label)] if path != "/save/" else [])
    nav = " › ".join([f'<a href="{h}">{e(t)}</a>' for h, t in trail[:-1]] + [f'<span aria-current="page">{e(trail[-1][1])}</span>'])
    ld = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i, "name": t, "item": SITE + h} for i, (h, t) in enumerate(trail, 1)]}
    return f'<nav class="crumbs" aria-label="breadcrumb">{nav}</nav>\n', ld


def page(path, title, desc, body, ads=True, index=True, ld=None):
    url = f"{SITE}{path}"
    crumb, crumb_ld = breadcrumb(path, title.split(" — ")[0]) if index else ("", None)
    nav = "".join(f'<a href="{h}"{" class=home" if i == 0 else ""}>{t}</a>' for i, (h, t) in enumerate(NAV))
    head = "".join(f'<script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>\n' for x in (ld, crumb_ld) if x)
    robots = "" if index else '<meta name="robots" content="noindex, follow">\n'
    priv = PRIV if ads else PRIV.split(" 광고는 ")[0]
    out = f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)} | 떠날돈 자료실</title>
<meta name="description" content="{e(desc)}">
{robots}<link rel="canonical" href="{url}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:locale" content="ko_KR">
<meta property="og:type" content="{'article' if ld else 'website'}">
<meta property="og:site_name" content="떠날돈 자료실">
<meta property="og:image" content="{SITE}/assets/img/og-save.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="떠날돈 자료실 — 번호로 찾는 여행 준비·생활비 무료 가이드">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="data:,">
{head}{ADS if ads else ""}<style>{CSS}{CRUMB_CSS if crumb else ""}</style>
</head>
<body>
<header class="top"><nav aria-label="자료실 메뉴">{nav}</nav></header>
<main class="wrap">
{crumb}{body}
<footer>
디에스컴퍼니 · 대표 오금주 · 사업자등록번호 119-20-86708<br>
<a href="/save/contact/">문의·광고문의</a> · <a href="/privacy/">개인정보처리방침(영문)</a><br>
{e(priv)}
</footer>
</main>
{COPY}
{HIT}
</body>
</html>
"""
    write(path.strip("/") + "/index.html", out)


def write(rel, text):
    f = ROOT / rel
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(text, encoding="utf-8", newline="\n")


def tag(a):
    return f"no-{a['no']:02d}"


def grid(items):
    return '<ul class="grid">' + "".join(
        f'<li><a href="/save/{tag(a)}/"><b>No.{a["no"]}</b>{e(a["title"].split(" — ")[0])}</a></li>' for a in items) + "</ul>"


FILES = {9: [("기록 시트(CSV)", "travel-expense-sheet.csv"), ("인쇄용 PDF", "travel-expense-sheet.pdf")],
         10: [("인쇄용 PDF", "travel-packing-checklist.pdf")]}


def downloads(no):
    return "".join(f'<a class="btn" download href="/save/free/{f}">{t} 받기</a>' for t, f in FILES[no])


def article(a):
    path = f"/save/{tag(a)}/"
    steps = "".join(f"<h2>{e(h)}</h2>" + "".join(f"<p>{e(p)}</p>" for p in ps) for h, ps in a["steps"])
    copy = ""
    if a.get("copy"):
        copy = '<section class="box"><h2>복사해서 쓰는 수식</h2>' + "".join(
            f'<p>{e(n)}</p><code id="f{i}">{e(f)}</code><button class="btn" data-copy="f{i}">수식 복사</button>'
            for i, (n, f) in enumerate(a["copy"])) + "</section>"
    dl = f'<section class="box"><h2>무료 자료</h2>{downloads(a["no"])}</section>' if a["no"] in FILES else ""
    calc = ('<section class="box"><h2>여행 경비 계산</h2><p>항목별 금액을 직접 넣어 합계와 1인당 금액을 볼 수 있습니다.</p>'
            '<a class="btn" href="/tteonaldon/">떠날돈 여행 경비 계산기</a></section>') if a["no"] >= 7 else ""
    src = "".join(f'<li><a href="{u}" rel="noopener nofollow">{e(n)}</a></li>' for n, u in a["sources"])
    rel = [b for b in ART if b is not a and b["cat"] == a["cat"]] or [b for b in ART if b is not a]
    rel = (rel + [b for b in ART if b is not a and b not in rel])[:4]
    body = f"""<p class="note">{e(a['cat'])}</p>
<h1><span class="no">No.{a['no']}</span> {e(a['title'])}</h1>
<p class="lede">{e(a['lede'])}</p>
{steps}
<section class="box"><h2>체크리스트</h2>
<ul class="check" id="chk">{"".join(f"<li>{e(c)}</li>" for c in a["check"])}</ul>
<button class="btn" data-copy="chk">체크리스트 복사</button></section>
{copy}{dl}{calc}
<section class="box"><h2>공식 정보</h2><ul>{src}</ul></section>
<p class="note">조건은 시점과 상품에 따라 다를 수 있습니다. 결정하기 전에 공식 안내를 직접 확인하세요.</p>
<h2>함께 볼 자료</h2>
{grid(rel)}"""
    ld = {"@context": "https://schema.org", "@type": "Article", "headline": a["title"], "description": a["desc"],
          "inLanguage": "ko", "mainEntityOfPage": SITE + path, "datePublished": PUB,
          "author": {"@type": "Organization", "name": "디에스컴퍼니"}}
    page(path, a["title"], a["desc"], body, ld=ld)
    if a.get("oldSlug"):  # 2026-12-22 에 공개한 옛 주소 → 새 번호 주소
        write(f"save/{a['oldSlug']}/index.html", f"""<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>{e(a['title'])}</title>
<meta name="robots" content="noindex, follow"><link rel="canonical" href="{SITE}{path}">
<meta http-equiv="refresh" content="0; url={path}"></head>
<body><p><a href="{path}">No.{a['no']} 글로 이동</a></p></body></html>
""")


def build():
    for a in ART:
        article(a)
    page("/save/", "번호로 찾는 여행·생활비 가이드", "여행 준비와 생활비 점검 가이드를 번호로 찾아보세요. 체크리스트와 기록 시트는 회원가입 없이 무료로 받을 수 있습니다.",
         f"""<h1>떠날돈 자료실</h1>
<p class="lede">영상에서 본 번호를 눌러 보세요. 회원가입 없이 바로 볼 수 있습니다.</p>
<h2 id="guide">번호 가이드</h2>
{grid(ART)}
<section class="box"><h2>무료 자료</h2><p>여행 경비 기록 시트와 해외여행 준비물 체크리스트를 받아 쓰세요.</p><a class="btn" href="/save/free/">무료 자료 보기</a></section>
<section class="box"><h2>소식</h2><p>자료실에 새로 올라온 내용을 모아 둡니다.</p><a class="btn" href="/save/news/">소식 보기</a></section>
<section class="box"><h2>추천 물건</h2><p>생활용품을 고를 때 볼 점을 정리했습니다. 이 페이지에는 제휴 링크가 있습니다.</p><a class="btn" href="/save/shop/">추천 물건 보기</a></section>
<section class="box"><h2>여행 경비 계산기</h2><p>도시와 인원을 넣고 항목별 금액을 정리해 보세요.</p><a class="btn" href="/tteonaldon/">떠날돈 계산기 열기</a></section>""")
    page("/save/free/", "무료 자료 — 기록 시트와 체크리스트", "여행 경비 기록 시트(CSV·PDF)와 해외여행 준비물 체크리스트(PDF)를 이메일 입력 없이 무료로 받으세요.",
         f"""<h1>무료 자료</h1>
<p class="lede">이메일을 받지 않습니다. 눌러서 바로 받으세요.</p>
<section class="box"><h2>여행 경비 기록 시트</h2><p>날짜·항목·통화·금액·결제수단을 한 줄씩 적는 표입니다. 쓰는 방법은 <a href="/save/no-09/">No.9</a>에 있습니다.</p>{downloads(9)}</section>
<section class="box"><h2>해외여행 준비물 체크리스트</h2><p>인쇄해서 짐 쌀 때 하나씩 표시하세요. 설명은 <a href="/save/no-10/">No.10</a>에 있습니다.</p>{downloads(10)}</section>""")
    page("/save/news/", "소식", "떠날돈 자료실의 새 소식을 모아 두는 곳입니다.",
         '<h1>소식</h1>\n<p class="lede">아직 올라온 소식이 없습니다.</p>\n<p><a href="/save/">자료실로 돌아가기</a></p>', ads=False, index=False)
    items = "".join(f'<section class="box"><h2>{e(i["name"])}</h2><p>{e(i["why"])}</p>'
                    f'<a class="btn" href="{i["url"]}" rel="sponsored noopener" target="_blank">쿠팡에서 보기 (제휴 링크)</a></section>' for i in SHOP)
    page("/save/shop/", "추천 물건 — 생활용품 고를 때 볼 점", "생활용품을 고를 때 확인할 점을 정리했습니다. 쿠팡 파트너스 제휴 링크가 포함된 페이지입니다.",
         f"""<p class="ad">[광고] {COUPANG}</p>
<h1>추천 물건</h1>
<p class="lede">직접 써 본 후기가 아니라, 고를 때 확인할 점을 정리한 목록입니다. 가격과 재고는 쿠팡 화면에서 확인하세요.</p>
{items}
<p class="ad">[광고] {COUPANG}</p>""", ads=False)
    page("/save/contact/", "문의·광고문의", "떠날돈 자료실 문의와 광고문의 연락처, 광고 표시 정책을 안내합니다.",
         """<h1>문의·광고문의</h1>
<p>내용 오류 제보, 자료 요청, 광고문의는 메일로 보내 주세요.</p>
<p><a class="btn" href="mailto:dsmsa1747@gmail.com">dsmsa1747@gmail.com</a></p>
<h2>광고 표시 정책</h2>
<p>제휴 링크가 있는 페이지에는 위와 아래에 [광고] 문구를 표시하고, 버튼에도 제휴 링크라고 적습니다. 대가를 받고 쓰는 글은 첫 줄에 광고임을 밝힙니다. 직접 써 보지 않은 물건을 써 본 것처럼 쓰지 않습니다.</p>""", ads=False)
    locs = ["/save/"] + [f"/save/{tag(a)}/" for a in ART] + ["/save/free/", "/save/shop/", "/save/contact/"]
    write("save/sitemap-ko.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + "".join(f"  <url><loc>{SITE}{p}</loc><lastmod>{PUB}</lastmod></url>\n" for p in locs) + "</urlset>\n")
    cols = ["날짜", "항목", "내용", "통화", "금액", "결제수단", "원화 환산", "낸 사람"]
    (ROOT / "save/free").mkdir(parents=True, exist_ok=True)
    (ROOT / "save/free/travel-expense-sheet.csv").write_bytes(("\ufeff" + ",".join(cols) + "\r\n").encode("utf-8"))
    return cols


def pdf(cols):
    chrome = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
    base = ('<!doctype html><meta charset="utf-8"><title>{t}</title><style>@page{{size:A4;margin:14mm}}body{{font-family:"Malgun Gothic",sans-serif;color:#1b2430;font-size:12pt}}'
            'h1{{font-size:20pt;margin:0 0 4mm}}h2{{font-size:13pt;margin:5mm 0 2mm}}table{{width:100%;border-collapse:collapse}}th,td{{border:1px solid #8a96a3;height:8.6mm;font-size:10pt;padding:0 2mm}}'
            'th{{background:#e8eef4}}li{{list-style:none;margin:0 0 2.4mm}}ul{{padding:0;margin:0}}small{{color:#55606d}}</style><h1>{t}</h1>{b}<p><small>떠날돈 자료실 · dsmsa1747-sketch.github.io/save</small></p>')
    sheet = "<table><tr>" + "".join(f"<th>{c}</th>" for c in cols) + "</tr>" + ("<tr>" + "<td></td>" * 8 + "</tr>") * 24 + "</table>"
    ten = next(a for a in ART if a["no"] == 10)
    pack = "".join(f"<h2>{e(h)}</h2><ul>" + "".join(f"<li>☐ {e(x.strip())}</li>" for p in ps for x in split_items(p)) + "</ul>" for h, ps in ten["steps"])
    for name, t, b in (("travel-expense-sheet", "여행 경비 기록 시트", sheet), ("travel-packing-checklist", "해외여행 준비물 체크리스트", pack)):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
            f = pathlib.Path(d) / "p.html"
            f.write_text(base.format(t=t, b=b), encoding="utf-8")
            subprocess.run([chrome, "--headless=new", "--disable-gpu", f"--user-data-dir={d}\\u", "--no-pdf-header-footer",
                            f"--print-to-pdf={ROOT / 'save/free' / (name + '.pdf')}", f.as_uri()], check=True, timeout=60, capture_output=True)


def split_items(p):
    """괄호 안 쉼표는 남기고 쉼표로 나눈다."""
    out, cur, depth = [], "", 0
    for ch in p:
        depth += (ch == "(") - (ch == ")")
        if ch == "," and depth == 0:
            out.append(cur); cur = ""
        else:
            cur += ch
    return out + [cur]


if __name__ == "__main__":
    c = build()
    if "--pdf" in sys.argv:
        pdf(c)
    print(f"자료실: 가이드 {len(ART)}편, 추천 물건 {len(SHOP)}개")
