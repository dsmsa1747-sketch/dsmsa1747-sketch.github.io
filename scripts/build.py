"""content/*.json -> static HTML, sitemap.xml, robots.txt, feed.xml.

Run:  PYTHONUTF8=1 python scripts/build.py
Every run regenerates the whole site, so adding one page refreshes the hubs,
the related links, the sitemap and the feed together.
"""
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "scripts" / "lib"))

import engine  # noqa: E402
import render as R  # noqa: E402

CONTENT = ROOT / "content"
CACHE = CONTENT / "_examples_cache.json"
TYPES = ("calculators", "tools", "guides", "pages")


# --------------------------------------------------------------- load input
def load_pages():
    pages = []
    for kind in TYPES:
        d = CONTENT / kind
        if not d.is_dir():
            continue
        for f in sorted(d.glob("*.json")):
            p = json.loads(f.read_text(encoding="utf-8"))
            p["_file"] = str(f.relative_to(ROOT))
            p.setdefault("type", {"calculators": "calculator", "tools": "tool",
                                  "guides": "guide", "pages": "page"}[kind])
            pages.append(p)
    return pages


def collect_examples(pages):
    """Gather every example block and evaluate it through the real engine."""
    jobs, keys = [], []
    for p in pages:
        for sec in p.get("sections", []):
            for b in sec.get("blocks", []):
                if "example" in b:
                    ex = b["example"]
                    keys.append(ex["key"])
                    jobs.append({"engine": ex["engine"], "input": ex["input"]})
    if not jobs:
        return {}
    try:
        results = engine.run(jobs)
        out = dict(zip(keys, results))
        CACHE.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8",
                         newline="\n")
        print(f"  examples: {len(out)} computed by the engine")
        return out
    except engine.EngineUnavailable as e:
        if CACHE.exists():
            print(f"  examples: engine unavailable ({e}); using cache")
            return json.loads(CACHE.read_text(encoding="utf-8"))
        print(f"  examples: engine unavailable ({e}); no cache -> placeholders")
        return {}


# ------------------------------------------------------------------- pieces
def calc_ui(p):
    ui = p["ui"]
    rows = []
    for f in ui["fields"]:
        fid = f["id"]
        help_id = f"{fid}-help"
        help_html = ""
        described = []
        if f.get("help"):
            described.append(help_id)
            help_html = f'<span class="help" id="{help_id}">{R.inline(f["help"])}</span>'
        desc = f' aria-describedby="{help_id}"' if described else ""
        if f.get("options"):
            # A fixed choice rather than a number; ui.js reads .value either way.
            opts = "".join(
                f'<option value="{R.esc(o["value"])}"'
                f'{" selected" if o["value"] == f.get("value") else ""}>'
                f'{R.esc(o["label"])}</option>'
                for o in f["options"]
            )
            control = f'<select id="{fid}" name="{fid}"{desc}>{opts}</select>'
            suffix = ""
        else:
            # kind "date" uses the browser's own date control; "text" is a plain
            # string field. Anything else is a number, which is the default.
            kind = f.get("kind", "number")
            attrs = [f'id="{fid}"', f'name="{fid}"',
                     'type="date"' if kind == "date" else 'type="text"']
            if kind == "number":
                attrs.append('inputmode="decimal"')
            attrs.append(f'value="{R.esc(f.get("value", ""))}"')
            if f.get("min") is not None:
                attrs.append(f'data-min="{f["min"]}"')
            if f.get("max") is not None:
                attrs.append(f'data-max="{f["max"]}"')
            control = f'<input {" ".join(attrs)}{desc}>'
            suffix = f'<span class="unit">{R.esc(f["suffix"])}</span>' if f.get("suffix") else ""
        rows.append(
            f'<div class="field"><label for="{fid}">{R.esc(f["label"])}</label>'
            f'<div class="inputrow">{control}{suffix}</div>{help_html}</div>'
        )
    cfg = {"engine": ui["engine"], "fields": ui["fields"], "outputs": ui["outputs"],
           "fixed": ui.get("fixed", {}), "schedule": ui.get("schedule"),
           "chart": ui.get("chart")}
    return f"""<section class="tool" aria-labelledby="tool-h">
  <h2 id="tool-h">Calculator</h2>
  <form id="calc" novalidate>
    <div class="fields">{"".join(rows)}</div>
    <div class="actions"><button type="submit">Calculate</button>
      <button type="reset" class="ghost">Reset</button></div>
  </form>
  <div id="calc-error" class="error" role="alert" hidden></div>
  <div id="calc-out" class="results" aria-live="polite" data-nocount></div>
  <div id="calc-schedule" class="tablewrap" data-nocount></div>
  <script type="application/json" id="calc-config">{json.dumps(cfg, ensure_ascii=False)}</script>
</section>"""


def tool_ui(p):
    return (
        '<section class="tool" aria-labelledby="tool-h">'
        '<h2 id="tool-h">Tool</h2>'
        '<p class="privacy" data-nocount>Everything runs in your browser '
        "&mdash; files are never uploaded.</p>"
        f'<div id="tool-root" data-tool="{R.esc(p["widget"])}"></div>'
        '<div id="tool-error" class="error" role="alert" hidden></div>'
        '<div id="tool-out" class="results" aria-live="polite" data-nocount></div>'
        "</section>"
    )


def toc(p):
    heads = [s["h"] for s in p.get("sections", []) if s.get("h")]
    if len(heads) < 3:
        return ""
    items = "".join(f'<li><a href="#{slugify(h)}">{R.esc(h)}</a></li>' for h in heads)
    return f'<nav class="toc" aria-label="On this page" data-nocount><h2>On this page</h2><ol>{items}</ol></nav>'


def slugify(s):
    return "".join(c if c.isalnum() else "-" for c in s.lower()).strip("-").replace("--", "-")


def sections_html(p, examples, site):
    out, mid_done = [], False
    secs = p.get("sections", [])
    for i, sec in enumerate(secs):
        body = "".join(R.block(b, examples) for b in sec.get("blocks", []))
        hid = slugify(sec["h"]) if sec.get("h") else f"s{i}"
        head = f'<h2 id="{hid}">{R.esc(sec["h"])}</h2>' if sec.get("h") else ""
        out.append(f"<section>{head}{body}</section>")
        if not mid_done and i == max(0, len(secs) // 2 - 1):
            out.append(R.ad("mid", site))
            mid_done = True
    return "".join(out)


# ------------------------------------------------------------------- render
def page_html(p, site, index, examples):
    slug = p["slug"]
    href = "/" if slug == "" else f"/{slug}/"
    canonical = site["siteUrl"] + href
    kind = p["type"]

    parent = {"calculator": ("/calculators/", "Calculators"),
              "tool": ("/tools/", "Tools"),
              "guide": ("/blog/", "Guides")}.get(kind)
    trail = [("/", "Home")] + ([parent] if parent else []) + [(href, p["h1"])]
    crumbs, crumb_schema = R.breadcrumb(site, trail)

    schema = [crumb_schema]
    if kind in ("calculator", "tool"):
        schema.append({
            "@context": "https://schema.org", "@type": "WebApplication",
            "name": p["h1"], "url": canonical, "description": p["description"],
            "applicationCategory": "FinanceApplication" if kind == "calculator" else "UtilitiesApplication",
            "operatingSystem": "Any browser",
            "browserRequirements": "Requires JavaScript",
            "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
        })
    if kind == "guide":
        schema.append({
            "@context": "https://schema.org", "@type": "Article",
            "headline": p["h1"], "description": p["description"], "url": canonical,
            "datePublished": p.get("date"), "dateModified": p.get("updated", p.get("date")),
            "author": {"@type": "Organization", "name": site["brand"]},
            "publisher": {"@type": "Organization", "name": site["brand"]},
        })
    faq_html, faq_schema = R.faq_section(p.get("faq", []))
    if faq_schema:
        schema.append(faq_schema)

    extra_js = []
    if kind == "calculator":
        extra_js = ["/assets/calc/core.js", "/assets/calc/ui.js"]
    elif kind == "tool":
        # Deferred scripts run in order: library first, unless the tool waits for it with Site.lib.
        extra_js = list(p.get("vendor", [])) + [f"/assets/tools/{p['widget']}.js"]
        if p.get("vendorLater"):
            extra_js.reverse()

    banner = ""
    if kind == "calculator":
        banner = ('<p class="banner" data-nocount>Estimates only. Not financial, tax, '
                  'or insurance advice. See the <a href="/disclaimer/">Disclaimer</a>. '
                  "Enter all amounts in one currency; results use the same currency.</p>")

    ui = ""
    if kind == "calculator":
        ui = calc_ui(p)
    elif kind == "tool":
        ui = tool_ui(p)

    meta = ""
    if kind == "guide":
        meta = (f'<p class="meta" data-nocount>Published '
                f'<time datetime="{R.esc(p.get("date", ""))}">{R.esc(p.get("date", ""))}</time>'
                f' &middot; updated <time datetime="{R.esc(p.get("updated", p.get("date", "")))}">'
                f'{R.esc(p.get("updated", p.get("date", "")))}</time></p>')

    body = (
        R.head(site, p, canonical, schema, extra_js)
        + R.header(site, href)
        + f'<main id="main" class="wrap {kind}">'
        + crumbs
        + f'<h1>{R.esc(p["h1"])}</h1>'
        + f'<p class="lede">{R.inline(p["lede"])}</p>'
        + meta + banner
        + R.ad("top", site)
        + ui
        + toc(p)
        + sections_html(p, examples, site)
        + faq_html
        + R.product_line(site, p.get("product"))
        + (R.promo(site) if p.get("cta") else "")
        + R.ad("bottom", site)
        + R.related_tools(p.get("relatedTools", []), index)
        # the cards just shown are not repeated in the wider list
        + R.related_section([x for x in p.get("related", []) if x not in p.get("relatedTools", [])], index)
        + "</main>"
        + R.footer(site)
    )
    return body


def hub_html(site, index, cfg, examples):
    """Hub pages (calculators / tools / guides) are generated from the index."""
    kind = cfg["kind"]
    members = [m for m in index.values() if m["type"] == kind]
    members.sort(key=lambda m: m.get("order", 999))
    cards = "".join(
        f'<li><a href="/{m["slug"]}/"><strong>{R.esc(m["h1"])}</strong>'
        f'<span>{R.esc(m["lede"])}</span></a></li>' for m in members
    )
    p = {"slug": cfg["slug"], "type": "page", "h1": cfg["h1"], "title": cfg["title"],
         "description": cfg["description"], "lede": cfg["lede"],
         "sections": cfg.get("sections", [])}
    href = f'/{cfg["slug"]}/'
    canonical = site["siteUrl"] + href
    crumbs, crumb_schema = R.breadcrumb(site, [("/", "Home"), (href, cfg["h1"])])
    return (
        R.head(site, p, canonical, [crumb_schema])
        + R.header(site, href)
        + f'<main id="main" class="wrap hub">{crumbs}<h1>{R.esc(cfg["h1"])}</h1>'
        + f'<p class="lede">{R.inline(cfg["lede"])}</p>'
        + R.ad("top", site)
        + sections_html(p, examples, site)
        + f'<ul class="cards grid">{cards}</ul>'
        + (R.promo(site) if cfg.get("cta") else "")
        + R.ad("bottom", site)
        + "</main>" + R.footer(site)
    )


def home_html(site, index, cfg, examples):
    def pick(kind, n):
        ms = sorted([m for m in index.values() if m["type"] == kind],
                    key=lambda m: m.get("order", 999))[:n]
        return "".join(
            f'<li><a href="/{m["slug"]}/"><strong>{R.esc(m["h1"])}</strong>'
            f'<span>{R.esc(m["lede"])}</span></a></li>' for m in ms
        )

    p = {"slug": "", "type": "page", "h1": cfg["h1"], "title": cfg["title"],
         "description": cfg["description"], "lede": cfg["lede"], "sections": cfg["sections"]}
    canonical = site["siteUrl"] + "/"
    schema = [{
        "@context": "https://schema.org", "@type": "WebSite",
        "name": site["brand"], "url": site["siteUrl"] + "/",
        "description": cfg["description"],
    }]
    return (
        R.head(site, p, canonical, schema)
        + R.header(site, "/")
        + f'<main id="main" class="wrap home"><h1>{R.esc(cfg["h1"])}</h1>'
        + f'<p class="lede">{R.inline(cfg["lede"])}</p>'
        + R.ad("top", site)
        + '<section><h2 id="popular-calculators">Popular calculators</h2>'
        + f'<ul class="cards grid">{pick("calculator", 6)}</ul>'
        + '<p><a class="more" href="/calculators/">See all calculators</a></p></section>'
        + '<section><h2 id="free-browser-tools">Free browser tools</h2>'
        + f'<ul class="cards grid">{pick("tool", 6)}</ul>'
        + '<p><a class="more" href="/tools/">See all tools</a></p></section>'
        # sections_html emits the mid slot itself, so do not add a second one here
        + sections_html(p, examples, site)
        + '<section><h2 id="guides">Guides</h2>'
        + f'<ul class="cards">{pick("guide", 3)}</ul>'
        + '<p><a class="more" href="/blog/">All guides</a></p></section>'
        + (R.promo(site) if cfg.get("cta") else "")
        + R.ad("bottom", site)
        + "</main>" + R.footer(site)
    )


# ------------------------------------------------------------------ outputs
def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def sitemap(site, urls):
    items = "".join(
        f"<url><loc>{site['siteUrl']}{u['href']}</loc>"
        f"<lastmod>{u['lastmod']}</lastmod>"
        f"<changefreq>{u['freq']}</changefreq>"
        f"<priority>{u['prio']}</priority></url>" for u in urls
    )
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            f"{items}</urlset>\n")


def feed(site, guides):
    now = datetime.now(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000")
    items = "".join(
        f"<item><title>{R.esc(g['h1'])}</title>"
        f"<link>{site['siteUrl']}/{g['slug']}/</link>"
        f"<guid>{site['siteUrl']}/{g['slug']}/</guid>"
        f"<description>{R.esc(g['lede'])}</description></item>" for g in guides
    )
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>'
            f"<title>{R.esc(site['brand'])} guides</title>"
            f"<link>{site['siteUrl']}/blog/</link>"
            f"<description>Guides that explain the calculations behind the tools.</description>"
            f"<language>{R.esc(site.get('lang', 'en'))}</language>"
            f"<lastBuildDate>{now}</lastBuildDate>{items}</channel></rss>\n")


def search_index(pages):
    """Titles and descriptions the pages already carry, plus Korean search words for the
    English-titled tools (content/search-ko.json; a tool without them stops the build)."""
    ko = json.loads((CONTENT / "search-ko.json").read_text(encoding="utf-8"))
    out = [{"title": p["title"], "description": p["description"], "url": f"/{p['slug']}/", "type": "도구", "keywords": ko[p["slug"]]}
           for p in sorted(pages, key=lambda p: (p["type"], p.get("order", 999))) if p["type"] in ("calculator", "tool")]
    arts = json.loads((CONTENT / "save" / "articles.json").read_text(encoding="utf-8"))
    arts = arts["articles"] if isinstance(arts, dict) else arts
    return out + [{"title": f"No.{a['no']} {a['title']}", "description": a["desc"],
                   "url": f"/save/no-{a['no']:02d}/", "type": "자료실"} for a in arts]


def search_html(site, index):
    """/search/ carries no ads: a results page has no editorial content of its own."""
    p = {"title": "Search Calculators, Tools and Guides | " + site["brand"],
         "description": "Search every ToolMint calculator and browser tool, and the Korean travel and household guides. 계산기, 도구, 자료실 글을 한 번에 검색하세요."}
    popular = "".join(
        f'<li><a href="/{m["slug"]}/"><strong>{R.esc(m["h1"])}</strong><span>{R.esc(m["lede"])}</span></a></li>'
        for m in sorted((m for m in index.values() if m["type"] == "calculator"), key=lambda m: m["order"])[:3])
    crumbs, crumb_schema = R.breadcrumb(site, [("/", "Home"), ("/search/", "Search")])
    return (
        R.head({**site, "adsEnabled": False}, p, site["siteUrl"] + "/search/", [crumb_schema], ["/assets/search.js"])
        + R.header(site, "/search/")
        + f'<main id="main" class="wrap">{crumbs}<h1>Search <span lang="ko">검색</span></h1>'
        '<form id="search-form" role="search" action="/search/"><div class="field">'
        '<label for="q">Calculators, tools and guides <span lang="ko">(계산기·도구·자료실)</span></label>'
        '<input type="text" id="q" name="q" autocomplete="off" enterkeyhint="search" aria-describedby="q-help">'
        '<span class="help" id="q-help">Search in English or Korean. '
        '<span lang="ko">한국어로도 찾을 수 있습니다. 계산기와 도구 화면은 영어입니다.</span></span></div></form>'
        '<p id="search-msg" class="meta" role="status"></p><ul id="search-out" class="cards"></ul>'
        '<section id="search-popular"><h2>Popular calculators <span lang="ko">인기 도구</span></h2>'
        f'<ul class="cards">{popular}</ul></section>'
        '<noscript><p>Search needs JavaScript. Browse <a href="/calculators/">all calculators</a> or '
        '<a href="/tools/">all tools</a>.</p></noscript></main>'
        + R.footer(site)
    )


def not_found(site):
    p = {"slug": "404", "type": "page", "h1": "Page not found",
         "title": f"Page not found | {site['brand']}",
         "description": "That page does not exist. Jump back to the calculators, the tools or the guides.",
         "lede": "That address does not exist on this site."}
    return (R.head(site, p, site["siteUrl"] + "/404.html", [])
            + R.header(site, "/")
            + '<main id="main" class="wrap"><h1>Page not found</h1>'
            '<p class="lede">That address does not exist on this site.</p>'
            '<ul><li><a href="/calculators/">All calculators</a></li>'
            '<li><a href="/tools/">All browser tools</a></li>'
            '<li><a href="/blog/">All guides</a></li></ul></main>'
            + R.footer(site))


def main():
    site = json.loads((CONTENT / "site.json").read_text(encoding="utf-8"))
    hubs = json.loads((CONTENT / "hubs.json").read_text(encoding="utf-8"))
    pages = load_pages()
    examples = collect_examples(pages)

    index = {
        p["slug"]: {"slug": p["slug"], "type": p["type"], "h1": p["h1"],
                    "lede": p.get("cardLede", p["lede"]), "order": p.get("order", 999),
                    "date": p.get("date", "")}
        for p in pages
    }

    # Stale generated directories are removed so a renamed slug cannot linger.
    for d in ROOT.iterdir():
        if d.is_dir() and d.name not in {
            ".git", "assets", "content", "scripts", "state", "logs", "node_modules",
            "save",  # Korean library, built by scripts/build_save.py (own sitemap)
            "docs",  # notes such as links_utm.md
        }:
            shutil.rmtree(d)

    urls, count = [], {"calculator": 0, "tool": 0, "guide": 0, "page": 0}
    for p in pages:
        html_text = page_html(p, site, index, examples)
        write(ROOT / p["slug"] / "index.html", html_text)
        count[p["type"]] += 1
        urls.append({"href": f"/{p['slug']}/",
                     "lastmod": p.get("updated", p.get("date", str(datetime.now().date()))),
                     "freq": "monthly" if p["type"] == "page" else "weekly",
                     "prio": "0.8" if p["type"] in ("calculator", "tool") else "0.6"})

    for cfg in hubs["hubs"]:
        write(ROOT / cfg["slug"] / "index.html", hub_html(site, index, cfg, examples))
        urls.append({"href": f"/{cfg['slug']}/", "lastmod": str(datetime.now().date()),
                     "freq": "daily", "prio": "0.7"})

    write(ROOT / "index.html", home_html(site, index, hubs["home"], examples))
    urls.insert(0, {"href": "/", "lastmod": str(datetime.now().date()),
                    "freq": "daily", "prio": "1.0"})

    write(ROOT / "search" / "index.html", search_html(site, index))
    write(ROOT / "search-index.json", json.dumps(search_index(pages), ensure_ascii=False, separators=(",", ":")) + "\n")
    urls.append({"href": "/search/", "lastmod": str(datetime.now().date()), "freq": "weekly", "prio": "0.3"})

    write(ROOT / "404.html", not_found(site))
    write(ROOT / "sitemap.xml", sitemap(site, urls))
    guides = sorted([m for m in index.values() if m["type"] == "guide"],
                    key=lambda m: m.get("date", ""), reverse=True)
    write(ROOT / "feed.xml", feed(site, guides))
    write(ROOT / "robots.txt",
          f"User-agent: *\nAllow: /\n\nSitemap: {site['siteUrl']}/sitemap.xml\n"
          f"Sitemap: {site['siteUrl']}/save/sitemap-ko.xml\n")  # Korean /save/ articles (hand-written)
    write(ROOT / "ads.txt", site["adsTxt"] + "\n")
    (ROOT / ".nojekyll").write_text("", encoding="utf-8")

    print(f"  pages: {count['calculator']} calculators, {count['tool']} tools, "
          f"{count['guide']} guides, {count['page']} static, "
          f"{len(hubs['hubs'])} hubs + home + 404")
    print(f"  sitemap urls: {len(urls)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
