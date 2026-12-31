/* tool-yucho.js — ゆうちょ銀行の記号・番号 → 店名・店番・預金種目・口座番号（/free-tools/yucho.html）
 * 計算は Zengin.yuchoToZengin（変換ツール本体と同じもの）。入力は保存も送信もしない。 */
(function () {
  'use strict';
  var Z = window.Zengin;
  var kigo = document.getElementById('kigo'), bango = document.getElementById('bango'), out = document.getElementById('yuchoResult');
  if (!Z || !kigo || !bango || !out) return;

  var KANJI = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  var branches = null; // 金融機関辞書にある店名（カナつき）。読めなければ漢数字だけ表示する
  var lookupPending = true;
  fetch('/data/branches/9900.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (j && typeof j === 'object' && !Array.isArray(j) && Object.keys(j).length) branches = j;
  }).catch(function () {}).then(function () { lookupPending = false; render(); });

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function row(label, value, note) {
    return '<div class="result-row"><span class="result-label">' + label + '</span><span class="result-value mono">' + esc(value) + '</span>' + (note ? '<span class="result-note">' + esc(note) + '</span>' : '') + '</div>';
  }

  function render() {
    var k = kigo.value, b = bango.value;
    if (!k.trim() && !b.trim()) { out.innerHTML = '<p class="hint">記号と番号を入れると、ここに結果が出ます。</p>'; return; }
    var r;
    try { r = Z.yuchoToZengin(k, b); } catch (e) { out.innerHTML = '<p class="result-ng">' + esc(e.message) + '</p>'; return; }
    var kanji = r.branchCode.split('').map(function (d) { return KANJI[Number(d)]; }).join('');
    var known = branches && branches[r.branchCode];
    var html = '<div class="result-ok">'
      + row('銀行', 'ゆうちょ銀行', '金融機関コード 9900')
      + row('店名', (known ? known[0] : kanji) + '店', known ? '読み: ' + known[1] : '')
      + row('店番', r.branchCode)
      + row('預金種目', r.depositType === '1' ? '普通' : '当座', r.depositType === '1' ? '総合口座・通常貯金' : '振替口座')
      + row('口座番号', r.accountNo, '7桁')
      + '</div>';
    if (lookupPending) html += '<p class="result-warn">金融機関一覧を読み込み中です。店番の照合はまだ完了していません。</p>';
    else if (!branches) html += '<p class="result-warn">金融機関一覧を読み込めず、店番の照合ができませんでした。表示の店名・店番などは入力からの計算結果です。</p>';
    else if (!known) html += '<p class="result-warn">店番 ' + esc(r.branchCode) + ' は、金融機関一覧に見当たりません。記号の2・3桁目をもう一度確かめてください。</p>';
    out.innerHTML = html;
  }
  kigo.addEventListener('input', render);
  bango.addEventListener('input', render);
})();
