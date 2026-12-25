/* Split PDF by page range. Vendored pdf-lib; nothing is uploaded. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'pdf-split') return;

  root.innerHTML =
    '<div class="field"><label for="file">PDF file</label>' +
    '<input type="file" id="file" accept="application/pdf"></div>' +
    '<div class="field"><label for="ranges">Pages to keep</label>' +
    '<input type="text" id="ranges" value="1-3" placeholder="1-3, 7, 10-12">' +
    '<span class="help">Use commas for separate pieces and hyphens for ranges. ' +
    'Each piece downloads as its own file.</span></div>' +
    '<div class="actions"><button type="button" id="go" disabled>Split PDF</button></div>';

  var file = document.getElementById('file');
  var ranges = document.getElementById('ranges');
  var go = document.getElementById('go');
  var out = document.getElementById('tool-out');
  var pageCount = 0, buf = null;

  file.addEventListener('change', function () {
    Site.showError('');
    out.innerHTML = '';
    go.disabled = true;
    if (!file.files[0]) return;
    file.files[0].arrayBuffer().then(function (b) {
      buf = b;
      return Site.lib('PDFLib');
    }).then(function (lib) {
      return lib.PDFDocument.load(buf);
    }).then(function (doc) {
      pageCount = doc.getPageCount();
      out.innerHTML = '<dl><div><dt>Pages in this file</dt><dd>' + pageCount + '</dd></div></dl>';
      go.disabled = false;
    }).catch(function (e) {
      buf = null;
      Site.showError(/encrypt|password/i.test(String(e.message))
        ? 'That PDF is password protected. Encrypted files are not supported here.'
        : 'Could not read that PDF: ' + e.message);
    });
  });

  /* "1-3, 7" -> [[1,3],[7,7]], validated against the page count. */
  function parse(text) {
    var pieces = text.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!pieces.length) throw new Error('Enter at least one page or range.');
    return pieces.map(function (p) {
      var m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(p);
      if (!m) throw new Error('"' + p + '" is not a page or a range like 2-5.');
      var a = parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : a;
      if (a < 1 || b < a) throw new Error('"' + p + '" is not a valid range.');
      if (b > pageCount) throw new Error('"' + p + '" goes past the last page (' + pageCount + ').');
      return [a, b];
    });
  }

  go.addEventListener('click', function () {
    if (!buf) { Site.showError('Pick a PDF first.'); return; }
    var parsed;
    try { parsed = parse(ranges.value); } catch (e) { Site.showError(e.message); return; }
    Site.showError('');
    go.disabled = true;
    go.textContent = 'Splitting...';

    PDFLib.PDFDocument.load(buf).then(function (src) {
      var chain = Promise.resolve(), made = [];
      parsed.forEach(function (r) {
        chain = chain.then(function () {
          return PDFLib.PDFDocument.create();
        }).then(function (target) {
          var idx = [];
          for (var p = r[0]; p <= r[1]; p++) idx.push(p - 1);
          return target.copyPages(src, idx).then(function (pages) {
            pages.forEach(function (p) { target.addPage(p); });
            return target.save();
          });
        }).then(function (bytes) {
          var name = 'pages-' + r[0] + (r[1] > r[0] ? '-to-' + r[1] : '') + '.pdf';
          var blob = new Blob([bytes], { type: 'application/pdf' });
          Site.download(blob, name);
          made.push({ name: name, size: blob.size, pages: r[1] - r[0] + 1 });
        });
      });
      return chain.then(function () {
        out.innerHTML = '<dl>' + made.map(function (m) {
          return '<div><dt>' + m.name + '</dt><dd>' + m.pages + ' pages, ' +
            Site.bytes(m.size) + '</dd></div>';
        }).join('') + '</dl><p class="outnote">' + made.length +
          ' file(s) downloaded. Your browser may ask to allow multiple downloads.</p>';
      });
    }).catch(function (e) {
      Site.showError('Could not split that file: ' + e.message);
    }).then(function () {
      go.disabled = false;
      go.textContent = 'Split PDF';
    });
  });
})();
