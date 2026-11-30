/* QR code generator using the vendored qrcode-generator library.
   Draws to a canvas for PNG and builds an SVG path for vector output. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'qr-code-generator') return;
  if (typeof qrcode !== 'function') {
    Site.showError('The QR library did not load. Reload the page and try again.');
    return;
  }

  root.innerHTML =
    '<div class="field"><label for="text">Text or URL</label>' +
    '<textarea id="text" rows="3">https://dsmsa1747-sketch.github.io/</textarea>' +
    '<span class="help">Up to about 1,200 characters at the highest error correction.</span></div>' +
    '<div class="fields">' +
    '<div class="field"><label for="ec">Error correction</label>' +
    '<select id="ec"><option value="L">L - 7% recoverable, smallest code</option>' +
    '<option value="M" selected>M - 15% recoverable</option>' +
    '<option value="Q">Q - 25% recoverable</option>' +
    '<option value="H">H - 30% recoverable, densest code</option></select></div>' +
    '<div class="field"><label for="size">Module size</label>' +
    '<select id="size"><option value="4">Small</option><option value="8" selected>Medium</option>' +
    '<option value="14">Large</option></select></div>' +
    '<div class="field"><label for="margin">Quiet zone modules</label>' +
    '<input type="text" id="margin" value="4" inputmode="numeric">' +
    '<span class="help">4 is the standard minimum. Less can stop scanners reading it.</span></div></div>' +
    '<div class="actions"><button type="button" id="go">Generate</button>' +
    '<button type="button" id="png" class="ghost" disabled>Download PNG</button>' +
    '<button type="button" id="svg" class="ghost" disabled>Download SVG</button></div>' +
    '<div id="preview"></div>';

  var text = document.getElementById('text');
  var out = document.getElementById('tool-out');
  var preview = document.getElementById('preview');
  var pngBtn = document.getElementById('png'), svgBtn = document.getElementById('svg');
  var current = null;

  function build() {
    Site.showError('');
    var value = text.value;
    if (!value.trim()) { Site.showError('Enter some text or a URL first.'); return; }
    var ec = document.getElementById('ec').value;
    var cell = parseInt(document.getElementById('size').value, 10);
    var margin = parseInt(document.getElementById('margin').value, 10);
    if (!isFinite(margin) || margin < 0 || margin > 20) {
      Site.showError('The quiet zone must be between 0 and 20 modules.');
      return;
    }
    var qr;
    try {
      qr = qrcode(0, ec);
      qr.addData(value);
      qr.make();
    } catch (e) {
      Site.showError('That text is too long for a QR code at this error correction level. ' +
        'Shorten it or choose level L.');
      return;
    }
    var n = qr.getModuleCount();
    var px = (n + margin * 2) * cell;
    var canvas = document.createElement('canvas');
    canvas.width = px; canvas.height = px;
    canvas.setAttribute('aria-label', 'QR code preview');
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = '#000000';
    var rects = [];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue;
        ctx.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
        rects.push('M' + (c + margin) + ' ' + (r + margin) + 'h1v1h-1z');
      }
    }
    preview.innerHTML = '';
    preview.appendChild(canvas);
    current = {
      canvas: canvas, modules: n, px: px,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (n + margin * 2) +
        ' ' + (n + margin * 2) + '" shape-rendering="crispEdges">' +
        '<rect width="100%" height="100%" fill="#fff"/>' +
        '<path d="' + rects.join('') + '" fill="#000"/></svg>'
    };
    pngBtn.disabled = false;
    svgBtn.disabled = false;
    out.innerHTML = '<dl>' +
      '<div class="primary"><dt>Modules</dt><dd>' + n + ' x ' + n + '</dd></div>' +
      '<div><dt>Image size</dt><dd>' + px + ' x ' + px + ' px</dd></div>' +
      '<div><dt>Error correction</dt><dd>' + ec + '</dd></div>' +
      '<div><dt>Characters encoded</dt><dd>' + value.length + '</dd></div></dl>' +
      '<p class="outnote">Print or display it large enough that each module is clearly ' +
      'distinct, and keep the white quiet zone around the edge.</p>';
  }

  document.getElementById('go').addEventListener('click', build);
  pngBtn.addEventListener('click', function () {
    if (!current) return;
    current.canvas.toBlob(function (b) { Site.download(b, 'qr-code.png'); }, 'image/png');
  });
  svgBtn.addEventListener('click', function () {
    if (!current) return;
    Site.download(new Blob([current.svg], { type: 'image/svg+xml' }), 'qr-code.svg');
  });
  build();
})();
