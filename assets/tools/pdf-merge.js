/* Merge PDF. Uses the vendored pdf-lib build; nothing is uploaded. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'pdf-merge') return;
  var MAX_FILES = 20, MAX_BYTES = 50 * 1024 * 1024;

  root.innerHTML =
    '<div class="field"><label for="files">PDF files (up to 20, 50 MB total)</label>' +
    '<input type="file" id="files" accept="application/pdf" multiple></div>' +
    '<div id="list"></div>' +
    '<div class="actions"><button type="button" id="go" disabled>Merge PDFs</button></div>';

  var input = document.getElementById('files');
  var list = document.getElementById('list');
  var go = document.getElementById('go');
  var out = document.getElementById('tool-out');
  var files = [];

  function draw() {
    if (!files.length) { list.innerHTML = ''; go.disabled = true; return; }
    var total = files.reduce(function (s, f) { return s + f.size; }, 0);
    list.innerHTML = '<div class="tablewrap"><table><caption>' + files.length +
      ' files, ' + Site.bytes(total) + ' total. They are merged in this order.</caption>' +
      '<tbody>' + files.map(function (f, i) {
        return '<tr><td>' + (i + 1) + '</td><td>' + f.name + '</td><td>' +
          Site.bytes(f.size) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    go.disabled = false;
  }

  input.addEventListener('change', function () {
    Site.showError('');
    out.innerHTML = '';
    files = Array.prototype.slice.call(input.files);
    if (files.length > MAX_FILES) {
      Site.showError('Pick at most ' + MAX_FILES + ' files.');
      files = [];
    }
    var total = files.reduce(function (s, f) { return s + f.size; }, 0);
    if (total > MAX_BYTES) {
      Site.showError('Those files total ' + Site.bytes(total) + '. The limit is 50 MB.');
      files = [];
    }
    draw();
  });

  go.addEventListener('click', function () {
    if (files.length < 2) { Site.showError('Pick at least two PDFs to merge.'); return; }
    Site.showError('');
    go.disabled = true;
    go.textContent = 'Merging...';
    Site.lib('PDFLib').then(merge).catch(function (e) {
      Site.showError(readable(e));
    }).then(function () {
      go.disabled = false;
      go.textContent = 'Merge PDFs';
    });
  });

  function readable(e) {
    var m = String((e && e.message) || e);
    if (/encrypt|password/i.test(m)) {
      return 'One of those PDFs is password protected. Encrypted files are not supported here; remove the password first.';
    }
    return 'Could not merge those files: ' + m;
  }

  function merge() {
    var PDFDocument = PDFLib.PDFDocument;
    return PDFDocument.create().then(function (target) {
      var chain = Promise.resolve(), pages = 0;
      files.forEach(function (f) {
        chain = chain.then(function () {
          return f.arrayBuffer();
        }).then(function (buf) {
          return PDFDocument.load(buf, { ignoreEncryption: false });
        }).then(function (src) {
          return target.copyPages(src, src.getPageIndices());
        }).then(function (copied) {
          copied.forEach(function (p) { target.addPage(p); pages++; });
        });
      });
      return chain.then(function () {
        return target.save();
      }).then(function (bytes) {
        var blob = new Blob([bytes], { type: 'application/pdf' });
        Site.download(blob, 'merged.pdf');
        out.innerHTML = '<dl><div class="primary"><dt>Merged file</dt><dd>' +
          Site.bytes(blob.size) + '</dd></div><div><dt>Pages</dt><dd>' + pages +
          '</dd></div><div><dt>Source files</dt><dd>' + files.length +
          '</dd></div></dl><p class="outnote">The download has started. ' +
          'Nothing left your device.</p>';
      });
    });
  }
})();
