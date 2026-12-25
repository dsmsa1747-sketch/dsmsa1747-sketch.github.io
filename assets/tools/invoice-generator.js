/* Invoice generator: builds a printable invoice from the fields below.
   Everything stays in the page. Nothing is uploaded, nothing is stored, and
   the PDF comes from the browser's own print dialog. */
(function () {
  'use strict';
  var root = document.getElementById('tool-root');
  if (!root || root.dataset.tool !== 'invoice-generator') return;

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function money(n, cur) {
    return esc(cur) + ' ' + (Math.round(n * 100) / 100)
      .toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function num(v) {
    var n = Number(String(v === undefined ? '' : v).replace(/[\s,]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function today(offsetDays) {
    var d = new Date();
    d.setDate(d.getDate() + (offsetDays || 0));
    return d.toISOString().slice(0, 10);
  }

  function field(id, label, value, opts) {
    opts = opts || {};
    var ctrl = opts.rows
      ? '<textarea id="' + id + '" rows="' + opts.rows + '">' + esc(value) + '</textarea>'
      : '<input id="' + id + '" type="' + (opts.type || 'text') + '" value="' + esc(value) + '">';
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label>' +
      '<div class="inputrow">' + ctrl + '</div></div>';
  }

  root.innerHTML =
    '<form id="invoice-form">' +
    '<div class="fields">' +
    field('inv-no', 'Invoice number', 'INV-0001') +
    field('inv-date', 'Invoice date', today(0), { type: 'date' }) +
    field('inv-due', 'Payment due', today(14), { type: 'date' }) +
    field('inv-cur', 'Currency symbol or code', 'USD') +
    field('inv-from', 'From (your business)', 'Your Business Name\n12 Example Street\nCity, Country\nvat / tax id', { rows: 4 }) +
    field('inv-to', 'Bill to (client)', 'Client Company Ltd\n48 Client Road\nCity, Country', { rows: 4 }) +
    field('inv-tax', 'Tax rate per cent', '10') +
    field('inv-terms', 'Payment terms or notes', 'Payment by bank transfer within 14 days.', { rows: 2 }) +
    '</div>' +
    '<h3>Line items</h3>' +
    '<div class="lineitems" id="inv-items"></div>' +
    '<div class="actions">' +
    '<button type="button" class="ghost" id="inv-add">Add line</button>' +
    '<button type="button" id="inv-print">Print or save as PDF</button>' +
    '</div></form>';

  var itemsBox = document.getElementById('inv-items');
  var seq = 0;

  function addItem(desc, qty, price) {
    seq += 1;
    var i = seq;
    var row = document.createElement('div');
    row.className = 'lineitem';
    row.innerHTML =
      '<div class="field"><label for="d' + i + '">Description</label>' +
      '<div class="inputrow"><input type="text" id="d' + i + '" value="' + esc(desc) + '"></div></div>' +
      '<div class="field"><label for="q' + i + '">Quantity</label>' +
      '<div class="inputrow"><input type="text" id="q' + i + '" inputmode="decimal" value="' + esc(qty) + '"></div></div>' +
      '<div class="field"><label for="p' + i + '">Unit price</label>' +
      '<div class="inputrow"><input type="text" id="p' + i + '" inputmode="decimal" value="' + esc(price) + '"></div></div>' +
      '<div class="field"><button type="button" class="ghost rm">Remove</button></div>';
    row.querySelector('.rm').addEventListener('click', function () {
      if (itemsBox.children.length > 1) { row.remove(); render(); }
    });
    itemsBox.appendChild(row);
  }

  function readItems() {
    return Array.prototype.map.call(itemsBox.children, function (row) {
      var ins = row.querySelectorAll('input');
      var qty = num(ins[1].value);
      var price = num(ins[2].value);
      return { desc: ins[0].value, qty: qty, price: price, amount: qty * price };
    }).filter(function (it) {
      return it.desc.trim() !== '' || it.amount !== 0;
    });
  }

  function val(id) { return document.getElementById(id).value; }

  function render() {
    var items = readItems();
    var cur = val('inv-cur').trim() || 'USD';
    var taxRate = num(val('inv-tax'));
    var subtotal = items.reduce(function (s, it) { return s + it.amount; }, 0);
    var tax = subtotal * taxRate / 100;
    var total = subtotal + tax;

    var rows = items.map(function (it) {
      return '<tr><td>' + esc(it.desc) + '</td><td>' +
        it.qty.toLocaleString() + '</td><td>' + money(it.price, cur) +
        '</td><td>' + money(it.amount, cur) + '</td></tr>';
    }).join('') || '<tr><td colspan="4">Add a line item above.</td></tr>';

    document.getElementById('tool-out').innerHTML =
      '<div class="invoice" id="invoice">' +
      '<div class="invoice-head">' +
      '<div><h3>Invoice ' + esc(val('inv-no')) + '</h3>' +
      '<address>' + esc(val('inv-from')) + '</address></div>' +
      '<div><strong>Bill to</strong><address>' + esc(val('inv-to')) + '</address>' +
      '<p class="small">Issued ' + esc(val('inv-date')) +
      '<br>Due ' + esc(val('inv-due')) + '</p></div></div>' +
      '<div class="tablewrap"><table><thead><tr>' +
      '<th scope="col">Description</th><th scope="col">Qty</th>' +
      '<th scope="col">Unit price</th><th scope="col">Amount</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="tablewrap"><table class="totals"><tbody>' +
      '<tr><td>Subtotal</td><td>' + money(subtotal, cur) + '</td></tr>' +
      '<tr><td>Tax at ' + taxRate.toLocaleString() + ' per cent</td><td>' + money(tax, cur) + '</td></tr>' +
      '<tr class="due"><td>Total due</td><td>' + money(total, cur) + '</td></tr>' +
      '</tbody></table></div>' +
      '<p class="small">' + esc(val('inv-terms')) + '</p>' +
      '</div>';
  }

  addItem('Website redesign, design phase', '1', '2400');
  addItem('Additional page templates', '3', '320');
  render();

  root.addEventListener('input', render);
  document.getElementById('inv-add').addEventListener('click', function () {
    addItem('', '1', '0');
    render();
  });
  document.getElementById('inv-print').addEventListener('click', function () {
    window.print();
  });
})();
