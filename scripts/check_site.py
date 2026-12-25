"""Quality gate for the generated site.

Run:  PYTHONUTF8=1 python scripts/check_site.py
Exit: 0 when there are no FAIL lines, 1 otherwise. The full report is written
to logs/check_YYYY-MM-DD.txt as well as printed.

Checks word counts, near-duplicate text, internal links, required metadata and
schema, banned marketing language, leftover placeholders, ad slot counts,
page weight and the ads.txt contents.
"""
from html import unescape
import json
import re
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

MIN_WORDS = {"calculator": 600, "tool": 600, "guide": 1200, "page": 300, "hub": 150, "home": 150, "search": 0}
MAX_HTML_BYTES = 120 * 1024
MAX_TITLE = 60
MAX_DESC = 155
SHINGLE_LIMIT = 0.35
ADS_PER_PAGE = 3
# Outbound hosts the site is allowed to link to. Anything else is a FAIL: an
# editorial page that sends readers elsewhere should be a deliberate decision.
# Two are approved: the store band (litt.ly) and the per-page related-product
# line (gumroad). Every approved link also has to carry
# rel="noopener sponsored".
ALLOWED_EXTERNAL = {"litt.ly", "4327506206700.gumroad.com"}

# Single words are matched on word boundaries; phrases as plain substrings.
BANNED_WORDS = ["guaranteed", "risk-free", "riskfree", "best", "cure"]
BANNED_PHRASES = [
    "100%", "#1", "no.1", "get rich", "instant approval", "everyone qualifies",
    "double your income", "medical advice", "free money", "world's best", "the only",
]
PLACEHOLDERS = ["TODO", "FIXME", "lorem ipsum", "XXX", "{{", "}}", "[ ]"]

results = []


def ok(msg):
    results.append("PASS  " + msg)


def fail(msg):
    results.append("FAIL  " + msg)


def info(msg):
    results.append("      " + msg)


# ------------------------------------------------------------------- parsing
NOCOUNT = re.compile(r"<(\w+)[^>]*\sdata-nocount[^>]*>.*?</\1>", re.S)
SCRIPT = re.compile(r"<(script|style)\b.*?</\1>", re.S)
TAG = re.compile(r"<[^>]+>")


def body_text(html):
    """Visible prose inside <main>, excluding boilerplate marked data-nocount."""
    if "<main" not in html:
        return ""
    inner = html.split("<main", 1)[1].split("</main>")[0]
    inner = SCRIPT.sub(" ", inner)
    inner = NOCOUNT.sub(" ", inner)
    text = TAG.sub(" ", inner)
    return re.sub(r"\s+", " ", text.replace("&mdash;", " ").replace("&amp;", "&")).strip()


def words(text):
    return re.findall(r"[a-z0-9']+", text.lower())


def collect():
    """Map every generated html file to its page kind."""
    site = json.loads((ROOT / "content" / "site.json").read_text(encoding="utf-8"))
    hubs = json.loads((ROOT / "content" / "hubs.json").read_text(encoding="utf-8"))
    kinds = {}
    for folder, kind in (("calculators", "calculator"), ("tools", "tool"),
                         ("guides", "guide"), ("pages", "page")):
        d = ROOT / "content" / folder
        for f in sorted(d.glob("*.json")) if d.is_dir() else []:
            kinds[json.loads(f.read_text(encoding="utf-8"))["slug"]] = kind
    for h in hubs["hubs"]:
        kinds[h["slug"]] = "hub"
    kinds[""] = "home"
    kinds["search"] = "search"  # form and script only: no prose minimum, no ad slots
    return site, kinds


def main():
    site, kinds = collect()
    pages = {}
    for slug, kind in kinds.items():
        path = ROOT / "index.html" if slug == "" else ROOT / slug / "index.html"
        if not path.exists():
            fail(f"missing generated page for /{slug}/")
            continue
        html = path.read_text(encoding="utf-8")
        pages[slug] = {"kind": kind, "html": html, "text": body_text(html),
                       "bytes": len(html.encode("utf-8")), "path": path}
    if not pages:
        fail("no pages found; run scripts/build.py first")
        return report()

    info(f"{len(pages)} generated pages checked")

    # ---- word counts
    short = []
    for slug, p in pages.items():
        n = len(words(p["text"]))
        p["words"] = n
        if n < MIN_WORDS[p["kind"]]:
            short.append(f"/{slug}/ has {n} words, needs {MIN_WORDS[p['kind']]}")
    if short:
        for s in short:
            fail("word count: " + s)
    else:
        ok(f"word counts: every page meets its minimum "
           f"(calculators and tools {MIN_WORDS['calculator']}, guides {MIN_WORDS['guide']}, "
           f"static {MIN_WORDS['page']})")

    # ---- near-duplicate prose, 5-word shingles
    shingles = {}
    for slug, p in pages.items():
        w = words(p["text"])
        shingles[slug] = {" ".join(w[i:i + 5]) for i in range(max(0, len(w) - 4))}
    worst, worst_pair = 0.0, ("", "")
    slugs = sorted(shingles)
    for i, a in enumerate(slugs):
        for b in slugs[i + 1:]:
            sa, sb = shingles[a], shingles[b]
            if not sa or not sb:
                continue
            j = len(sa & sb) / len(sa | sb)
            if j > worst:
                worst, worst_pair = j, (a, b)
    if worst >= SHINGLE_LIMIT:
        fail(f"duplicate text: /{worst_pair[0]}/ and /{worst_pair[1]}/ overlap "
             f"{worst:.3f}, limit {SHINGLE_LIMIT}")
    else:
        ok(f"duplicate text: highest pair similarity {worst:.3f} "
           f"(/{worst_pair[0]}/ vs /{worst_pair[1]}/), limit {SHINGLE_LIMIT}")

    # ---- internal links resolve, no external links in the body
    valid = set()
    for slug in pages:
        valid.add("/" if slug == "" else f"/{slug}/")
    for extra in ("/404.html", "/sitemap.xml", "/robots.txt", "/ads.txt", "/feed.xml"):
        valid.add(extra)
    broken, external, approved = [], [], 0
    for slug, p in pages.items():
        for m in re.finditer(r'<a ([^>]*href="([^"]+)"[^>]*)>', p["html"]):
            attrs, href = m.group(1), m.group(2)
            if href.startswith("#"):
                continue
            if href.startswith("http://") or href.startswith("https://"):
                host = re.sub(r"^https?://([^/]+).*$", r"\1", href).lower()
                if host in ALLOWED_EXTERNAL and 'rel="noopener sponsored"' in attrs:
                    approved += 1
                else:
                    external.append(f"/{slug}/ -> {href}")
                continue
            target = href.split("#")[0]
            if target and target not in valid and not target.startswith("/assets/"):
                broken.append(f"/{slug}/ -> {href}")
    if broken:
        for b in broken[:20]:
            fail("broken internal link: " + b)
    else:
        ok(f"internal links: all {len(valid)} link targets resolve, 0 broken")
    if external:
        for e in external[:20]:
            fail("external link outside the allowlist, or missing rel: " + e)
    else:
        ok(f"external links: {approved} to allowlisted store hosts, each with "
           f"rel=\"noopener sponsored\"; 0 elsewhere")

    # ---- banned language and placeholders
    hits = []
    for slug, p in pages.items():
        low = p["text"].lower()
        for w in BANNED_WORDS:
            if re.search(r"\b" + re.escape(w) + r"\b", low):
                hits.append(f"/{slug}/ contains banned word '{w}'")
        for ph in BANNED_PHRASES:
            if ph in low:
                hits.append(f"/{slug}/ contains banned phrase '{ph}'")
        for ph in PLACEHOLDERS:
            if ph.lower() in low:
                hits.append(f"/{slug}/ contains placeholder '{ph}'")
    if hits:
        for h in hits[:30]:
            fail(h)
    else:
        ok(f"language: 0 banned terms ({len(BANNED_WORDS) + len(BANNED_PHRASES)} checked) "
           f"and 0 placeholders")

    # ---- metadata
    titles, descs, meta_fail = defaultdict(list), defaultdict(list), []
    for slug, p in pages.items():
        t = re.search(r"<title>(.*?)</title>", p["html"], re.S)
        d = re.search(r'<meta name="description" content="(.*?)">', p["html"], re.S)
        c = re.search(r'<link rel="canonical" href="(.*?)">', p["html"])
        if not t:
            meta_fail.append(f"/{slug}/ has no title")
        elif len(t.group(1)) > MAX_TITLE:
            meta_fail.append(f"/{slug}/ title is {len(t.group(1))} chars, limit {MAX_TITLE}")
        if not d:
            meta_fail.append(f"/{slug}/ has no meta description")
        elif len(d.group(1)) > MAX_DESC:
            meta_fail.append(f"/{slug}/ description is {len(d.group(1))} chars, limit {MAX_DESC}")
        if not c:
            meta_fail.append(f"/{slug}/ has no canonical")
        if t:
            titles[t.group(1)].append(slug)
        if d:
            descs[d.group(1)].append(slug)
    for value, owners in list(titles.items()) + list(descs.items()):
        if len(owners) > 1:
            meta_fail.append("duplicate title or description across " + ", ".join(owners))
    if meta_fail:
        for m in meta_fail[:30]:
            fail("metadata: " + m)
    else:
        ok(f"metadata: titles within {MAX_TITLE} chars, descriptions within {MAX_DESC}, "
           "all unique, canonical present")

    # ---- the Korean library (/save/) shares the domain, so titles, descriptions
    # and headings must be present and unique across both. Old-address redirects
    # never appear in search and are skipped.
    seen, uniq_fail, n = defaultdict(list), [], 0
    files = [p["path"] for p in pages.values()] + sorted((ROOT / "save").rglob("index.html"))
    for path in files:
        html = path.read_text(encoding="utf-8")
        if 'http-equiv="refresh"' in html:
            continue
        n += 1
        where = "/" + path.parent.relative_to(ROOT).as_posix().strip(".") + "/"
        for name, pat in (("title", r"<title>(.*?)</title>"),
                          ("description", r'<meta name="description" content="(.*?)">'),
                          ("h1", r"<h1[^>]*>(.*?)</h1>")):
            m = re.search(pat, html, re.S)
            value = re.sub(r"\s+", " ", TAG.sub("", m.group(1))).strip() if m else ""
            if not value:
                uniq_fail.append(f"{where} has no {name}")
            else:
                seen[(name, value.lower())].append(where)
    uniq_fail += [f"duplicate {k[0]} across " + ", ".join(v) for k, v in seen.items() if len(v) > 1]
    if uniq_fail:
        for u in uniq_fail[:30]:
            fail("site-wide metadata: " + u)
    else:
        ok(f"site-wide metadata: 0 missing and 0 duplicate titles, descriptions or h1 on {n} pages including /save/")

    # ---- schema
    schema_fail = []
    for slug, p in pages.items():
        blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', p["html"], re.S)
        types = set()
        for b in blocks:
            try:
                types.add(json.loads(b).get("@type"))
            except json.JSONDecodeError as e:
                schema_fail.append(f"/{slug}/ has invalid JSON-LD: {e}")
        need = {"calculator": {"BreadcrumbList", "WebApplication", "FAQPage"},
                "tool": {"BreadcrumbList", "WebApplication", "FAQPage"},
                "guide": {"BreadcrumbList", "Article", "FAQPage"},
                "page": {"BreadcrumbList"},
                "hub": {"BreadcrumbList"},
                "search": {"BreadcrumbList"},
                "home": {"WebSite"}}[p["kind"]]
        missing = need - types
        if missing:
            schema_fail.append(f"/{slug}/ missing schema {sorted(missing)}")
    if schema_fail:
        for s in schema_fail[:30]:
            fail("schema: " + s)
    else:
        ok("schema: every page carries its required JSON-LD types and all blocks parse")

    # ---- FAQ: what the page shows and what FAQPage declares must be the same text
    def plain(x):
        return re.sub(r"\s+", "", unescape(TAG.sub("", x)))

    faq_fail, faq_n = [], 0
    for slug, p in pages.items():
        shown = re.search(r'<section id="faq">(.*?)</section>', p["html"], re.S)
        shown = re.findall(r"<summary>(.*?)</summary>(.*?)</details>", shown.group(1), re.S) if shown else []
        declared = []
        for b in re.findall(r'<script type="application/ld\+json">(.*?)</script>', p["html"], re.S):
            try:
                d = json.loads(b)
            except json.JSONDecodeError:
                continue   # reported by the schema check
            if d.get("@type") == "FAQPage":
                declared += [(q["name"], q["acceptedAnswer"]["text"]) for q in d["mainEntity"]]
        if p["kind"] in ("calculator", "tool") and not shown:
            faq_fail.append(f"/{slug}/ shows no FAQ")
        if len(shown) != len(declared):
            faq_fail.append(f"/{slug}/ shows {len(shown)} questions but FAQPage has {len(declared)}")
        elif [(plain(q), plain(t)) for q, t in shown] != [(plain(q), plain(t)) for q, t in declared]:
            faq_fail.append(f"/{slug}/ FAQ text differs from its FAQPage data")
        if any(not plain(q) or not plain(t) for q, t in shown + declared):
            faq_fail.append(f"/{slug}/ has an empty question or answer")
        faq_n += len(shown)
    if faq_fail:
        for x in faq_fail[:30]:
            fail("faq: " + x)
    else:
        ok(f"faq: {faq_n} questions, each shown once with the same text in FAQPage, none empty")

    # ---- breadcrumbs and sitemaps, English site and /save/ together. The home page
    # needs no breadcrumb; the 404 page, noindex pages and redirects must stay out.
    listed = [u for f in ("sitemap.xml", "save/sitemap-ko.xml")
              for u in re.findall(r"<loc>(.*?)</loc>", (ROOT / f).read_text(encoding="utf-8"))]
    crumb_fail, indexable = [], set()
    for path in files:
        html = path.read_text(encoding="utf-8")
        if path.name == "404.html" or "noindex" in html or 'http-equiv="refresh"' in html:
            continue
        canon = (re.search(r'rel="canonical" href="(.*?)"', html) or [None, ""])[1]
        rel = path.parent.relative_to(ROOT).as_posix().strip(".")
        indexable.add(canon or rel)
        if not rel:
            continue
        try:
            data = [json.loads(b) for b in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)]
        except json.JSONDecodeError as e:
            crumb_fail.append(f"/{rel}/ has invalid JSON-LD: {e}")
            continue
        flat = [d for b in data for d in (b if isinstance(b, list) else [b])]
        lists = [d for d in flat if d.get("@type") == "BreadcrumbList"]
        if len(lists) != 1:
            crumb_fail.append(f"/{rel}/ has {len(lists)} BreadcrumbList blocks, expected 1")
        elif lists[0]["itemListElement"][-1]["item"] != canon:
            crumb_fail.append(f"/{rel}/ breadcrumb does not end at its canonical URL")
        if len(re.findall(r'<nav[^>]*aria-label="breadcrumb"', html, re.I)) != 1:
            crumb_fail.append(f"/{rel}/ does not show exactly one breadcrumb line")
    crumb_fail += [f"{u} is indexable but in no sitemap" for u in sorted(indexable - set(listed))]
    crumb_fail += [f"{u} is in a sitemap but not indexable" for u in sorted(set(listed) - indexable)]
    if len(listed) != len(set(listed)):
        crumb_fail.append("a url is listed twice across the sitemaps")
    if crumb_fail:
        for c in crumb_fail[:30]:
            fail("breadcrumb/sitemap: " + c)
    else:
        ok(f"breadcrumb/sitemap: {len(indexable)} indexable pages all listed once, each with one matching breadcrumb")

    # ---- ad slots
    slot_fail = []
    for slug, p in pages.items():
        n = len(re.findall(r'class="adslot"', p["html"]))
        want = 0 if p["kind"] == "search" else ADS_PER_PAGE
        if n != want:
            slot_fail.append(f"/{slug}/ has {n} ad slots, expected {want}")
    if slot_fail:
        for s in slot_fail[:30]:
            fail("ads: " + s)
    else:
        ok(f"ads: exactly {ADS_PER_PAGE} slots on every page, none on /search/")

    # ---- every referenced asset exists, and tool pages embed usable wiring
    asset_fail = []
    for slug, p in pages.items():
        refs = re.findall(r'(?:src|href)="(/assets/[^"]+)"', p["html"])
        for ref in set(refs):
            if not (ROOT / ref.lstrip("/")).exists():
                asset_fail.append(f"/{slug}/ references missing {ref}")
        if p["kind"] == "calculator":
            cfg = re.search(r'id="calc-config">(.*?)</script>', p["html"], re.S)
            if not cfg:
                asset_fail.append(f"/{slug}/ has no calc-config block")
            else:
                try:
                    c = json.loads(cfg.group(1))
                    if not c.get("engine") or not c.get("fields") or not c.get("outputs"):
                        asset_fail.append(f"/{slug}/ calc-config is incomplete")
                except json.JSONDecodeError as e:
                    asset_fail.append(f"/{slug}/ calc-config is not valid JSON: {e}")
            for need in ("/assets/calc/core.js", "/assets/calc/ui.js"):
                if need not in p["html"]:
                    asset_fail.append(f"/{slug}/ does not load {need}")
        if p["kind"] == "tool":
            w = re.search(r'data-tool="([^"]+)"', p["html"])
            if not w:
                asset_fail.append(f"/{slug}/ has no data-tool root")
            elif f'/assets/tools/{w.group(1)}.js' not in p["html"]:
                asset_fail.append(f"/{slug}/ does not load its widget script")
    if asset_fail:
        for a in asset_fail[:30]:
            fail("assets: " + a)
    else:
        ok("assets: every referenced asset exists; calculator configs parse and "
           "tool pages load their widget")

    # ---- page weight
    heavy = [f"/{s}/ is {p['bytes'] // 1024} KB" for s, p in pages.items()
             if p["bytes"] > MAX_HTML_BYTES]
    if heavy:
        for h in heavy:
            fail("page weight: " + h)
    else:
        biggest = max(pages.items(), key=lambda kv: kv[1]["bytes"])
        ok(f"page weight: largest is /{biggest[0]}/ at {biggest[1]['bytes'] // 1024} KB, "
           f"limit {MAX_HTML_BYTES // 1024} KB")

    # ---- root files
    adstxt = (ROOT / "ads.txt").read_text(encoding="utf-8").strip()
    if adstxt == site["adsTxt"]:
        ok(f"ads.txt matches the publisher line exactly: {adstxt}")
    else:
        fail(f"ads.txt is {adstxt!r}, expected {site['adsTxt']!r}")

    sm = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
    locs = re.findall(r"<loc>(.*?)</loc>", sm)
    if len(locs) == len(pages):
        ok(f"sitemap.xml lists {len(locs)} urls, matching the {len(pages)} indexable pages")
    else:
        fail(f"sitemap.xml lists {len(locs)} urls but {len(pages)} pages were generated")
    if len(set(locs)) != len(locs):
        fail("sitemap.xml contains duplicate urls")

    # ---- speed: nothing in <head> may hold up the first paint, images reserve their space
    slow, n_html = [], 0
    for path in sorted(ROOT.rglob("*.html")):
        rel = path.relative_to(ROOT).as_posix()
        if rel.startswith((".git", "logs/", "node_modules/")):
            continue
        n_html += 1
        html = path.read_text(encoding="utf-8")
        for attrs in re.findall(r"<script\b([^>]*)>", html.split("</head>")[0]):
            if "src=" in attrs and not re.search(r"\b(async|defer)\b|type=\"module\"", attrs):
                slow.append(f"{rel} has a blocking script in <head>: {attrs.strip()[:80]}")
        for img in re.findall(r"<img\b[^>]*>", html):
            if not (re.search(r"\bwidth=", img) and re.search(r"\bheight=", img)):
                slow.append(f"{rel} has an img without width and height: {img[:80]}")
    if slow:
        for x in slow[:30]:
            fail("speed: " + x)
    else:
        ok(f"speed: {n_html} html files, no blocking script in <head>, no img without width and height")

    robots = (ROOT / "robots.txt").read_text(encoding="utf-8")
    if "Allow: /" in robots and "sitemap.xml" in robots.lower() and "Disallow: /" not in robots:
        ok("robots.txt allows crawling and points at the sitemap")
    else:
        fail("robots.txt does not allow crawling or is missing the sitemap line")

    if (ROOT / ".nojekyll").exists():
        ok(".nojekyll present, so GitHub Pages serves files beginning with an underscore")
    else:
        fail(".nojekyll is missing")

    # ---- summary counts for the report
    by_kind = defaultdict(int)
    for p in pages.values():
        by_kind[p["kind"]] += 1
    info("page counts: " + ", ".join(f"{k} {v}" for k, v in sorted(by_kind.items())))
    info("word totals: " + ", ".join(
        f"{k} min {min(p['words'] for p in pages.values() if p['kind'] == k)}"
        for k in sorted(by_kind)))
    return report()


def report():
    fails = [r for r in results if r.startswith("FAIL")]
    passes = [r for r in results if r.startswith("PASS")]
    text = "\n".join(results)
    text += f"\n\nRESULT: {len(passes)} checks passed, {len(fails)} FAIL\n"
    out = ROOT / "logs" / f"check_{date.today().isoformat()}.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding="utf-8")
    print(text)
    print(f"written to {out.relative_to(ROOT)}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
