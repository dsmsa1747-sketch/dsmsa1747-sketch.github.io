"""떠날돈 자료실(/save/) 검사: 링크 깨짐·금지어·고지·CPA/아마존 링크·광고 배치. 문제가 있으면 종료 코드 1."""
import pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
BAN = ["아정당", "현금", "지원금", "최저가", "코웨이", "쿠쿠", "청호나이스", "SK매직", "웰스", "LG전자", "삼성전자", "바디프랜드"]
NOLINK = ["ajd.co.kr", "dbsense", "디비센스", "amazon.", "amzn.to", "muonliving"]
COUPANG = "이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."
bad, links = [], 0
pages = sorted((ROOT / "save").rglob("index.html"))
for f in pages:
    s = f.read_text(encoding="utf-8"); n = f.parent.relative_to(ROOT).as_posix()
    bad += [f"{n}: 금지어 {w}" for w in BAN if w in s] + [f"{n}: 금지 링크 {w}" for w in NOLINK if w in s]
    for h in re.findall(r'href="(/[^"]*)"', s):
        links += 1; p = h.split("#")[0].split("?")[0]
        if p == "/tteonaldon/": continue  # 같은 호스트의 다른 저장소
        t = ROOT / p.lstrip("/")
        if not (t / "index.html" if p.endswith("/") else t).exists(): bad.append(f"{n}: 깨진 링크 {h}")
    aff = re.findall(r"<a [^>]*link\.coupang\.com[^>]*>", s)
    if aff:
        if s.count(COUPANG) < 2: bad.append(f"{n}: 쿠팡 고지 상·하단 누락")
        if len(aff) > 5: bad.append(f"{n}: 제휴 링크 5개 초과")
        if any('rel="sponsored noopener"' not in a for a in aff): bad.append(f"{n}: rel 누락")
        if "adsbygoogle" in s: bad.append(f"{n}: 제휴 링크와 애드센스가 한 페이지에 있음")
print("\n".join(bad)); print(f"/save/ 페이지 {len(pages)}, 내부 링크 {links}, 문제 {len(bad)}")
sys.exit(bool(bad))
