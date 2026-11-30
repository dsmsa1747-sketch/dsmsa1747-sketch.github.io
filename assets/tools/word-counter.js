/* Word and character counter with reading time and keyword density.
   Counts as you type; nothing leaves the page. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'word-counter') return;

  var STOP = ('the a an and or but if of to in on at for with by from as is are was were be been '
    + 'it its this that these those i you he she they we not no so than then too very can will just '
    + 'do does did have has had about into over under more most some such only own same s t').split(' ');

  root.innerHTML =
    '<div class="field"><label for="text">Your text</label>' +
    '<textarea id="text" rows="10" placeholder="Paste or type here..."></textarea></div>' +
    '<div class="fields">' +
    '<div class="field"><label for="wpm">Reading speed</label>' +
    '<select id="wpm"><option value="200">200 words per minute (average)</option>' +
    '<option value="238" selected>238 words per minute (silent reading)</option>' +
    '<option value="150">150 words per minute (read aloud)</option></select></div>' +
    '<div class="field"><label for="stop"><input type="checkbox" id="stop" checked> ' +
    'Ignore common words in the density table</label></div></div>';

  var text = document.getElementById('text');
  var out = document.getElementById('tool-out');

  function count() {
    var v = text.value;
    var words = v.trim() ? v.trim().split(/\s+/) : [];
    var chars = v.length;
    var noSpace = v.replace(/\s/g, '').length;
    var sentences = (v.match(/[^\s.!?]+(?:[.!?]+|$)/g) || []).filter(function (s) {
      return s.trim().length > 0;
    }).length;
    var paragraphs = v.trim() ? v.trim().split(/\n\s*\n/).length : 0;
    var wpm = parseInt(document.getElementById('wpm').value, 10);
    var minutes = words.length / wpm;
    var useStop = document.getElementById('stop').checked;

    var freq = {};
    words.forEach(function (w) {
      var k = w.toLowerCase().replace(/[^a-z0-9'-]/g, '');
      if (!k || k.length < 2) return;
      if (useStop && STOP.indexOf(k) !== -1) return;
      freq[k] = (freq[k] || 0) + 1;
    });
    var top = Object.keys(freq).sort(function (a, b) {
      return freq[b] - freq[a] || a.localeCompare(b);
    }).slice(0, 10);

    var readTime = minutes < 1
      ? Math.max(1, Math.round(minutes * 60)) + ' sec'
      : Math.floor(minutes) + ' min ' + Math.round((minutes % 1) * 60) + ' sec';

    var density = top.length
      ? '<div class="tablewrap"><table><caption>Most frequent words and their share of the total</caption>' +
        '<thead><tr><th scope="col">Word</th><th scope="col">Count</th>' +
        '<th scope="col">Density</th></tr></thead><tbody>' +
        top.map(function (k) {
          return '<tr><td>' + k.replace(/</g, '&lt;') + '</td><td>' + freq[k] + '</td><td>' +
            (freq[k] / words.length * 100).toFixed(2) + '%</td></tr>';
        }).join('') + '</tbody></table></div>'
      : '';

    out.innerHTML = '<dl>' +
      '<div class="primary"><dt>Words</dt><dd>' + words.length.toLocaleString() + '</dd></div>' +
      '<div><dt>Characters with spaces</dt><dd>' + chars.toLocaleString() + '</dd></div>' +
      '<div><dt>Characters without spaces</dt><dd>' + noSpace.toLocaleString() + '</dd></div>' +
      '<div><dt>Sentences</dt><dd>' + sentences.toLocaleString() + '</dd></div>' +
      '<div><dt>Paragraphs</dt><dd>' + paragraphs.toLocaleString() + '</dd></div>' +
      '<div><dt>Average words per sentence</dt><dd>' +
      (sentences ? (words.length / sentences).toFixed(1) : '0') + '</dd></div>' +
      '<div><dt>Reading time</dt><dd>' + readTime + '</dd></div></dl>' + density;
  }

  text.addEventListener('input', count);
  document.getElementById('wpm').addEventListener('change', count);
  document.getElementById('stop').addEventListener('change', count);
  count();
})();
