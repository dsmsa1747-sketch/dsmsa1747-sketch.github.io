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

  function renderSchedule(rows) {
    if (!schedBox) return;
    if (!cfg.schedule || !rows || !rows.length) { schedBox.innerHTML = ''; return; }
    var head = '<tr><th scope="col">Year</th><th scope="col">Interest paid</th>' +
      '<th scope="col">Principal paid</th><th scope="col">Balance left</th></tr>';
    var body = rows.map(function (r) {
      return '<tr><td>' + r.year + '</td><td>' + Site.fmt(r.interest, 'money') +
        '</td><td>' + Site.fmt(r.principal, 'money') + '</td><td>' +
        Site.fmt(r.balance, 'money') + '</td></tr>';
    }).join('');
    schedBox.innerHTML = '<table><caption>' + cfg.schedule.caption +
      '</caption><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
  }

  function render(res) {
    var rows = cfg.outputs.map(function (o) {
      var v = res[o.key];
      var text = (o.fmt === 'text') ? (v === null || v === undefined ? 'not available' : String(v))
        : Site.fmt(v, o.fmt);
      return '<div' + (o.primary ? ' class="primary"' : '') + '><dt>' + o.label +
        '</dt><dd>' + text + '</dd></div>';
    }).join('');
    var note = res.note ? '<p class="outnote">' + res.note + '</p>' : '';
    out.innerHTML = '<dl>' + rows + '</dl>' + note +
      '<p class="outnote">These figures come from the values you entered and the ' +
      'formula shown below. Fees, taxes and rate changes are not included.</p>';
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
