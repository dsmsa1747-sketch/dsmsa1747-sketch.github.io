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
      copyBlocks(res);
    wireCopy();
    renderSchedule(res[(cfg.schedule && cfg.schedule.key) || 'schedule']);
  }

  function run(e) {
    if (e) e.preventDefault();
    var res = window.Calc[cfg.engine](readInputs());
    if (!res || res.ok === false) {
      errBox.textContent = (res && res.error) || 'Could not calculate with those values.';
      errBox.hidden = false;
      out.innerHTML = '';
      if (schedBox) schedBox.innerHTML = '';
      return;
    }
    errBox.hidden = true;
    errBox.textContent = '';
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
  /* Show a result straight away so the page is useful before any typing. */
  run(null);
})();
