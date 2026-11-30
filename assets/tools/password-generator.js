/* Password generator. Uses crypto.getRandomValues with rejection sampling so
   every character in the chosen set is equally likely. Nothing is stored or sent. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'password-generator') return;
  if (!(window.crypto && crypto.getRandomValues)) {
    Site.showError('This browser has no secure random source, so a password cannot be generated safely here.');
    return;
  }

  var SETS = {
    lower: 'abcdefghijklmnopqrstuvwxyz',
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    digits: '0123456789',
    symbols: '!#$%&()*+-:;<=>?@[]^_{|}~'
  };

  root.innerHTML =
    '<div class="fields">' +
    '<div class="field"><label for="len">Length: <output id="lv">20</output></label>' +
    '<input type="range" id="len" min="6" max="128" value="20"></div>' +
    '<div class="field"><label>Character sets</label>' +
    '<label for="lower"><input type="checkbox" id="lower" checked> lower case</label>' +
    '<label for="upper"><input type="checkbox" id="upper" checked> UPPER CASE</label>' +
    '<label for="digits"><input type="checkbox" id="digits" checked> digits</label>' +
    '<label for="symbols"><input type="checkbox" id="symbols" checked> symbols</label></div>' +
    '<div class="field"><label for="exclude">Characters to exclude</label>' +
    '<input type="text" id="exclude" value="">' +
    '<span class="help">Useful for removing look-alikes such as l, 1, I, O and 0.</span></div>' +
    '<div class="field"><label for="count">How many to generate</label>' +
    '<select id="count"><option value="1" selected>1</option><option value="5">5</option>' +
    '<option value="10">10</option></select></div></div>' +
    '<div class="actions"><button type="button" id="go">Generate</button>' +
    '<button type="button" id="copy" class="ghost" disabled>Copy first</button></div>';

  var len = document.getElementById('len'), lv = document.getElementById('lv');
  var out = document.getElementById('tool-out');
  var copyBtn = document.getElementById('copy');
  var first = '';

  len.addEventListener('input', function () { lv.textContent = len.value; });

  /* Rejection sampling: bytes above the largest whole multiple of the alphabet
     size are discarded, so there is no modulo bias toward early characters. */
  function pick(alphabet, n) {
    var max = Math.floor(256 / alphabet.length) * alphabet.length;
    var outStr = '', buf = new Uint8Array(n * 2);
    while (outStr.length < n) {
      crypto.getRandomValues(buf);
      for (var i = 0; i < buf.length && outStr.length < n; i++) {
        if (buf[i] < max) outStr += alphabet[buf[i] % alphabet.length];
      }
    }
    return outStr;
  }

  function strength(bits) {
    if (bits < 40) return 'weak';
    if (bits < 60) return 'fair';
    if (bits < 80) return 'strong';
    return 'very strong';
  }

  document.getElementById('go').addEventListener('click', function () {
    Site.showError('');
    var alphabet = '';
    ['lower', 'upper', 'digits', 'symbols'].forEach(function (k) {
      if (document.getElementById(k).checked) alphabet += SETS[k];
    });
    var exclude = document.getElementById('exclude').value;
    if (exclude) {
      alphabet = alphabet.split('').filter(function (c) {
        return exclude.indexOf(c) === -1;
      }).join('');
    }
    if (alphabet.length < 2) {
      Site.showError('Fewer than two characters are available. Enable a set or remove some exclusions.');
      out.innerHTML = '';
      copyBtn.disabled = true;
      return;
    }
    var n = parseInt(len.value, 10);
    var howMany = parseInt(document.getElementById('count').value, 10);
    var bits = n * Math.log2(alphabet.length);
    var list = [];
    for (var i = 0; i < howMany; i++) list.push(pick(alphabet, n));
    first = list[0];
    copyBtn.disabled = false;
    out.innerHTML = '<dl>' + list.map(function (p, i) {
      return '<div' + (i === 0 ? ' class="primary"' : '') + '><dt>Password ' + (i + 1) +
        '</dt><dd><code>' + p.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</code></dd></div>';
    }).join('') + '</dl><dl><div><dt>Alphabet size</dt><dd>' + alphabet.length +
      ' characters</dd></div><div><dt>Entropy</dt><dd>' + bits.toFixed(1) + ' bits (' +
      strength(bits) + ')</dd></div></dl>' +
      '<p class="outnote">Generated with your browser\'s cryptographic random source. ' +
      'Nothing here is saved, logged or transmitted, so copy what you need before leaving the page.</p>';
  });

  copyBtn.addEventListener('click', function () {
    if (first) Site.copy(first, copyBtn);
  });
})();
