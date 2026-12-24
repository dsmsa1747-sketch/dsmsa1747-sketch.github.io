/* Site search over /search-index.json. Plain substring match on the page titles,
   descriptions and Korean search words; the query stays in this tab. */
(function () {
  'use strict';
  var box = document.getElementById('q');
  if (!box) return;
  var list = document.getElementById('search-out');
  var msg = document.getElementById('search-msg');
  var popular = document.getElementById('search-popular');
  var index = null;

  function norm(s) { return s.normalize('NFC').toLowerCase(); }

  function find(q) {
    var words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return index.map(function (it) {
      var t = norm(it.title + ' ' + (it.keywords || '')), all = t + ' ' + norm(it.description);
      if (!words.every(function (w) { return all.indexOf(w) !== -1; })) return null;
      return { it: it, hits: words.filter(function (w) { return t.indexOf(w) !== -1; }).length };
    }).filter(Boolean).sort(function (a, b) { return b.hits - a.hits; })   // title matches first
      .map(function (r) { return r.it; });
  }

  function row(it) {
    var li = document.createElement('li'), a = document.createElement('a');
    var strong = document.createElement('strong'), desc = document.createElement('span');
    a.href = it.url;
    strong.textContent = it.title;
    desc.textContent = it.type + ' · ' + it.description;
    if (it.type === '자료실') a.lang = 'ko';
    a.appendChild(strong); a.appendChild(desc); li.appendChild(a);
    return li;
  }

  function show() {
    if (!index) return;
    var q = box.value.trim(), found = find(q);
    list.textContent = '';
    found.forEach(function (it) { list.appendChild(row(it)); });
    msg.textContent = !q ? '' : found.length ? found.length + (found.length === 1 ? ' result' : ' results') + ' · 검색 결과 ' + found.length + '건'
      : '검색 결과가 없습니다 · No results';
    popular.hidden = found.length > 0;
    history.replaceState(null, '', location.pathname + (q ? '?q=' + encodeURIComponent(q) : ''));
  }

  box.value = new URLSearchParams(location.search).get('q') || '';
  box.addEventListener('input', show);
  document.getElementById('search-form').addEventListener('submit', function (e) { e.preventDefault(); show(); });
  fetch('/search-index.json').then(function (r) {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }).then(function (d) { index = d; show(); }).catch(function () {
    msg.textContent = 'Search did not load. Reload the page. · 검색을 불러오지 못했습니다. 새로고침해 주세요.';
  });
})();
