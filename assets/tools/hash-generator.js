/* SHA hash generator over text or a file, using SubtleCrypto.
   MD5 is deliberately not offered: it is not a secure hash. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'hash-generator') return;
  if (!(window.crypto && crypto.subtle)) {
    Site.showError('This browser does not expose the Web Crypto digest API, so hashes cannot be computed here. ' +
      'Note that it is only available on secure (https) pages.');
    return;
  }

  root.innerHTML =
    '<div class="field"><label for="text">Text to hash</label>' +
    '<textarea id="text" rows="4">The quick brown fox jumps over the lazy dog</textarea>' +
    '<span class="help">Encoded as UTF-8 before hashing.</span></div>' +
    '<div class="field"><label for="file">Or hash a file instead</label>' +
    '<input type="file" id="file">' +
    '<span class="help">Pick a file to hash its exact bytes. Clear it to go back to the text box.</span></div>' +
    '<div class="field"><label for="algo">Algorithm</label>' +
    '<select id="algo"><option value="SHA-256" selected>SHA-256</option>' +
    '<option value="SHA-1">SHA-1 (legacy, not collision resistant)</option>' +
    '<option value="SHA-384">SHA-384</option>' +
    '<option value="SHA-512">SHA-512</option></select></div>' +
    '<div class="actions"><button type="button" id="go">Compute hash</button>' +
    '<button type="button" id="copy" class="ghost" disabled>Copy</button></div>';

  var out = document.getElementById('tool-out');
  var copyBtn = document.getElementById('copy');
  var last = '';

  function hex(buf) {
    var v = new Uint8Array(buf), s = '';
    for (var i = 0; i < v.length; i++) s += ('0' + v[i].toString(16)).slice(-2);
    return s;
  }

  document.getElementById('go').addEventListener('click', function () {
    Site.showError('');
    var algo = document.getElementById('algo').value;
    var file = document.getElementById('file').files[0];
    var source, label;
    if (file) {
      source = file.arrayBuffer();
      label = file.name + ' (' + Site.bytes(file.size) + ')';
    } else {
      var text = document.getElementById('text').value;
      source = Promise.resolve(new TextEncoder().encode(text));
      label = text.length + ' characters of text';
    }
    source.then(function (data) {
      return crypto.subtle.digest(algo, data);
    }).then(function (digest) {
      last = hex(digest);
      copyBtn.disabled = false;
      out.innerHTML = '<dl>' +
        '<div class="primary"><dt>' + algo + '</dt><dd><code>' + last + '</code></dd></div>' +
        '<div><dt>Input</dt><dd>' + label.replace(/</g, '&lt;') + '</dd></div>' +
        '<div><dt>Digest length</dt><dd>' + (last.length * 4) + ' bits</dd></div></dl>' +
        '<p class="outnote">Computed in your browser. A hash is one way: it cannot be ' +
        'reversed to recover the input, and an identical input always produces this same value.' +
        (algo === 'SHA-1' ? ' SHA-1 is kept for checking old checksums only. Practical collisions exist, so do not use it for anything security related.' : '') +
        '</p>';
    }).catch(function (e) {
      Site.showError('Could not compute that hash: ' + e.message);
    });
  });

  copyBtn.addEventListener('click', function () { if (last) Site.copy(last, copyBtn); });
})();
