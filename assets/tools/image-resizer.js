/* Resize an image on a canvas, optionally keeping the aspect ratio. Local only. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'image-resizer') return;
  var LIMIT = 10000;

  root.innerHTML =
    '<div class="field"><label for="file">Image</label>' +
    '<input type="file" id="file" accept="image/*"></div>' +
    '<div class="fields">' +
    '<div class="field"><label for="w">Width in pixels</label>' +
    '<input type="text" id="w" inputmode="numeric"></div>' +
    '<div class="field"><label for="h">Height in pixels</label>' +
    '<input type="text" id="h" inputmode="numeric"></div>' +
    '<div class="field"><label for="lock"><input type="checkbox" id="lock" checked> ' +
    'Keep the aspect ratio</label>' +
    '<span class="help">With this on, editing one side adjusts the other.</span></div>' +
    '<div class="field"><label for="format">Output format</label>' +
    '<select id="format"><option value="image/png" selected>PNG</option>' +
    '<option value="image/jpeg">JPEG</option>' +
    '<option value="image/webp">WebP</option></select></div></div>' +
    '<div class="actions"><button type="button" id="go" disabled>Resize</button></div>';

  var file = document.getElementById('file');
  var W = document.getElementById('w'), H = document.getElementById('h');
  var lock = document.getElementById('lock');
  var go = document.getElementById('go');
  var out = document.getElementById('tool-out');
  var img = null, ratio = 1;

  file.addEventListener('change', function () {
    Site.showError('');
    out.innerHTML = '';
    go.disabled = true;
    if (!file.files[0]) return;
    var url = URL.createObjectURL(file.files[0]);
    var probe = new Image();
    probe.onload = function () {
      URL.revokeObjectURL(url);
      img = probe;
      ratio = probe.naturalWidth / probe.naturalHeight;
      W.value = probe.naturalWidth;
      H.value = probe.naturalHeight;
      out.innerHTML = '<dl><div><dt>Original size</dt><dd>' + probe.naturalWidth +
        ' x ' + probe.naturalHeight + '</dd></div></dl>';
      go.disabled = false;
    };
    probe.onerror = function () {
      URL.revokeObjectURL(url);
      Site.showError('That image could not be decoded.');
    };
    probe.src = url;
  });

  W.addEventListener('input', function () {
    if (!lock.checked || !img) return;
    var v = parseInt(W.value, 10);
    if (isFinite(v) && v > 0) H.value = Math.max(1, Math.round(v / ratio));
  });
  H.addEventListener('input', function () {
    if (!lock.checked || !img) return;
    var v = parseInt(H.value, 10);
    if (isFinite(v) && v > 0) W.value = Math.max(1, Math.round(v * ratio));
  });

  function side(el, name) {
    var v = parseInt(el.value, 10);
    if (!isFinite(v) || v < 1) throw new Error(name + ' must be 1 pixel or more.');
    if (v > LIMIT) throw new Error(name + ' cannot be above ' + LIMIT + ' pixels.');
    return v;
  }

  go.addEventListener('click', function () {
    if (!img) return;
    var w, h;
    try { w = side(W, 'Width'); h = side(H, 'Height'); } catch (e) { Site.showError(e.message); return; }
    Site.showError('');
    var format = document.getElementById('format').value;
    var canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    canvas.toBlob(function (blob) {
      if (!blob) { Site.showError('This browser could not produce that format.'); return; }
      var ext = format === 'image/png' ? 'png' : (format === 'image/webp' ? 'webp' : 'jpg');
      Site.download(blob, 'resized-' + w + 'x' + h + '.' + ext);
      out.innerHTML = '<dl>' +
        '<div class="primary"><dt>New size</dt><dd>' + w + ' x ' + h + '</dd></div>' +
        '<div><dt>Original size</dt><dd>' + img.naturalWidth + ' x ' + img.naturalHeight + '</dd></div>' +
        '<div><dt>File size</dt><dd>' + Site.bytes(blob.size) + '</dd></div></dl>' +
        '<p class="outnote">Enlarging past the original dimensions cannot add detail that ' +
        'was never captured.' + (format === 'image/jpeg'
          ? ' JPEG has no transparency, so any transparent area was filled with white.' : '') + '</p>';
    }, format, 0.92);
  });
})();
