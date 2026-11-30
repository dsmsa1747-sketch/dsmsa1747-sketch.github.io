/* PDF to images. Renders pages with the vendored pdf.js build, converts each
   canvas to PNG or JPEG locally. Nothing is uploaded. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'pdf-to-images') return;

  root.innerHTML =
    '<div class="field"><label for="file">PDF file</label>' +
    '<input type="file" id="file" accept="application/pdf"></div>' +
    '<div class="fields">' +
    '<div class="field"><label for="from">First page</label>' +
    '<input type="text" id="from" value="1" inputmode="numeric"></div>' +
    '<div class="field"><label for="to">Last page</label>' +
    '<input type="text" id="to" value="3" inputmode="numeric">' +
    '<span class="help">Up to 10 pages at a time.</span></div>' +
    '<div class="field"><label for="scale">Scale</label>' +
    '<select id="scale"><option value="1">1x (screen)</option>' +
    '<option value="2" selected>2x (sharp)</option>' +
    '<option value="3">3x (print)</option></select></div>' +
    '<div class="field"><label for="format">Format</label>' +
    '<select id="format"><option value="image/png" selected>PNG</option>' +
    '<option value="image/jpeg">JPEG</option></select></div></div>' +
    '<div class="actions"><button type="button" id="go" disabled>Convert pages</button></div>';

  var file = document.getElementById('file');
  var go = document.getElementById('go');
  var out = document.getElementById('tool-out');
  var MAX_PAGES = 10;

  if (!window.pdfjsLib) {
    Site.showError('The PDF renderer did not load. Reload the page and try again.');
    return;
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdf.worker.min.js';

  file.addEventListener('change', function () {
    Site.showError('');
    out.innerHTML = '';
    go.disabled = !file.files[0];
  });

  function num(el, name) {
    var v = parseInt(el.value, 10);
    if (!isFinite(v) || v < 1) throw new Error(name + ' must be a page number of 1 or more.');
    return v;
  }

  go.addEventListener('click', function () {
    var from, to;
    try {
      from = num(document.getElementById('from'), 'First page');
      to = num(document.getElementById('to'), 'Last page');
      if (to < from) throw new Error('The last page cannot come before the first.');
      if (to - from + 1 > MAX_PAGES) {
        throw new Error('That is ' + (to - from + 1) + ' pages. Convert at most ' + MAX_PAGES + ' at a time.');
      }
    } catch (e) { Site.showError(e.message); return; }

    var scale = parseFloat(document.getElementById('scale').value);
    var format = document.getElementById('format').value;
    var ext = format === 'image/png' ? 'png' : 'jpg';

    Site.showError('');
    go.disabled = true;
    go.textContent = 'Rendering...';
    out.innerHTML = '<p class="outnote">Rendering pages in your browser...</p>';

    file.files[0].arrayBuffer().then(function (buf) {
      return pdfjsLib.getDocument({ data: buf }).promise;
    }).then(function (pdf) {
      if (from > pdf.numPages) {
        throw new Error('This PDF has ' + pdf.numPages + ' pages, so page ' + from + ' does not exist.');
      }
      var last = Math.min(to, pdf.numPages);
      var made = [], chain = Promise.resolve();
      for (var p = from; p <= last; p++) {
        (function (pageNo) {
          chain = chain.then(function () {
            return pdf.getPage(pageNo);
          }).then(function (page) {
            var vp = page.getViewport({ scale: scale });
            var canvas = document.createElement('canvas');
            canvas.width = Math.floor(vp.width);
            canvas.height = Math.floor(vp.height);
            return page.render({ canvasContext: canvas.getContext('2d'), viewport: vp })
              .promise.then(function () { return canvas; });
          }).then(function (canvas) {
            return new Promise(function (res) {
              canvas.toBlob(function (blob) {
                var name = 'page-' + pageNo + '.' + ext;
                Site.download(blob, name);
                made.push({ name: name, size: blob.size, w: canvas.width, h: canvas.height });
                res();
              }, format, format === 'image/jpeg' ? 0.92 : undefined);
            });
          });
        })(p);
      }
      return chain.then(function () { return made; });
    }).then(function (made) {
      out.innerHTML = '<dl>' + made.map(function (m) {
        return '<div><dt>' + m.name + '</dt><dd>' + m.w + ' x ' + m.h + ', ' +
          Site.bytes(m.size) + '</dd></div>';
      }).join('') + '</dl><p class="outnote">' + made.length +
        ' image(s) downloaded. Your browser may ask to allow multiple downloads.</p>';
    }).catch(function (e) {
      out.innerHTML = '';
      Site.showError(/password/i.test(String(e.message))
        ? 'That PDF is password protected and cannot be rendered here.'
        : 'Could not convert that file: ' + e.message);
    }).then(function () {
      go.disabled = false;
      go.textContent = 'Convert pages';
    });
  });
})();
