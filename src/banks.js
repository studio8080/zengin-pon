/* banks.js — 銀行コード検索ページの絞り込み（一覧ページと各銀行ページの両方で使う） */
(function () {
  var q = document.getElementById('q');
  if (!q) return;
  function norm(s) {
    return String(s).normalize('NFKC').toLowerCase().replace(/[\s　]/g, '')
      .replace(/[ぁ-ゖ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 96); })
      .replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); });
  }
  var directory = !!document.querySelector('.banklist');
  var rows = Array.from(document.querySelectorAll(directory ? '.banklist li' : '#t tbody tr'));
  var search = rows.map(function (row) {
    // Prevent a search matching the boundary between the code and the name.
    return directory ? row.getAttribute('data-s').split(' ').map(norm)
      : Array.from(row.cells, function (cell) { return norm(cell.textContent); });
  });
  var groups = Array.from(document.querySelectorAll('.banklist'));
  var count = document.getElementById('search-count');
  var empty = document.getElementById('search-empty');
  var reset = document.getElementById('search-reset');
  function filter() {
    var v = norm(q.value);
    var visible = 0;
    rows.forEach(function (row, i) {
      var match = !v || search[i].some(function (value) { return value.includes(v); });
      row.hidden = !match;
      if (match) visible++;
    });
    groups.forEach(function (ul) {
      var hidden = !ul.querySelector('li:not([hidden])');
      ul.hidden = hidden;
      ul.previousElementSibling.hidden = hidden;
    });
    var unit = directory ? '金融機関' : '支店';
    if (count) count.textContent = (v ? rows.length + unit + '中' : '') + visible + unit + 'を表示';
    if (empty) empty.hidden = visible !== 0;
    if (reset) reset.hidden = !v;
  }
  q.addEventListener('input', filter);
  if (reset) reset.addEventListener('click', function () { q.value = ''; filter(); q.focus(); });
  filter();
})();
