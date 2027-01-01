#!/usr/bin/env node
/*
 * 銀行コード検索ページと sitemap.xml の生成（アクセス対策・SEO用の静的ページ）
 *
 *   node tools/build-bank-pages.js
 *
 * 出力:
 *   banks/index.html        全金融機関の一覧＋ブラウザ内検索
 *   banks/XXXX.html         金融機関ごとのページ（支店一覧つき）。「○○銀行 △△支店 支店コード」検索の受け皿
 *   sitemap.xml
 *
 * data/ は tools/build-dict.js で先に生成しておくこと。
 */
const fs = require('node:fs');
const path = require('node:path');

const T = require('./site-template');

const ROOT = path.resolve(__dirname, '..');
const SITE = T.SITE;
const banksJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'banks.json'), 'utf8'));
const version = banksJson.version;
const banks = banksJson.banks;
const outDir = path.join(ROOT, 'banks');
fs.mkdirSync(outDir, { recursive: true });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function kindOf(code) {
  if (code === '9900') return '銀行';
  if (code < '1000') return '銀行';
  if (code < '2000') return '信用金庫';
  if (code < '2951') return '信用組合';
  if (code < '3000') return '労働金庫';
  return '農協・漁協など';
}
function fullName(code, name) {
  if (code === '1611' && name === '京都中央信金') return '京都中央信用金庫';
  if (code === '1610' && name === '京都信金') return '京都信用金庫';
  if (code === '1242' && name === '結城信金') return '結城信用金庫';
  if (code === '1105' && name === '青い森信金') return '青い森信用金庫';
  const k = kindOf(code);
  if (k === '銀行') return /銀行$/.test(name) ? name : `${name}銀行`;
  if (k === '信用金庫') return /信用金庫$/.test(name) ? name : `${name}信用金庫`;
  if (k === '信用組合') return /信用組合$/.test(name) ? name : `${name}信用組合`;
  if (k === '労働金庫') return /労働金庫$/.test(name) ? name : `${name}労働金庫`;
  return name;
}

// Google にだけ登録を求めないページ。Bing など、ほかの検索エンジンの扱いは変えない（googlebot 宛ての指定なので）。
// 2026-10-05 以降、Google ではサイト全体がほぼ検索に出なくなった。同じ型で作った支店表が約1,100ページあり、大半は一度も読まれていない。
// 表のほかに独自の情報がないページを Google の対象から外し、変換ツール・解説・需要のある銀行のページに絞る。経緯は docs/seo-ai-audit.md。
// 残すもの: 銀行（Google で出ていた表示の大半）と、合併などの公式情報を調べて載せたページ（本文に外部の出典リンクがある）。
function googleSkips(code, body) {
  return kindOf(code) !== '銀行' && !/href="https?:\/\//.test(body);
}

function page({ title, description, body, canonical, jsonld, urlPath, trail, skipGoogle }) {
  const lds = [T.breadcrumbLd(trail)].concat(jsonld ? [jsonld] : []);
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${T.headCommon({ title, description, path: urlPath })}
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">${skipGoogle ? '\n<meta name="googlebot" content="noindex">' : ''}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css">
${lds.map(T.ld).join(' ')}
</head>
<body>
${T.header('/banks/')}
${T.breadcrumbHtml(trail)}
<span id="main" tabindex="-1"></span>
${body}
${T.footer({ path: urlPath, title, share: true })}
<script src="/config.js"></script>
<script src="/src/banks.js?v=20261214"></script>
<script src="/src/site.js"></script>
</body>
</html>
`;
}

const cta = `<div class="callout ok" style="margin-top:28px"><strong>このコードで振込データを作る:</strong> Excelの支払リストや給与計算表を、銀行名・支店名のままでも読み込んで全銀フォーマットに変換できます。<a href="/#tool">全銀ポンで変換する（無料）</a></div>`;

// 支店が多いページでは、上の案内（cta）が長い表の下に隠れる。検索欄と表のあいだにも短い案内を出す。
// 少ないページは表のすぐ下に cta が見えるので、くり返さない。
const LONG_LIST_MIN = 16;
const ctaBeforeTable = `<p class="callout ok">支払リストの銀行名・支店名から、コードをまとめて補えます。<a href="/#tool">Excelを全銀フォーマットに変換する（1回20件まで無料）</a></p>`;

const mergerNotice2356 = `<div class="callout">
    <p><strong>興栄信用組合（2356）の合併について</strong></p>
    <p>興栄信用組合は2026年11月24日付で新潟縣信用組合と合併しました（11月20日認可）。下の表は合併前の情報です。</p>
    <p>振込指定日が2026年11月24日以降の場合は、振込データを作成・利用する前に、受取人と金融機関の公式案内で最新の口座情報を確認してください。旧コードの受付可否は、このページでは確認できません。</p>
    <p><a href="https://lfb.mof.go.jp/kantou/kinyuu/kinyu/pagekt_cnt_20261120001.html">関東財務局の合併認可</a> ／ <a href="https://www.niigata-kenshin.co.jp/uploads/20261124_gappei.pdf">新潟縣信用組合のお知らせ（PDF）</a> ／ <a href="/updates.html">全銀ポンの再照合・既存ファイルの注意事項</a></p>
  </div>`;

// 合併日の前後どちらで読んでも正しいように、日付で書く。支店一覧の版は辞書の版に合わせて変わる。
const mergerNotice0120 = `<aside class="callout" aria-label="北都銀行の合併のお知らせ">
    <p><strong>2027年1月1日から、北都銀行は「フィデア銀行」（金融機関コード0121）です。</strong></p>
    <p>荘内銀行との合併で、金融機関コードが0120から0121に変わります。支店名・支店コード・口座番号は変わりません。</p>
    <ul>
      <li><strong>新しい銀行名とコード（0121）での振込:</strong> 2027年1月1日以降です。それより前に予約する場合は、振込元の銀行の案内をご確認ください。</li>
      <li><strong>旧銀行名での振込:</strong> 2027年4月2日の指定日分までは、新しい銀行名に読み替えて入金されます。</li>
    </ul>
    <p><strong>全銀ポンで変換する場合:</strong> 振込指定日が2027年1月1日以降なら、支払リストの銀行コードを0121にするか、銀行名を「フィデア銀行」にしてください。支店名と支店コードは、下の表のまま使えます。0120のままの行には確認の注意が出ます。コードは自動変更しません。</p>
    <p><a href="https://www.bk.fidea.co.jp/">フィデア銀行の公式サイト（2027年1月1日から）</a> ／ <a href="https://www.hokutobank.co.jp/merger/important/">北都銀行の合併案内（合併後に閉鎖予定）</a></p>
  </aside>`;

// 荘内銀行はコードも支店も変わらず、銀行名だけが変わる。根拠は docs/merger-fidea.md。
const mergerNotice0121 = `<aside class="callout" aria-label="荘内銀行の銀行名変更のお知らせ">
    <p><strong>2027年1月1日から、荘内銀行は「フィデア銀行」です。金融機関コードは0121のまま変わりません。</strong></p>
    <p>北都銀行との合併で銀行名が変わります。支店名・支店コード・口座番号は変わりません。</p>
    <ul>
      <li><strong>新しい銀行名での振込:</strong> 2027年1月1日以降です。それより前に予約する場合は、振込元の銀行の案内をご確認ください。</li>
      <li><strong>旧銀行名での振込:</strong> 2027年4月2日の指定日分までは、新しい銀行名に読み替えて入金されます。</li>
      <li><strong>下の表の支店:</strong> 合併前の${version}版なので、荘内銀行の支店だけを載せています。北都銀行から引き継ぐ支店は<a href="/banks/0120.html">北都銀行のページ</a>で確認してください。</li>
    </ul>
    <p><strong>全銀ポンで変換する場合:</strong> 支払リストの銀行名は「荘内銀行」「フィデア銀行」のどちらでも変換できます。振込指定日が2027年1月1日以降なら、補完する銀行名は「フイデア」になります。</p>
    <p><a href="https://www.bk.fidea.co.jp/">フィデア銀行の公式サイト（2027年1月1日から）</a> ／ <a href="https://www.shonai.co.jp/merger/important/">荘内銀行の合併案内</a></p>
  </aside>`;

// 2027-01-12 を過ぎたら、free-tools/yucho.html の同じ案内と一緒に外す。
const suspensionNotice9900 = '<div class="callout"><p><strong>2027年1月8日（金）15時から1月12日（火）8時30分まで、ゆうちょ銀行の口座から他の金融機関への振込が休止になり、他の金融機関からの送金もすぐには入金されません。</strong></p><p>他の金融機関からゆうちょ口座への送金は、この間に手続きすると入金が1月12日（火）8時30分以降になり、手続きのときに受取人名も表示されません。急ぐ支払いは、この期間を避けて手続きしてください。給与振込・総合振込の扱いはこの案内に書かれていないため、振込元の銀行にご確認ください。<a href="https://www.jp-bank.japanpost.jp/news/2026/news_id002518.html">ゆうちょ銀行の公式案内</a></p></div>';

const officialNiigataBranches = {
  '051': '内野', '052': '大野', '053': '赤塚', '054': '寺尾中央', '055': '酒屋',
};
const niigataStoreUrl = 'https://www.niigata-kenshin.co.jp/tenpo/';
const jaCrosswalkUrl = 'https://www.ja-atsugi.or.jp/resources/images/info/important/notification20261001_ja-kenouaikawa_02.pdf';
const oldJaCode = '5153';

function writeJaArchive() {
  const urlPath = '/banks/5153.html';
  const rows = [['中津', '002', '016'], ['高峰', '004', '017'], ['半原', '005', '018']]
    .map(([name, oldCode, newCode]) => `<tr><th scope="row">${name}</th><td class="mono">${oldCode}</td><td class="mono">${newCode}</td></tr>`).join('\n');
  fs.writeFileSync(path.join(outDir, '5153.html'), page({
    title: 'JA県央愛川（5153）の旧銀行コード・支店コード｜合併前の確認用｜全銀ポン',
    description: 'JA県央愛川（5153）は2026年11月1日にJAあつぎ（5152）へ合併。合併前のコードは確認用です。振込前に金融機関コード・店番の両方を確認してください。',
    canonical: SITE + urlPath,
    urlPath,
    trail: [['無料ツール','/free-tools/'], ['銀行コード・支店コード検索','/banks/'], ['JA県央愛川（合併前）', urlPath]],
    body: `<article class="article">
  <h1>JA県央愛川（5153）の旧銀行コード・支店コード（合併前）</h1>
  <aside class="callout" aria-label="合併後の振込先の確認">
    <p><strong>合併前の確認用です。旧コードを振込先として案内するページではありません。</strong></p>
    <p>JA県央愛川（5153）は2026年11月1日にJAあつぎ（5152）へ合併しました。振込前に、受取人とJAの公式案内で<strong>金融機関コードと店番の両方</strong>を確認してください。</p>
    <p>たとえば旧5153／中津002は新5152／中津016です。銀行コードだけを5152に変えると、002は別の支店（依知）になります。</p>
  </aside>
  <h2>JA公式に掲載された店番の対照</h2>
  <div class="tablewrap"><table><thead><tr><th scope="col">支店</th><th scope="col">旧5153の店番</th><th scope="col">新5152の店番</th></tr></thead><tbody>
${rows}
  </tbody></table></div>
  <p>旧001（本所）は公式対照表に記載がないため、移行先を案内していません。</p>
  <p>2027年1月29日までは、JAが旧コードで受け付けた振込を読み替える案内です。振込元の金融機関での受付を保証するものではありません。</p>
  <p><a href="${jaCrosswalkUrl}#page=3">JA公式の合併・店番対照表（PDF）</a> ／ <a href="${jaCrosswalkUrl}#page=5">旧コードで受け付けた振込の扱い（PDF）</a> ／ <a href="https://www.jabank.jp/ja/shops/index/5152000">JAバンクのJAあつぎ店舗一覧</a></p>
</article>`,
  }));
}

// 銀行ページ同士のリンク。同じ種別でコードの前後3つずつ（端は反対側へ回る）を案内する。
// どのページにも同じ数のリンクが集まり、一覧ページを通らなくても隣の金融機関へ進める。合併前の確認用のページ（5153）へは案内しない。
const NEAR = 3;
const codesByKind = {};
for (const code of Object.keys(banks).sort()) if (code !== oldJaCode) (codesByKind[kindOf(code)] ||= []).push(code);
function nearBanks(code) {
  const kind = kindOf(code), codes = codesByKind[kind], at = codes.indexOf(code);
  const near = new Set();
  for (let d = -NEAR; d <= NEAR; d++) near.add(codes[(at + d + codes.length * NEAR) % codes.length]);
  near.delete(code);
  const items = [...near].map((c) => `<li><a href="/banks/${c}.html"><span class="mono">${c}</span> ${esc(fullName(c, banks[c][0]).normalize('NFKC'))}${c === '2356' ? '（合併前）' : ''}</a></li>`).join('');
  return `<nav class="near-banks" aria-labelledby="near-title"><h2 id="near-title">ほかの${esc(kind)}のコード</h2>
  <ul>${items}<li><a href="/banks/#${encodeURIComponent(kind)}">${esc(kind)}の一覧（${codes.length}）</a></li></ul></nav>`;
}

// ---- 各銀行ページ ----
const urls = [];
let branchTotal = 0;
for (const code of Object.keys(banks).sort()) {
  const [name, kana] = banks[code];
  const fn = fullName(code, name);
  // 検索結果では半角英数字で表示する（例: ドコモＳＭＴＢネット銀行 → ドコモSMTBネット銀行）。
  // 利用者が入力する表記と揃えるため。正式名は本文の「正式名」に残す。
  const dn = fn.normalize('NFKC');
  let branches = {};
  const bf = path.join(ROOT, 'data', 'branches', `${code}.json`);
  if (fs.existsSync(bf)) branches = JSON.parse(fs.readFileSync(bf, 'utf8'));
  const list = Object.keys(branches).sort();
  const isLegacy2356 = code === '2356';
  branchTotal += list.length;
  if (code === oldJaCode) continue; // 辞書更新の前後どちらでも確認用のページだけを生成
  const missingNiigata = code === '2351' ? Object.entries(officialNiigataBranches).filter(([bc]) => !Object.hasOwn(branches, bc)) : [];
  const niigataNotice = missingNiigata.length ? `<aside class="callout" aria-label="公式店舗一覧の確認">
    <p><strong>合併後の一部支店は、この版の検索結果に出ません。</strong></p>
    <p>一覧未掲載: ${missingNiigata.map(([bc,n]) => `${n}支店（${bc}）`).join('、')}。寺尾中央（054）と寺尾（028）は別の支店です。</p>
    <p>振込前に受取人と<a href="${niigataStoreUrl}">新潟縣信用組合の公式店舗一覧</a>で、金融機関コード・店番の両方をご確認ください。全銀ポンが自動で置き換えることはありません。</p>
  </aside>` : '';
  // Display-only correction; keep the dictionary and transfer data unchanged.
  const branchName = (bc) => code === '1242' && bc === '014' && ['羽黒', '桜川'].includes(branches[bc][0])
    ? '桜川支店（旧：羽黒支店）' : branches[bc][0];
  const branchKana = (bc) => code === '1242' && bc === '014' && ['羽黒', '桜川'].includes(branches[bc][0])
    ? 'サクラガワ（旧：ハグロ）' : branches[bc][1];
  const rows = list.map((bc) => `<tr><td class="mono">${bc}</td><td>${esc(branchName(bc))}</td><td>${esc(branchKana(bc))}</td></tr>`).join('\n');
  const body = `<article class="article">
  <h1>${esc(dn)}の銀行コード・支店コード一覧${isLegacy2356 ? "（合併前）" : ""}</h1>
  <p class="updated">金融機関コード <strong class="mono">${code}</strong>${dn !== fn ? ` ／ 正式名: ${esc(fn)}` : ''} ／ カナ: ${esc(kana)} ／ ${list.length} 支店 ／ ${version} 版の全銀協公開データに基づく</p>
  ${code === '0121' && banks['0120'] ? `${mergerNotice0121}\n  ` : ''}${isLegacy2356 ? mergerNotice2356 : code === '0120' ? mergerNotice0120 : `<div class="callout">振込データ（全銀フォーマット）では、この <strong>金融機関コード ${code}</strong> と下の <strong>3桁の支店コード</strong> を使います。振込先から受け取った最新の情報と照らし合わせてください。</div>`}${["3210","3219","3220","3224"].includes(code) ? `<aside class="callout" aria-label="2027年2月の農協合併のお知らせ"><strong>2027年2月1日から：</strong> あさひかわ・東神楽・東旭川・比布町の4農協は、あさひかわ広域農業協同組合（3210）になります。東神楽・東旭川・比布町では店舗コードも変わります。金融機関コードだけを置き換えず、振込先と <a href="https://ja-higashiasahikawa.or.jp/wp/wp-content/uploads/2026/12/4e1d6cf41d381880684c8722cb11c670-1.pdf#page=2">JA公式の新旧店舗表（PDF・2ページ）</a>で確認してください。${code === "3219" ? " 旧旭川支店（3219／002）の合併後の店舗は南2条通支所（3210／031）です。3210／002は北部支所です。" : ""}</aside>` : ""}
  ${code === '9900' ? `${suspensionNotice9900}\n  ` : ''}${niigataNotice}${niigataNotice ? '\n  ' : ''}${list.length ? `<p><label for="q"><strong>支店名・カナ・支店コードで絞り込む</strong></label><br>
    <input id="q" type="search" aria-controls="t" aria-describedby="search-help" placeholder="${list.length ? `例: ${esc(branches[list[0]][0])}、${esc(list[0])}` : '支店名・3桁の支店コード'}" style="width:100%;max-width:420px;font-size:16px"></p>
  <p id="search-help" class="hint">支店名の一部・ひらがな・カナ・3桁の支店コードで検索できます。全角・半角のどちらでも入力できます。</p>
  <p><span id="search-count" role="status" aria-live="polite" aria-atomic="true">${list.length}支店を表示</span> <button id="search-reset" type="button" hidden>絞り込みを解除</button></p>
  <p id="search-empty" class="callout" hidden>一致する支店がありません。支店名の一部か、3桁の支店コードでお試しください。${missingNiigata.length ? `この一覧に出ない支店は<a href="${niigataStoreUrl}">公式店舗一覧</a>で確認してください。` : '掲載データの範囲での検索のため、見つからない場合は金融機関の公式案内をご確認ください。'}</p>
${code === '1024' ? '  <p class="callout">北星信用金庫の案内では、旧ふれあい支店宛の振込入金を本店に読み替える取扱いは2026年12月30日までで、以降は入金できません。ATMの「ふれあい出張所」の稼働期間とは別です。振込前に、振込先から最新の口座情報をご確認ください。<a href="https://www.hokusei-shinkin.co.jp/hotnews/files/pdf/1606.pdf#page=3">北星信用金庫の公式Q&amp;A（3ページ・Q8）</a></p>\n' : ''}${code === '1336' ? '  <p class="callout">八重洲口営業部（050）は2026年10月13日に銀座支店（008）へ統合されました。振込前に振込先から最新の情報をご確認ください。<a href="https://www.shinkin.co.jp/saikyo/info/pdf/20260701_Yaesuguchi-Ginza.pdf">西京信用金庫の公式案内（PDF）</a></p>\n' : ''}${code === '1105' ? '  <div class="callout"><p>青い森信用金庫は2026年10月19日に2店舗を統合しました。</p><ul><li>本店営業部 鍛冶町出張所（004）から本店営業部（002）へ</li><li>金木支店（067）から津軽営業部（066）へ</li></ul><p>振込前に振込先から最新の情報をご確認ください。<a href="https://www.aoimorishinkin.co.jp/tenpo_tougou_iten.html">青い森信用金庫の公式案内</a></p></div>\n' : ''}${code === '2890' ? '  <div class="callout"><p>鹿児島興業信用組合では2026年10月13日に4支店が統合されました。</p><ul><li>真砂（017）から脇田（014）へ</li><li>東谷山（018）から谷山（015）へ</li><li>垂水（030）から西原（032）へ</li><li>出水（040）から大口（038）へ</li></ul><p>旧店舗名・店番・口座番号宛の振込は、同組合の案内では2026年12月31日まで読み替えて入金されます。一部の口座番号も変更されています。振込前に振込先へ最新の情報をご確認ください。<a href="https://www.ka-kousin.co.jp/kousin-cms/wp-content/uploads/2026/07/d4ca3adcddb4080c74294b44e28d6f0b-1.pdf#page=3">鹿児島興業信用組合の公式案内（PDF）</a></p></div>\n' : ''}${code === '6874' ? '  <p class="callout">老上東支店（139）は2026年9月14日に老上支店（132）へ統合されました。振込前に振込先から最新の情報をご確認ください。<a href="https://ja-lakeshiga.or.jp/Saihentenpo/">JAレーク滋賀の公式案内</a></p>\n' : ''}${code === '8551' ? '  <div class="callout"><p>JA高知市では2026年9月12日に5支所が統合されました。</p><ul><li>介良（004）から大津（002）へ</li><li>初月（015）から秦（013）へ</li><li>中央（017）から一宮（010）へ</li><li>三里（021）から高須（007）へ</li><li>長浜（023）から潮江（018）へ</li></ul><p>一部の口座番号も変更されています。振込前に、振込先から最新の情報をご確認ください。<a href="https://www.ja-kochishi.or.jp/page/00000144.html">JA高知市の公式案内</a></p></div>\n' : ''}${code === '6470' && [['188','羽黒'],['170','犬山南部'],['200','犬山西'],['196','犬山'],['064','江南北'],['161','江南']].every(([number, name]) => branches[number]?.[0] === name) ? '  <div class="callout"><p>JA愛知北の店舗統合</p><ul><li>2026年9月14日：羽黒支店（188）から犬山南部支店（170）へ。<a href="https://www.jabank.aichishinren.or.jp/info/detail/833">羽黒支店の公式案内</a></li><li>2026年9月28日：犬山西支店（200）から犬山支店（196）へ。<a href="https://www.jabank.aichishinren.or.jp/info/detail/835">犬山西支店の公式案内</a></li><li>2026年10月13日：江南北支店（064）から江南支店（161）へ。<a href="https://www.jabank.aichishinren.or.jp/info/detail/840">江南北支店の公式案内</a></li></ul><p>振込前に、振込先から受け取った最新の情報をご確認ください。</p></div>\n' : ''}${code === '5114' && branches['025']?.[0] === '杉田' && branches['016']?.[0] === '磯子' ? '  <p class="callout">杉田支店（025）は2026年10月23日に営業を終了し、10月24日から磯子支店（016）に統合されました。振込前に、振込先から受け取った最新の情報をご確認ください。<a href="https://ja-yokohama.or.jp/oshirase/20260126">JA横浜の公式案内</a></p>\n' : ''}${code === '1242' && branches['014'] && ['羽黒', '桜川'].includes(branches['014'][0]) ? '  <p class="callout">支店コード014は、2026年10月5日に羽黒支店から桜川支店へ改称しました。結城信用金庫による旧名宛ての入金対応は2026年12月31日までです。振込先には桜川支店をご指定ください。<a href="https://www.shinkin.co.jp/yuki/topics/200200/documents/200200F.pdf">結城信用金庫の公式案内（PDF）</a></p>\n' : ''}${code === '0143' ? '  <p class="callout">八十二長野銀行以外の金融機関から旧銀行名（八十二銀行・長野銀行）などで振り込む場合、旧情報の読み替えは2026年4月3日指定日分までで、4月4日指定日分以降は受け取れません。旧長野銀行の口座は店番・口座番号なども変更されたため、金融機関コードを0143に変えるだけでなく、振込先から新しい銀行名・店名・店番・口座番号をご確認ください。<a href="https://faq.bank.82group.jp/faq/show/684?category_id=2&amp;site_domain=default">八十二長野銀行の公式Q&amp;A（No.684）</a></p>\n' : ''}${list.length >= LONG_LIST_MIN && !isLegacy2356 ? `  ${ctaBeforeTable}\n` : ''}  <div class="tablewrap"><table id="t"><thead><tr><th>支店コード</th><th>支店名</th><th>カナ</th></tr></thead><tbody>
${rows}
  </tbody></table></div>` : '<p class="callout">この版には支店情報がありません。支店名と支店コードは金融機関の公式案内でご確認ください。</p>'}
  <p><a href="/banks/">別の金融機関を探す</a> ／ <a href="/guide.html">振込用のExcelを準備する</a></p>${isLegacy2356 ? '' : `\n  ${cta}`}
  <p class="hint">支店の新設・統廃合により最新の情報と異なる場合があります。正確な情報は各金融機関にご確認ください。</p>
  ${nearBanks(code)}
</article>`;
  const url = `${SITE}/banks/${code}.html`;
  fs.writeFileSync(path.join(outDir, `${code}.html`), page({
    title: isLegacy2356 ? `${dn}の銀行コード（${code}）と支店コード一覧｜全銀ポン` : `${dn}の銀行コードは${code}｜支店コード一覧${list.length ? `（${list.length}支店）` : ''}｜全銀ポン`,
    description: isLegacy2356 ? '興栄信用組合（2356）の合併前の支店コード一覧。2026年11月24日以降の振込は最新の口座情報をご確認ください。' : (list.length ? `${dn}の銀行コード（金融機関コード）は${code}。${list.length}支店の支店名・カナ・3桁の支店コードを一覧で確認し、ひらがな・全角数字・半角カナでも検索できます。${version}版の全銀協公開データを掲載。` : `${dn}の銀行コード（金融機関コード）は${code}。振込データ（全銀フォーマット）作成に必要な4桁の金融機関コードを確認できます。${version}版の全銀協公開データを掲載。`),
    canonical: url,
    urlPath: `/banks/${code}.html`,
    skipGoogle: googleSkips(code, body),
    trail: [['無料ツール', '/free-tools/'], ['銀行コード・支店コード検索', '/banks/'], [dn, `/banks/${code}.html`]],
    jsonld: { '@context': 'https://schema.org', '@type': 'Dataset', name: `${fn}の支店コード一覧`, description: isLegacy2356 ? `興栄信用組合（2356）の合併前の支店コードと支店名の一覧です。${version}版の公開データに基づきます。` : `${fn}（金融機関コード ${code}）の支店コードと支店名の一覧です。${version}版の公開データをもとに、全銀フォーマットの振込データ作成に必要な4桁の金融機関コードと3桁の支店コードを確認できます。`, license: 'https://opensource.org/licenses/MIT', creator: { '@type': 'Organization', name: 'ここ企画' } },
    body,
  }));
  urls.push(url);
}

// 辞書から旧コードが外れたあとも、既存URLの注意案内を生成する。
writeJaArchive();

// ---- 一覧（検索）ページ ----
const groups = {};
for (const code of Object.keys(banks).sort()) { const k = kindOf(code); (groups[k] = groups[k] || []).push(code); }
const groupHtml = Object.entries(groups).map(([k, codes]) => `<h2 id="${esc(k)}">${esc(k)}（${codes.length}）</h2>
<ul class="banklist">${codes.map((c) => `<li data-s="${esc(c + ' ' + fullName(c, banks[c][0]) + ' ' + banks[c][1] + (((c === '1611' && banks[c][0] === '京都中央信金') || (c === '1105' && banks[c][0] === '青い森信金') || (c === '1610' && banks[c][0] === '京都信金') || (c === '1242' && banks[c][0] === '結城信金')) ? ' ' + banks[c][0] : '') + (['0120', '0121'].includes(c) ? ' フィデア銀行 フイデア' : ''))}"><a href="${c}.html"><span class="mono">${c}</span> ${esc(fullName(c, banks[c][0]).normalize('NFKC'))}${c === oldJaCode ? '（合併前・確認用）' : ''}</a></li>`).join('')}</ul>`).join('\n');
const indexBody = `<article class="article" style="max-width:960px">
  <h1>銀行コード・支店コード検索</h1>
  <p class="updated">全国 ${Object.keys(banks).length} 金融機関・${branchTotal.toLocaleString()} 支店。${version} 版の全銀協公開データに基づく</p>
  <p><label for="q"><strong>金融機関名・カナ・銀行コードで絞り込む</strong></label><br>
    <input id="q" type="search" placeholder="例　みずほ銀行、0001、ゆうちょ" style="width:100%;max-width:520px;font-size:16px"></p>
  <p><span id="search-count" role="status" aria-atomic="true"></span> <button id="search-reset" type="button" hidden>絞り込みを解除</button></p>
  <p id="search-empty" class="callout" hidden>一致する金融機関がありません。名前を短くするか、4桁の金融機関コードをお試しください。</p>
  <div class="callout"><strong>銀行コードは4桁、支店コードは3桁です。</strong> まず金融機関名を選び、次の画面で支店名を検索してください。<br>ゆうちょ銀行は<a href="/free-tools/yucho.html">記号番号から振込用の店番を調べる</a>こともできます。コードがそろったら、<a href="/#tool">振込一覧を全銀フォーマットに変換する（無料）</a>。</div>
  <style>.banklist{list-style:none;padding:0;columns:3;column-gap:20px;font-size:14px}.banklist li{break-inside:avoid;margin:2px 0}.banklist a{text-decoration:none;color:var(--ink)}.banklist a:hover{color:var(--navy-2)}@media(max-width:700px){.banklist{columns:1}}</style>
  ${groupHtml}
</article>`;
fs.writeFileSync(path.join(outDir, 'index.html'), page({
  title: `銀行コード検索・金融機関コード一覧（全国${Object.keys(banks).length}金融機関の支店コード）｜全銀ポン`,
  description: `銀行コード（金融機関コード）と支店コードを、銀行名・カナ・4桁のコードで検索。全国${Object.keys(banks).length}金融機関・${branchTotal.toLocaleString()}支店の一覧。${version}版の全銀協公開データを掲載。振込データ（全銀フォーマット）の作成に。`,
  canonical: `${SITE}/banks/`,
  urlPath: '/banks/',
  trail: [['無料ツール', '/free-tools/'], ['銀行コード・支店コード検索', '/banks/']],
  body: indexBody,
}));

// sitemap.xml は tools/build-site.js が作る（手書きページと銀行ページをまとめて扱うため）
console.log(`built ${urls.length} bank pages, ${branchTotal} branches`);
