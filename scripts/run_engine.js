/* Batch runner for assets/calc/core.js.
   Reads JSON [{engine, input}, ...] on stdin, prints JSON [result, ...].
   Used by scripts/test_calc.py and scripts/build.py so the numbers shown on
   the pages come from the same engine the browser runs. No npm packages. */
'use strict';
const path = require('path');
const Calc = require(path.join(__dirname, '..', 'assets', 'calc', 'core.js'));

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { buf += d; });
process.stdin.on('end', () => {
  let jobs;
  try { jobs = JSON.parse(buf); } catch (e) {
    process.stdout.write(JSON.stringify({ error: 'bad input json: ' + e.message }));
    process.exit(2);
  }
  const out = jobs.map(j => {
    const fn = Calc[j.engine];
    if (typeof fn !== 'function') return { ok: false, error: 'unknown engine: ' + j.engine };
    try { return fn(j.input); } catch (e) { return { ok: false, error: 'threw: ' + e.message }; }
  });
  process.stdout.write(JSON.stringify(out));
});
