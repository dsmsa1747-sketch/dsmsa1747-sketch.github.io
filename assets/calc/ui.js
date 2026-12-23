/* Generic calculator wiring. Reads the JSON config the page embeds, calls the
   matching function in core.js and renders the result list. One file serves
   every calculator page, so the pages stay plain HTML. */
(function () {
  'use strict';
  var cfgEl = document.getElementById('calc-config');
  var form = document.getElementById('calc');
  if (!cfgEl || !form || !window.Calc) return;

  var cfg = JSON.parse(cfgEl.textContent);
  var out = document.getElementById('calc-out');
  var errBox = document.getElementById('calc-error');
  var schedBox = document.getElementById('calc-schedule');

  function readInputs() {
    var data = {};
    cfg.fields.forEach(function (f) {
      var el = document.getElementById(f.id);
      data[f.id] = el ? el.value : '';
    });
    Object.keys(cfg.fixed || {}).forEach(function (k) { data[k] = cfg.fixed[k]; });
    return data;
  }

  /* Share link: ?a=..&b=.., one letter per field in page order, so reordering the
     fields of a page breaks links already sent. The visit counter owns "v", which
     no page reaches (21 fields). Only numbers and fixed choices are carried; a page
     with a date or free-text field gets no button, because its link would open on a
     different result. */
  var MAX_QUERY = 200;
  var shareable = cfg.fields.length <= 21 && cfg.fields.every(function (f) {
    return f.options || (f.kind || 'number') === 'number';
  });
  var shown = null;   /* the inputs behind the result on screen */

  /* Rates are often quoted to three decimals (6.875%), money is not. */
  function decimals(f) { return /^%/.test(f.suffix || '') ? 3 : 2; }

  /* The value as it travels in the link, or null when it is not acceptable. */
  function cleanValue(f, raw) {
    raw = String(raw === null || raw === undefined ? '' : raw).trim();
    if (f.options) {
      return f.options.some(function (o) { return String(o.value) === raw; }) ? raw : null;
    }
    var t = raw.replace(/[\s,]/g, '');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
    var m = Math.pow(10, decimals(f));
    var n = Math.round(Number(t) * m) / m;
    if (!isFinite(n) || Math.abs(n) > 1e15) return null;
    if (f.min !== undefined && f.min !== null && n < f.min) return null;
    if (f.max !== undefined && f.max !== null && n > f.max) return null;
    return String(n);
  }

  function key(i) { return String.fromCharCode(97 + i); }

  /* { url, rounded } or { error } */
  function shareLink(data) {
    var all = [], changed = [], rounded = false, bad = false;
    cfg.fields.forEach(function (f, i) {
      var v = cleanValue(f, data[f.id]);
      if (v === null) { bad = true; return; }
      if (!f.options && Number(v) !== Number(String(data[f.id]).replace(/[\s,]/g, ''))) rounded = true;
      var pair = key(i) + '=' + encodeURIComponent(v);
      all.push(pair);
      if (v !== cleanValue(f, f.value)) changed.push(pair);
    });
    if (bad) return { error: 'One of these values is too small or too large to fit in a link.' };
    var q = '?' + all.join('&');
    if (q.length > MAX_QUERY) q = '?' + changed.join('&');
    if (q.length > MAX_QUERY) return { error: 'These values are too long to fit in a link.' };
    return { url: location.origin + location.pathname + q, rounded: rounded };
  }

  /* Fill the form from a share link. Anything invalid keeps the page default. */
  function applyQuery() {
    if (!shareable || !location.search) return;
    var q = new URLSearchParams(location.search);
    cfg.fields.forEach(function (f, i) {
      if (!q.has(key(i))) return;
      var v = cleanValue(f, q.get(key(i)));
      var el = document.getElementById(f.id);
      if (v !== null && el) el.value = v;
    });
  }

  function shareHtml() {
    if (!shareable) return '';
    return '<div class="share"><button type="button" class="ghost" id="share-btn">Copy link to this result</button>' +
      '<p class="outnote" id="share-msg">The link contains the numbers entered above, so anyone who has it can see them.</p>' +
      '<input type="text" id="share-url" aria-label="Link to this result" readonly hidden></div>';
  }

  function wireShare() {
    var b = document.getElementById('share-btn');
    if (!b) return;
    var msg = document.getElementById('share-msg');
    var box = document.getElementById('share-url');
    b.addEventListener('click', function () {
      var s = shareLink(shown);
      if (s.error) { msg.textContent = s.error; return; }
      var note = s.rounded ? ' Values are rounded in the link (rates to 3 decimals, others to 2), so its result can differ slightly.' : '';
      function manual() {
        box.value = s.url; box.hidden = false; box.focus(); box.select();
        msg.textContent = 'Copying is blocked here. Select the link below and copy it.' + note;
      }
      if (!navigator.clipboard || !navigator.clipboard.writeText) { manual(); return; }
      navigator.clipboard.writeText(s.url).then(function () {
        box.hidden = true;
        msg.textContent = 'Link copied. Anyone who has it can see these numbers.' + note;
      }, manual);
    });
  }

  /* The loan pages predate the columns option, so their layout is the default. */
  var LOAN_COLS = [
    { key: 'year', label: 'Year', fmt: 'int' },
    { key: 'interest', label: 'Interest paid', fmt: 'money' },
    { key: 'principal', label: 'Principal paid', fmt: 'money' },
    { key: 'balance', label: 'Balance left', fmt: 'money' }
  ];

  /* A plain SVG line drawn from the same rows the table shows. No library and
     no canvas; the viewBox does the scaling. */
  function chartSvg(rows, chart) {
    var vals = rows.map(function (r) { return Number(r[chart.y]) || 0; });
    var max = Math.max.apply(null, vals);
    var min = Math.min.apply(null, [0].concat(vals));
    var span = max - min || 1;
    var w = 600, h = 180, pad = 6;
    var pts = vals.map(function (v, i) {
      var x = vals.length > 1 ? (i / (vals.length - 1)) * (w - pad * 2) + pad : w / 2;
      var y = h - pad - ((v - min) / span) * (h - pad * 2);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    return '<figure class="chart" data-nocount>' +
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" preserveAspectRatio="none" ' +
      'aria-label="' + chart.alt + '">' +
      '<polyline points="' + pts + '" fill="none" stroke="currentColor" ' +
      'stroke-width="3" stroke-linejoin="round"></polyline></svg>' +
      '<figcaption>' + chart.caption + '</figcaption></figure>';
  }

  function renderSchedule(rows) {
    if (!schedBox) return;
    if (!cfg.schedule || !rows || !rows.length) { schedBox.innerHTML = ''; return; }
    var cols = cfg.schedule.columns || LOAN_COLS;
    var head = cols.map(function (c) {
      return '<th scope="col">' + c.label + '</th>';
    }).join('');
    var body = rows.map(function (r) {
      return '<tr>' + cols.map(function (c) {
        return '<td>' + Site.fmt(r[c.key], c.fmt) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    var chart = (cfg.chart && rows.length > 1) ? chartSvg(rows, cfg.chart) : '';
    schedBox.innerHTML = chart + '<table><caption>' + cfg.schedule.caption +
      '</caption><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* fmt "copy": a block of text the reader is meant to take away, shown in a
     read-only textarea with a copy button rather than squeezed into a <dd>. */
  function copyBlocks(res) {
    var blocks = cfg.outputs.filter(function (o) { return o.fmt === 'copy'; });
    if (!blocks.length) return '';
    return blocks.map(function (o, i) {
      var v = res[o.key];
      if (v === null || v === undefined || v === '') return '';
      return '<div class="copyblock"><h3>' + o.label + '</h3>' +
        '<textarea id="cp' + i + '" rows="10" readonly>' + esc(v) + '</textarea>' +
        '<button type="button" class="ghost" data-copy="cp' + i + '">Copy text</button></div>';
    }).join('');
  }

  function wireCopy() {
    out.querySelectorAll('button[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var ta = document.getElementById(b.dataset.copy);
        if (ta) Site.copy(ta.value, b);
      });
    });
  }

  function render(res) {
    var rows = cfg.outputs.filter(function (o) { return o.fmt !== 'copy'; }).map(function (o) {
      var v = res[o.key];
      var text = (o.fmt === 'text') ? (v === null || v === undefined ? 'not available' : String(v))
        : Site.fmt(v, o.fmt);
      return '<div' + (o.primary ? ' class="primary"' : '') + '><dt>' + o.label +
        '</dt><dd>' + esc(text) + '</dd></div>';
    }).join('');
    var note = res.note ? '<p class="outnote">' + esc(res.note) + '</p>' : '';
    out.innerHTML = '<dl>' + rows + '</dl>' + note +
      '<p class="outnote">These figures come from the values you entered and the ' +
      'formula shown below. Fees, taxes and rate changes are not included.</p>' +
      copyBlocks(res) + shareHtml();
    wireCopy();
    wireShare();
    renderSchedule(res[(cfg.schedule && cfg.schedule.key) || 'schedule']);
  }

  function run(e) {
    if (e) e.preventDefault();
    var data = readInputs();
    var res = window.Calc[cfg.engine](data);
    if (!res || res.ok === false) {
      errBox.textContent = (res && res.error) || 'Could not calculate with those values.';
      errBox.hidden = false;
      out.innerHTML = '';
      if (schedBox) schedBox.innerHTML = '';
      return;
    }
    errBox.hidden = true;
    errBox.textContent = '';
    shown = data;
    render(res);
  }

  form.addEventListener('submit', run);
  form.addEventListener('reset', function () {
    setTimeout(function () {
      errBox.hidden = true;
      out.innerHTML = '';
      if (schedBox) schedBox.innerHTML = '';
    }, 0);
  });
  applyQuery();
  /* Show a result straight away so the page is useful before any typing. */
  run(null);
})();
