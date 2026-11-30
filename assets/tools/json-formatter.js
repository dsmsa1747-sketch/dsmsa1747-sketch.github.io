/* JSON formatter and validator. Reports the line and column of a parse error
   by converting the position the engine gives back into a line number. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'json-formatter') return;
  var MAX = 5 * 1024 * 1024;

  root.innerHTML =
    '<div class="field"><label for="text">JSON</label>' +
    '<textarea id="text" rows="10">{"name":"ToolMint","tools":24,"free":true,' +
    '"tags":["pdf","image","text"]}</textarea>' +
    '<span class="help">Up to 5 MB. Nothing is sent anywhere.</span></div>' +
    '<div class="fields">' +
    '<div class="field"><label for="indent">Indent</label>' +
    '<select id="indent"><option value="2" selected>2 spaces</option>' +
    '<option value="4">4 spaces</option><option value="tab">Tab</option></select></div>' +
    '<div class="field"><label for="sort"><input type="checkbox" id="sort"> ' +
    'Sort object keys alphabetically</label></div></div>' +
    '<div class="actions"><button type="button" id="pretty">Format</button>' +
    '<button type="button" id="min" class="ghost">Minify</button>' +
    '<button type="button" id="copy" class="ghost" disabled>Copy result</button></div>' +
    '<div class="field"><label for="result">Result</label>' +
    '<textarea id="result" rows="12" readonly></textarea></div>';

  var text = document.getElementById('text');
  var result = document.getElementById('result');
  var copyBtn = document.getElementById('copy');
  var out = document.getElementById('tool-out');

  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') {
      return Object.keys(v).sort().reduce(function (acc, k) {
        acc[k] = sortKeys(v[k]);
        return acc;
      }, {});
    }
    return v;
  }

  /* V8 and SpiderMonkey both include a character offset in the message; turn
     that into a line and column so the user can actually find the problem. */
  function locate(src, message) {
    var m = /position (\d+)/.exec(message);
    if (!m) return '';
    var pos = parseInt(m[1], 10);
    var before = src.slice(0, pos);
    var line = before.split('\n').length;
    var col = pos - before.lastIndexOf('\n');
    return ' Line ' + line + ', column ' + col + '.';
  }

  function stats(value) {
    var keys = 0, arrays = 0, depth = 0;
    (function walk(v, d) {
      depth = Math.max(depth, d);
      if (Array.isArray(v)) { arrays++; v.forEach(function (x) { walk(x, d + 1); }); }
      else if (v && typeof v === 'object') {
        Object.keys(v).forEach(function (k) { keys++; walk(v[k], d + 1); });
      }
    })(value, 1);
    return { keys: keys, arrays: arrays, depth: depth };
  }

  function parse() {
    var src = text.value;
    if (src.length > MAX) {
      Site.showError('That input is ' + Site.bytes(src.length) + '. The limit is 5 MB.');
      return null;
    }
    if (!src.trim()) { Site.showError('Paste some JSON first.'); return null; }
    try {
      return { value: JSON.parse(src), src: src };
    } catch (e) {
      Site.showError('Not valid JSON: ' + e.message + locate(src, e.message));
      result.value = '';
      copyBtn.disabled = true;
      out.innerHTML = '';
      return null;
    }
  }

  function emit(value, src, indent) {
    if (document.getElementById('sort').checked) value = sortKeys(value);
    result.value = JSON.stringify(value, null, indent);
    copyBtn.disabled = false;
    Site.showError('');
    var s = stats(value);
    out.innerHTML = '<dl>' +
      '<div class="primary"><dt>Valid JSON</dt><dd>yes</dd></div>' +
      '<div><dt>Top level type</dt><dd>' +
      (Array.isArray(value) ? 'array' : typeof value) + '</dd></div>' +
      '<div><dt>Object keys</dt><dd>' + s.keys + '</dd></div>' +
      '<div><dt>Arrays</dt><dd>' + s.arrays + '</dd></div>' +
      '<div><dt>Maximum depth</dt><dd>' + s.depth + '</dd></div>' +
      '<div><dt>Input size</dt><dd>' + Site.bytes(src.length) + '</dd></div>' +
      '<div><dt>Output size</dt><dd>' + Site.bytes(result.value.length) + '</dd></div></dl>';
  }

  document.getElementById('pretty').addEventListener('click', function () {
    var p = parse();
    if (!p) return;
    var sel = document.getElementById('indent').value;
    emit(p.value, p.src, sel === 'tab' ? '\t' : parseInt(sel, 10));
  });

  document.getElementById('min').addEventListener('click', function () {
    var p = parse();
    if (p) emit(p.value, p.src, 0);
  });

  copyBtn.addEventListener('click', function () {
    if (result.value) Site.copy(result.value, copyBtn);
  });
})();
