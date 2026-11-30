/* Case converter: seven conventions, applied locally as you type. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'case-converter') return;

  var MINOR = ('a an the and but or nor for so yet at by in of on to up via as is '
    + 'from into over with').split(' ');

  /* Split any convention into plain words: handles camelCase, snake_case,
     kebab-case, spaces and punctuation in one pass. */
  function words(s) {
    return s
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .split(/[^A-Za-z0-9]+/)
      .filter(Boolean);
  }

  var MODES = {
    upper: function (s) { return s.toUpperCase(); },
    lower: function (s) { return s.toLowerCase(); },
    title: function (s) {
      var w = words(s);
      return w.map(function (x, i) {
        var l = x.toLowerCase();
        if (i > 0 && i < w.length - 1 && MINOR.indexOf(l) !== -1) return l;
        return l.charAt(0).toUpperCase() + l.slice(1);
      }).join(' ');
    },
    sentence: function (s) {
      return s.toLowerCase().replace(/(^\s*\w)|([.!?]\s+\w)/g, function (m) {
        return m.toUpperCase();
      });
    },
    camel: function (s) {
      return words(s).map(function (x, i) {
        var l = x.toLowerCase();
        return i === 0 ? l : l.charAt(0).toUpperCase() + l.slice(1);
      }).join('');
    },
    pascal: function (s) {
      return words(s).map(function (x) {
        var l = x.toLowerCase();
        return l.charAt(0).toUpperCase() + l.slice(1);
      }).join('');
    },
    snake: function (s) { return words(s).map(function (x) { return x.toLowerCase(); }).join('_'); },
    kebab: function (s) { return words(s).map(function (x) { return x.toLowerCase(); }).join('-'); }
  };

  var LABELS = [
    ['upper', 'UPPER CASE'], ['lower', 'lower case'], ['title', 'Title Case'],
    ['sentence', 'Sentence case'], ['camel', 'camelCase'], ['pascal', 'PascalCase'],
    ['snake', 'snake_case'], ['kebab', 'kebab-case']
  ];

  root.innerHTML =
    '<div class="field"><label for="text">Your text</label>' +
    '<textarea id="text" rows="4">the quick brown fox jumps over the lazy dog</textarea></div>';

  var text = document.getElementById('text');
  var out = document.getElementById('tool-out');

  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  function run() {
    var v = text.value;
    out.innerHTML = '<dl>' + LABELS.map(function (pair) {
      var result = v ? MODES[pair[0]](v) : '';
      return '<div><dt>' + pair[1] + '</dt><dd><code data-v="' + esc(result) + '">' +
        esc(result) + '</code> <button type="button" class="ghost cp" ' +
        'data-k="' + pair[0] + '">Copy</button></dd></div>';
    }).join('') + '</dl><p class="outnote">Title case leaves short joining words ' +
      'lower case unless they start or end the line. Identifier styles strip punctuation.</p>';

    Array.prototype.forEach.call(out.querySelectorAll('.cp'), function (b) {
      b.addEventListener('click', function () {
        Site.copy(MODES[b.dataset.k](text.value), b);
      });
    });
  }

  text.addEventListener('input', run);
  run();
})();
