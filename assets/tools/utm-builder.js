/* UTM link builder: assembles a tagged campaign URL from the fields below.
   Runs entirely in the page — no shortener, no redirect, no redirect lookup.
   The link you copy is the destination itself with five parameters added. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'utm-builder') return;

  var FIELDS = [
    ['source', 'Source (utm_source)', 'newsletter', 'Where the click comes from: the platform, site or list.'],
    ['medium', 'Medium (utm_medium)', 'email', 'The kind of traffic: email, cpc, social, referral, banner.'],
    ['campaign', 'Campaign (utm_campaign)', 'spring_sale', 'The specific push: a product launch, a promotion, a date.'],
    ['term', 'Term (utm_term)', '', 'Optional. The paid keyword, when the link is for a search ad.'],
    ['content', 'Content (utm_content)', '', 'Optional. Which link or creative it was, for A/B tests.']
  ];

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var rows = FIELDS.map(function (f) {
    return '<div class="field"><label for="u-' + f[0] + '">' + esc(f[1]) + '</label>' +
      '<div class="inputrow"><input id="u-' + f[0] + '" type="text" value="' + esc(f[2]) + '"></div>' +
      '<span class="help">' + esc(f[3]) + '</span></div>';
  }).join('');

  root.innerHTML =
    '<form id="utm-form" novalidate>' +
    '<div class="field"><label for="u-url">Destination URL</label>' +
    '<div class="inputrow"><input id="u-url" type="text" value="https://example.com/pricing"></div>' +
    '<span class="help">The page you are sending people to. Include https:// and the full path.</span></div>' +
    '<div class="fields">' + rows + '</div>' +
    '<div class="fields">' +
    '<div class="field"><label for="u-lower">' +
    '<input type="checkbox" id="u-lower" checked> Lowercase every value</label>' +
    '<span class="help">Analytics tools treat Email and email as two different sources.</span></div>' +
    '<div class="field"><label for="u-spaces">' +
    '<input type="checkbox" id="u-spaces" checked> Turn spaces into underscores</label>' +
    '<span class="help">A raw space in a value is what breaks most tagged links.</span></div>' +
    '</div>' +
    '<div class="actions"><button type="submit">Build the link</button>' +
    '<button type="reset" class="ghost">Clear</button></div>' +
    '</form>';

  var out = document.getElementById('tool-out');
  var urlEl = document.getElementById('u-url');
  var lastUrl = '';

  function clean(v) {
    if (document.getElementById('u-lower').checked) v = v.toLowerCase();
    if (document.getElementById('u-spaces').checked) v = v.replace(/\s+/g, '_');
    return v.trim();
  }

  function build() {
    var raw = urlEl.value.trim();
    if (!raw) {
      out.innerHTML = '';
      lastUrl = '';
      return 'Enter a destination URL.';
    }
    if (!/^https?:\/\//i.test(raw)) return 'The destination must start with http:// or https://.';
    var hash = '';
    var hashAt = raw.indexOf('#');
    if (hashAt !== -1) { hash = raw.slice(hashAt); raw = raw.slice(0, hashAt); }
    var q = raw.indexOf('?');
    var path = q === -1 ? raw : raw.slice(0, q);
    var kept = [];
    if (q !== -1) {
      raw.slice(q + 1).split('&').forEach(function (part) {
        if (!part) return;
        var k = part.split('=')[0].toLowerCase();
        if (k.indexOf('utm_') === 0) return;
        kept.push(part);
      });
    }
    var added = [];
    FIELDS.forEach(function (f) {
      var v = clean(document.getElementById('u-' + f[0]).value);
      if (v) added.push('utm_' + f[0] + '=' + encodeURIComponent(v));
    });
    if (!added.length) return 'Enter at least a source, a medium or a campaign name.';
    var query = kept.concat(added).join('&');
    lastUrl = path + '?' + query + hash;
    var used = added.map(function (a) {
      var bits = a.split('=');
      return '<tr><th scope="row">' + esc(bits[0]) + '</th><td>' +
        esc(decodeURIComponent(bits[1])) + '</td></tr>';
    }).join('');
    out.innerHTML = '<dl><div class="primary"><dt>Tagged link</dt><dd style="word-break:break-all">' +
      esc(lastUrl) + '</dd></div></dl>' +
      '<div class="actions"><button type="button" id="u-copy">Copy the link</button></div>' +
      '<div class="tablewrap"><table><caption>Parameters this link carries' +
      (kept.length ? ', plus ' + kept.length + ' from the destination you pasted' : '') +
      '</caption><tbody>' + used + '</tbody></table></div>' +
      '<p class="outnote">The link points straight at your page. Nothing is shortened and ' +
      'nothing is counted here, so the visit is attributed by your own analytics once it lands.</p>';
    var copyBtn = document.getElementById('u-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        Site.copy(lastUrl, this);
      });
    }
    return '';
  }

  function run(e) {
    if (e) e.preventDefault();
    var err = build();
    var box = document.getElementById('tool-error');
    if (err) { box.textContent = err; box.hidden = false; out.innerHTML = ''; }
    else { box.hidden = true; box.textContent = ''; }
  }

  document.getElementById('utm-form').addEventListener('submit', run);
  document.getElementById('utm-form').addEventListener('reset', function () {
    setTimeout(function () {
      out.innerHTML = '';
      document.getElementById('tool-error').hidden = true;
      urlEl.value = 'https://example.com/pricing';
    }, 0);
  });
  root.querySelectorAll('input').forEach(function (el) {
    el.addEventListener('input', function () {
      if (lastUrl) run(null);
    });
  });
  run(null);
})();
