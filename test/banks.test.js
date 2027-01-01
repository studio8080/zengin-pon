'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = fs.readFileSync(path.join(__dirname, '../src/banks.js'), 'utf8');

function element(textContent = '') {
  const el = { textContent, style: {}, hidden: true, handlers: {}, value: '',
    addEventListener(type, fn) { this.handlers[type] = fn; },
    focus() { this.focused = true; } };
  Object.defineProperty(el, 'innerHTML', { set() { throw new Error('Search must not insert HTML'); } });
  return el;
}
function fixture({ pilot = true, index = false, initial = '' } = {}) {
  const q = element(); q.value = initial;
  const rows = [element('001 本店 ホンテン'), element('022 銀座 ギンザ'), element('735 神戸 コウベ')];
  rows.forEach(row => { row.cells = row.textContent.split(' ').map(textContent=>({textContent})); });
  const count = element(), empty = element(), reset = element();
  const items = index ? [element(), element()] : [];
  items.forEach((li, i) => { li.getAttribute = () => i ? '0175 四国 シコク' : '0300 ＳＭＢＣ信託 エスエムビーシーシンタク'; });
  const heads = items.map(() => element());
  const groups = items.map((li,i) => ({ previousElementSibling:heads[i], querySelector() { return li.hidden ? null : li; } }));
  const ids = { q, ...(pilot ? { 'search-count': count, 'search-empty': empty, 'search-reset': reset } : {}) };
  vm.runInNewContext(script, { document: {
    getElementById(id) { return ids[id] || null; },
    querySelector(selector) { return selector === '.banklist' && index ? groups[0] : null; },
    querySelectorAll(selector) { return selector === '.banklist li' ? items : selector === '.banklist' ? groups : rows; }
  } });
  return { q, rows, count, empty, reset, items, heads,
    search(value) { q.value = value; q.handlers.input(); },
    visible() { return rows.filter(row => !row.hidden); } };
}

test('branch search accepts hiragana, halfwidth kana, voiced kana and fullwidth codes', () => {
  const f = fixture();
  for (const query of ['銀座', 'ぎんざ', 'ギンザ', 'ｷﾞﾝｻﾞ', '０２２', ' ０２２　']) {
    f.search(query);
    assert.equal(f.visible().length, 1, query);
    assert.match(f.visible()[0].textContent, /022/);
    assert.equal(f.count.textContent, '3支店中1支店を表示');
    assert.equal(f.empty.hidden, true);
  }
});
test('no match is explicit and reset restores all rows and keyboard focus', () => {
  const f = fixture();
  f.search('該当しない支店');
  assert.equal(f.visible().length, 0);
  assert.equal(f.count.textContent, '3支店中0支店を表示');
  assert.equal(f.empty.hidden, false);
  assert.equal(f.reset.hidden, false);
  f.reset.handlers.click();
  assert.equal(f.q.value, '');
  assert.equal(f.visible().length, 3);
  assert.equal(f.count.textContent, '3支店を表示');
  assert.equal(f.empty.hidden, true);
  assert.equal(f.reset.hidden, true);
  assert.equal(f.q.focused, true);
});
test('restored input is applied at startup; whitespace restores the complete list', () => {
  const f = fixture({ initial: 'ほんてん' });
  assert.equal(f.visible().length, 1);
  f.search('　 ');
  assert.equal(f.visible().length, 3);
  assert.equal(f.reset.hidden, true);
});
test('other bank pages without the new controls still filter', () => {
  const f = fixture({ pilot: false });
  f.search('こうべ');
  assert.equal(f.visible().length, 1);
  f.search('');
  assert.equal(f.visible().length, 3);
});
test('bank index continues to filter and hide empty categories', () => {
  const f = fixture({ index: true });
  f.search('ｼｺｸ');
  assert.equal(f.items[0].hidden, true);
  assert.equal(f.items[1].hidden, false);
  assert.equal(f.heads[0].hidden, true);
  f.search('smbc');
  assert.equal(f.items[0].hidden, false);
  assert.equal(f.items[1].hidden, true);
  f.search('');
  assert.ok(f.items.every(li => !li.hidden));
  assert.ok(f.heads.every(h => !h.hidden));
});
test('pages without a bank search field are unaffected', () => {
  assert.doesNotThrow(() => vm.runInNewContext(script, { document: { getElementById: () => null } }));
});
test('HTML-looking search input stays a literal filter and is never echoed into results', () => {
  const f = fixture();
  f.search('\"><img src=x onerror=alert(1)>');
  assert.equal(f.visible().length, 0);
  assert.equal(f.count.textContent, '3支店中0支店を表示');
  assert.equal(f.empty.hidden, false);
  assert.ok(!f.count.textContent.includes('<'));
  f.reset.handlers.click();
  assert.equal(f.visible().length, 3);
});
test('generated search placeholder escapes both branch name and branch code', () => {
  const output = new Map();
  const branchCode = '001" onfocus="alert(1)';
  const branchName = '<img src=x onerror=alert(1)>';
  const fakeFs = {
    mkdirSync() {}, existsSync() { return true; },
    readFileSync(file) {
      if (file.endsWith('banks.json')) return JSON.stringify({ version: '2026-08-24', banks: { '0300': ['テスト', 'テスト'] } });
      return JSON.stringify({ [branchCode]: [branchName, 'テスト'] });
    },
    writeFileSync(file, contents) { output.set(path.basename(file), contents); }
  };
  const generator = fs.readFileSync(path.join(__dirname, '../tools/build-bank-pages.js'), 'utf8');
  vm.runInNewContext(generator, {
    __dirname: path.join(__dirname, '../tools'), console: { log() {} },
    require(id) {
      if (id === 'node:fs') return fakeFs;
      if (id === 'node:path') return path;
      if (id === './site-template') return require('../tools/site-template');
      throw new Error('Unexpected dependency: ' + id);
    }
  });
  const placeholder = output.get('0300.html').match(/<input id="q"[^>]*placeholder="([^"]*)"/)[1];
  assert.equal(placeholder, '例: &lt;img src=x onerror=alert(1)&gt;、001&quot; onfocus=&quot;alert(1)');
});

test('Hokuto page explains the 2027-01-01 code change before the search box', () => {
  const page = code => fs.readFileSync(path.join(__dirname, '../banks', code + '.html'), 'utf8').match(/<article[\s\S]*?<\/article>/)[0];
  const hokuto = page('0120');
  const notice = hokuto.match(/<aside[^>]*aria-label="北都銀行の合併のお知らせ">[\s\S]*?<\/aside>/)[0];
  assert.ok(hokuto.indexOf(notice) < hokuto.indexOf('id="q"'));
  assert.match(notice, /2027年1月1日から.*フィデア銀行.*0121/);
  assert.match(notice, /2027年4月2日の指定日分まで/);
  // 北都銀行のサイトは合併後に閉鎖予定なので、新銀行のサイトにも必ずリンクする。
  assert.match(notice, /https:\/\/www\.bk\.fidea\.co\.jp\//);
  // 変換ツールは 0121 と北都の支店をそのまま照合できる（test/dict.test.js のフィデアのテスト）。古い回避策を案内しない。
  assert.doesNotMatch(notice, /空欄で出力する|支店一覧にありません/);
  // 旧コードを使うよう案内する定型文を残さない。
  assert.doesNotMatch(hokuto, /この <strong>金融機関コード 0120<\/strong>/);
  assert.doesNotMatch(page('0121'), /北都銀行の合併のお知らせ/);
});

test('Shonai page says only the bank name changes, links the Hokuto branches, and both are found by the new name', () => {
  const shonai = fs.readFileSync(path.join(__dirname, '../banks/0121.html'), 'utf8').match(/<article[\s\S]*?<\/article>/)[0];
  const notice = shonai.match(/<aside[^>]*aria-label="荘内銀行の銀行名変更のお知らせ">[\s\S]*?<\/aside>/)[0];
  assert.ok(shonai.indexOf(notice) < shonai.indexOf('id="q"'));
  assert.match(notice, /2027年1月1日から.*フィデア銀行.*0121のまま変わりません/);
  assert.match(notice, /2027年4月2日の指定日分まで/);
  assert.match(notice, /href="\/banks\/0120\.html"/);
  assert.match(shonai, /この <strong>金融機関コード 0121<\/strong>/);
  const index = fs.readFileSync(path.join(__dirname, '../banks/index.html'), 'utf8');
  assert.deepEqual([...index.matchAll(/<li data-s="(\d{4}) [^"]*フィデア銀行[^"]*"/g)].map(m => m[1]), ['0120', '0121']);
});

test('archived JA page survives a dictionary removal; only Niigata incomplete version has notice', () => {
  const generator=fs.readFileSync(path.join(__dirname, '../tools/build-bank-pages.js'),'utf8');
  for (const oldBankInDictionary of [false,true]) for (const allNiigataPresent of [false,true]) {
    const output=new Map();
    const banks={'2351':['新潟縣','ニイガタケン'], '5152':['厚木市農協','アツギシノウキヨウ'], ...(oldBankInDictionary ? {'5153':['県央愛川農協','ケンオウアイカワノウキヨウ']} : {})};
    const branches={'028':['寺尾','テラオ'], ...(allNiigataPresent ? {'051':['内野','ウチノ'],'052':['大野','オオノ'],'053':['赤塚','アカツカ'],'054':['寺尾中央','テラオチュウオウ'],'055':['酒屋','サカヤ']} : {})};
    vm.runInNewContext(generator, {
      __dirname: path.join(__dirname, '../tools'), console: { log() {} },
      require(id) {
        if(id==='node:path') return path;
        if(id==='./site-template') return require('../tools/site-template');
        if(id==='node:fs') return { mkdirSync(){},existsSync(){return true},readFileSync(f){
          if(f.endsWith('banks.json')) return JSON.stringify({version:'2026-08-24',banks});
          return JSON.stringify(f.endsWith('2351.json') ? branches : {});
        },writeFileSync(f,s){output.set(path.basename(f),s)} };
        throw new Error(id);
      }
    });
    const archive=output.get('5153.html'), niigata=output.get('2351.html');
    const article=archive.match(/<article[\s\S]*?<\/article>/)[0];
    assert.match(archive, /canonical.*\/banks\/5153\.html/);
    assert.match(article, /合併前の確認用.*旧コードを振込先として案内するページではありません/);
    assert.match(article, /002<\/td><td class="mono">016/);
    assert.match(article, /004<\/td><td class="mono">017/);
    assert.match(article, /005<\/td><td class="mono">018/);
    assert.match(article, /旧001.*公式対照表に記載がない/);
    assert.match(article, /受付を保証するものではありません/);
    assert.doesNotMatch(article, /#tool|このコードで振込/);
    const search = niigata.indexOf('id="q"');
    if (allNiigataPresent) assert.doesNotMatch(niigata, /この版の検索結果に出ません/);
    else {
      assert.ok(niigata.indexOf('この版の検索結果に出ません') < search);
      assert.match(niigata, /寺尾中央（054）と寺尾（028）は別/);
      assert.match(niigata, /id="search-empty"[^>]*>.*https:\/\/www\.niigata-kenshin\.co\.jp\/tenpo\//);
    }
  }
});

test('every bank page links to existing pages of the same kind, and every bank page is linked from others', () => {
  const dir = path.join(__dirname, '../banks');
  const codes = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '../data/banks.json'), 'utf8')).banks).filter(c => c !== '5153');
  const kind = c => c < '1000' || c === '9900' ? 0 : c < '2000' ? 1 : c < '2951' ? 2 : c < '3000' ? 3 : 4;
  const inbound = new Map(codes.map(c => [c, 0]));
  for (const code of codes) {
    const nav = fs.readFileSync(path.join(dir, code + '.html'), 'utf8').match(/<nav class="near-banks"[\s\S]*?<\/nav>/)[0];
    const links = [...nav.matchAll(/href="\/banks\/(\d{4})\.html"/g)].map(m => m[1]);
    assert.equal(links.length, 6, code); assert.equal(new Set(links).size, 6, code);
    for (const to of links) {
      assert.ok(to !== code && kind(to) === kind(code) && inbound.has(to), `${code} -> ${to}`);
      inbound.set(to, inbound.get(to) + 1);
    }
  }
  for (const [code, n] of inbound) assert.equal(n, 6, code);
  // 「一覧」のリンク先の見出しが一覧ページにあること
  const index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const anchors = new Set(codes.map(c => fs.readFileSync(path.join(dir, c + '.html'), 'utf8').match(/href="\/banks\/#([^"]+)"/)[1]));
  assert.equal(anchors.size, 5);
  for (const a of anchors) assert.ok(index.includes(`<h2 id="${decodeURIComponent(a)}">`), a);
});

test('Yucho pages carry the official January 2027 transfer suspension notice, and only those pages do', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  for (const f of ['banks/9900.html', 'free-tools/yucho.html']) {
    assert.match(read(f), /2027年1月8日（金）15時から1月12日（火）8時30分まで/, f);
    assert.match(read(f), /jp-bank\.japanpost\.jp\/news\/2026\/news_id002518\.html/, f);
  }
  assert.doesNotMatch(read('banks/0001.html'), /news_id002518/);
});

test('long branch lists show the converter link between the search box and the table', () => {
  const generator = fs.readFileSync(path.join(__dirname, '../tools/build-bank-pages.js'), 'utf8');
  const branchesOf = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1).padStart(3, '0'), ['支店' + (i + 1), 'シテン']]));
  const data = { '0300': branchesOf(15), '0310': branchesOf(16), '0143': branchesOf(16), '2356': branchesOf(16), '5153': branchesOf(16) };
  const output = new Map();
  vm.runInNewContext(generator, {
    __dirname: path.join(__dirname, '../tools'), console: { log() {} },
    require(id) {
      if (id === 'node:path') return path;
      if (id === './site-template') return require('../tools/site-template');
      if (id === 'node:fs') return { mkdirSync() {}, existsSync() { return true; }, readFileSync(f) {
        if (f.endsWith('banks.json')) return JSON.stringify({ version: '2026-08-24', banks: Object.fromEntries(Object.keys(data).map(c => [c, ['テスト', 'テスト']])) });
        return JSON.stringify(data[path.basename(f, '.json')]);
      }, writeFileSync(f, s) { output.set(path.basename(f), s); } };
      throw new Error('Unexpected dependency: ' + id);
    }
  });
  const article = code => output.get(code + '.html').match(/<article[\s\S]*?<\/article>/)[0];
  const linkPositions = html => [...html.matchAll(/href="\/#tool"/g)].map(m => m.index);

  const long = article('0310'), [first, last] = linkPositions(long);
  assert.equal(linkPositions(long).length, 2);
  assert.ok(long.indexOf('id="search-empty"') < first && first < long.indexOf('<table id="t">'));
  assert.ok(last > long.indexOf('</table>'));

  const short = article('0300');
  assert.equal(linkPositions(short).length, 1);
  assert.ok(linkPositions(short)[0] > short.indexOf('</table>'));

  // 振込先の確認をうながすお知らせは、変換の案内より先に読めること。
  const noticed = article('0143');
  assert.ok(noticed.indexOf('旧情報の読み替え') < linkPositions(noticed)[0]);

  // 合併前の旧コードのページからは、変換へ案内しない。
  for (const code of ['2356', '5153']) assert.equal(linkPositions(article(code)).length, 0, code);
});

test('Google だけ対象から外すページの線引きが、生成されたHTMLと一致する', () => {
  const dir = path.join(__dirname, '../banks');
  const tag = '<meta name="googlebot" content="noindex">';
  let skipped = 0;
  for (const file of fs.readdirSync(dir).filter((name) => /^\d{4}\.html$/.test(name))) {
    const html = fs.readFileSync(path.join(dir, file), 'utf8');
    const code = file.slice(0, 4);
    const article = html.slice(html.indexOf('<article'), html.indexOf('</article>'));
    const keep = code < '1000' || code === '9900' || /href="https?:\/\//.test(article);
    assert.equal(html.includes(tag), !keep, file);
    // 全検索エンジン向けの noindex を入れると、訪問の大半を占める Bing からも消える。
    assert.doesNotMatch(html, /<meta name="(robots|bingbot)"[^>]*noindex/, file);
    if (!keep) skipped++;
  }
  assert.ok(skipped > 0);
  assert.ok(!fs.readFileSync(path.join(dir, 'index.html'), 'utf8').includes(tag), '銀行コード検索の入口は対象に残す');
});
