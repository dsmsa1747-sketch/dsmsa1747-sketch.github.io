/* Convert between PNG, JPEG and WebP on a canvas. Local only. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'image-converter') return;

  root.innerHTML =
    '<div class="field"><label for="file">Image</label>' +
    '<input type="file" id="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"></div>' +
    '<div class="fields">' +
    '<div class="field"><label for="format">Convert to</label>' +
    '<select id="format"><option value="image/png">PNG (keeps transparency)</option>' +
    '<option value="image/jpeg" selected>JPEG (no transparency)</option>' +
    '<option value="image/webp">WebP (keeps transparency)</option></select></div>' +
    '<div class="field"><label for="q">Quality for JPEG and WebP: <output id="qv">0.9</output></label>' +
    '<input type="range" id="q" min="0.3" max="1" step="0.05" value="0.9">' +
    '<span class="help">Ignored for PNG, which is always lossless.</span></div>' +
    '<div class="field"><label for="bg">Background behind transparency</label>' +
    '<select id="bg"><option value="#ffffff" selected>White</option>' +
    '<option value="#000000">Black</option></select>' +
    '<span class="help">Used only when converting to JPEG.</span></div></div>' +
    '<div class="actions"><button type="button" id="go" disabled>Convert</button></div>';

  var file = document.getElementById('file');
  var q = document.getElementById('q'), qv = document.getElementById('qv');
  var go = document.getElementById('go');
  var out = document.getElementById('tool-out');

  q.addEventListener('input', function () { qv.textContent = q.value; });
  file.addEventListener('change', function () {
    Site.showError('');
    out.innerHTML = '';
    go.disabled = !file.files[0];
  });

  go.addEventListener('click', function () {
    var f = file.files[0];
    if (!f) return;
    Site.showError('');
    var format = document.getElementById('format').value;
    var url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      var canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      var ctx = canvas.getContext('2d');
      if (format === 'image/jpeg') {
        ctx.fillStyle = document.getElementById('bg').value;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(function (blob) {
        if (!blob) {
          Site.showError('This browser cannot write that format. PNG and JPEG are supported everywhere.');
          return;
        }
        var ext = format === 'image/png' ? 'png' : (format === 'image/webp' ? 'webp' : 'jpg');
        Site.download(blob, 'converted.' + ext);
        out.innerHTML = '<dl>' +
          '<div class="primary"><dt>Converted to</dt><dd>' + ext.toUpperCase() + '</dd></div>' +
          '<div><dt>New file size</dt><dd>' + Site.bytes(blob.size) + '</dd></div>' +
          '<div><dt>Original</dt><dd>' + (f.type || 'unknown') + ', ' + Site.bytes(f.size) + '</dd></div>' +
          '<div><dt>Dimensions</dt><dd>' + canvas.width + ' x ' + canvas.height + '</dd></div></dl>' +
          '<p class="outnote">' + (format === 'image/jpeg'
            ? 'JPEG cannot store transparency, so transparent pixels were filled with the colour chosen above.'
            : 'Transparency is preserved in this format.') + '</p>';
      }, format, parseFloat(q.value));
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      Site.showError('That file could not be decoded as an image.');
    };
    img.src = url;
  });
})();
