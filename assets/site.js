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

  /* A page draws its form before the large PDF library has arrived. Resolves with
     the library once its deferred script has run, or rejects if it failed. */
  Site.lib = function (name) {
    var tag = document.querySelector('script[src^="/assets/vendor/"]');
    return new Promise(function (resolve, reject) {
      function settle() {
        if (window[name]) resolve(window[name]);
        else reject(new Error('the PDF library did not load. Reload the page and try again.'));
      }
      if (window[name] || !tag || document.readyState === 'complete') { settle(); return; }
      tag.addEventListener('load', settle);
      tag.addEventListener('error', settle);
      window.addEventListener('load', settle);
    });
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

  /* "Copy results" under the figures of the tools that have no copy button of
     their own. Copies the label/value list and the page address, never the
     text or file the visitor put in. */
  var COPY_TOOLS = ['word-counter', 'image-compressor', 'image-converter', 'image-resizer',
    'pdf-to-images', 'qr-code-generator'];

  function resultText(out) {
    if (out.querySelector('dl > .primary > dd') && out.querySelector('dl > .primary > dd').textContent === '0') return '';
    var rows = Array.prototype.map.call(out.querySelectorAll('dl > div'), function (d) {
      return d.querySelector('dt').textContent + ': ' + d.querySelector('dd').textContent;
    });
    return rows.length ? rows.join('\n') + '\n' + location.origin + location.pathname : '';
  }

  function addResultCopy() {
    var root = document.getElementById('tool-root');
    var out = document.getElementById('tool-out');
    if (!root || !out || COPY_TOOLS.indexOf(root.dataset.tool) === -1) return;
    var box = document.createElement('div');
    box.className = 'share';
    box.innerHTML = '<button type="button" class="ghost" aria-label="Copy results as text">Copy results</button>' +
      '<p class="outnote" role="status"></p>' +
      '<textarea rows="6" readonly hidden aria-label="Results as text"></textarea>';
    out.parentNode.insertBefore(box, out.nextSibling);
    var btn = box.querySelector('button'), msg = box.querySelector('p'), ta = box.querySelector('textarea'), timer;
    function sync() { btn.disabled = !resultText(out); ta.hidden = true; msg.textContent = ''; }
    new MutationObserver(sync).observe(out, { childList: true });
    sync();
    btn.addEventListener('click', function () {
      var text = resultText(out);
      function manual() {
        ta.value = text; ta.hidden = false; ta.focus(); ta.select();
        msg.textContent = 'Copying is blocked here. Select the text below and copy it.';
      }
      if (!navigator.clipboard || !navigator.clipboard.writeText) { manual(); return; }
      navigator.clipboard.writeText(text).then(function () {
        msg.textContent = 'Copied';
        clearTimeout(timer);
        timer = setTimeout(function () { msg.textContent = ''; }, 2000);
      }, manual);
    });
  }
  document.addEventListener('DOMContentLoaded', addResultCopy);

  window.Site = Site;
})();
