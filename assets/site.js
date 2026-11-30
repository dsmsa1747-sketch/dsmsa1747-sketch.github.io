/* Small shared helpers: number formatting, copy buttons, download helper.
   Loaded on every page; no dependencies. */
(function () {
  'use strict';

  var Site = {};

  Site.fmt = function (value, kind) {
    if (value === null || value === undefined || value === '') return 'not available';
    if (kind === 'money') {
      return Math.abs(value) < 1e7
        ? value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : Math.round(value).toLocaleString();
    }
    if (kind === 'int') return Math.round(value).toLocaleString();
    if (kind === 'num') return Number(value).toLocaleString();
    if (kind === 'pct') return Number(value).toFixed(2) + '%';
    if (kind === 'months') {
      var m = Math.round(value);
      return m.toLocaleString() + ' months (' + Math.floor(m / 12) + 'y ' + (m % 12) + 'm)';
    }
    if (kind === 'bool') return value ? 'yes' : 'no';
    return String(value);
  };

  Site.bytes = function (n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  };

  /* Trigger a download from a Blob without touching a server. */
  Site.download = function (blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  };

  Site.copy = function (text, button) {
    var done = function () {
      if (!button) return;
      var old = button.textContent;
      button.textContent = 'Copied';
      setTimeout(function () { button.textContent = old; }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { Site.copyFallback(text, done); });
    } else {
      Site.copyFallback(text, done);
    }
  };

  Site.copyFallback = function (text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
    ta.remove();
  };

  Site.showError = function (msg, id) {
    var box = document.getElementById(id || 'tool-error');
    if (!box) return;
    box.textContent = msg;
    box.hidden = !msg;
  };

  window.Site = Site;
})();
