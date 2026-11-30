/* Compress an image with a canvas re-encode. Local only; EXIF is dropped
   because the canvas keeps pixels and nothing else. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'image-compressor') return;

  root.innerHTML =
    '<div class="field"><label for="file">Image</label>' +
    '<input type="file" id="file" accept="image/*"></div>' +
    '<div class="fields">' +
    '<div class="field"><label for="q">Quality: <output id="qv">0.75</output></label>' +
    '<input type="range" id="q" min="0.1" max="1" step="0.05" value="0.75">' +
    '<span class="help">Lower means a smaller file and more visible artefacts.</span></div>' +
    '<div class="field"><label for="format">Output format</label>' +
    '<select id="format"><option value="image/jpeg" selected>JPEG</option>' +
    '<option value="image/webp">WebP</option></select>' +
    '<span class="help">WebP is usually smaller at the same quality.</span></div></div>' +
    '<div class="actions"><button type="button" id="go" disabled>Compress</button></div>';

  var file = document.getElementById('file');
  var q = document.getElementById('q');
  var qv = document.getElementById('qv');
  var go = document.getElementById('go');
  var out = document.getElementById('tool-out');
  var original = null;

  q.addEventListener('input', function () { qv.textContent = q.value; });

  file.addEventListener('change', function () {
    Site.showError('');
    out.innerHTML = '';
    original = file.files[0] || null;
    go.disabled = !original;
    if (original && !/^image\//.test(original.type)) {
      Site.showError('That does not look like an image file.');
      go.disabled = true;
    }
  });

  go.addEventListener('click', function () {
    if (!original) return;
    Site.showError('');
    go.disabled = true;
    go.textContent = 'Compressing...';

    var format = document.getElementById('format').value;
    var url = URL.createObjectURL(original);
    var img = new Image();
    img.onload = function () {
      var canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob(function (blob) {
        if (!blob) {
          Site.showError('This browser could not produce that format. Try JPEG.');
          go.disabled = false; go.textContent = 'Compress';
          return;
        }
        var ext = format === 'image/webp' ? 'webp' : 'jpg';
        Site.download(blob, 'compressed.' + ext);
        var saved = original.size - blob.size;
        var pct = (saved / original.size) * 100;
        out.innerHTML = '<dl>' +
          '<div class="primary"><dt>New size</dt><dd>' + Site.bytes(blob.size) + '</dd></div>' +
          '<div><dt>Original size</dt><dd>' + Site.bytes(original.size) + '</dd></div>' +
          '<div><dt>' + (saved >= 0 ? 'Saved' : 'Grew by') + '</dt><dd>' +
          Site.bytes(Math.abs(saved)) + ' (' + Math.abs(pct).toFixed(1) + '%)</dd></div>' +
          '<div><dt>Dimensions</dt><dd>' + canvas.width + ' x ' + canvas.height + '</dd></div>' +
          '</dl><p class="outnote">Location and camera metadata are not carried over, ' +
          'because the canvas copies pixels only.' +
          (saved < 0 ? ' This file got larger: the original was already compressed harder than this setting.' : '') +
          '</p>';
        go.disabled = false;
        go.textContent = 'Compress';
      }, format, parseFloat(q.value));
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      Site.showError('That image could not be decoded. It may be damaged or in an unsupported format.');
      go.disabled = false;
      go.textContent = 'Compress';
    };
    img.src = url;
  });
})();
