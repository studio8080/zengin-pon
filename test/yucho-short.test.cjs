const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const Z = require('../src/zengin.js');
const tool = fs.readFileSync(path.join(__dirname, '../src/tool-yucho.js'), 'utf8');
const band = [
  ['8 digits unchanged', '12340', '12345671', '1234567', '238', '1'],
  ['7 digits', '12340', '1234561', '0123456', '238', '1'],
  ['6 digits', '12340', '123451', '0012345', '238', '1'],
  ['full-width and separators', '１２３－４０', '１２３‐４５６１', '0123456', '238', '1'],
  ['leading zero', '12340', '0123451', '0012345', '238', '1'],
  ['0-prefix transfer account', '00120', '123456', '0123456', '019', '2']
];

function standalone(kigo, bango) {
  let fn;
  const elements = { kigo: { value: kigo }, bango: { value: bango }, yuchoResult: { innerHTML: '' } };
  for (const key of ['kigo','bango']) elements[key].addEventListener = (_, cb) => { fn = cb; };
  vm.runInNewContext(tool, {
    window: {Zengin: Z},
    document: {getElementById: id => elements[id]},
    fetch: () => Promise.resolve({ok:false})
  });
  fn();
  return elements.yuchoResult.innerHTML;
}

for (const [label, yuchoKigo, yuchoBango, accountNo, branchCode, depositType] of band) {
  test(label + ' on the public page', () => {
    const html = standalone(yuchoKigo, yuchoBango);
    assert.match(html, /class="result-ok"/);
    assert.ok(html.includes('口座番号</span><span class="result-value mono">' + accountNo + '</span>'), html);
  });
  test(label + ' in batch and 120-byte record', () => {
    const row = Z.normalizeRow({yuchoKigo,yuchoBango,name:'テスト',amount:100});
    assert.deepEqual(Z.validateRow(row,Z.KIND.SOGO), []);
    assert.deepEqual([row.bankCode,row.branchCode,row.depositType,row.accountNo],['9900',branchCode,depositType,accountNo]);
    const r = Z.dataRecord(row,Z.KIND.SOGO);
    const bytes = Z.encode(r);
    assert.equal(bytes.length,120);
    assert.equal(Z.decode(bytes).slice(43,50),accountNo);
  });
}
for (const [label, k, b] of [
  ['missing terminal 1','12340','1234562'],
  ['1 only','12340','1'],
  ['overlong normal number','12340','123456781'],
  ['overlong transfer account','00120','12345678'],
  ['letters are never discarded','12340','12x34561']
]) {
  test(label + ' does not return a formatted result', () => {
    assert.throws(() => Z.yuchoToZengin(k,b));
    assert.match(standalone(k,b), /class="result-ng"/);
    const row = Z.normalizeRow({yuchoKigo:k,yuchoBango:b,bankCode:'9900',branchCode:'238',accountNo:'0000002',name:'テスト',amount:100});
    assert.ok(row._yuchoError);
    assert.ok(Z.validateRow(row,Z.KIND.SOGO).includes(row._yuchoError));
  });
}
for (const [k,b] of [['12340',''],['','1234561']]) {
  test('missing ' + (k ? 'number' : 'symbol') + ' does not silently invent an account', () => {
    assert.throws(() => Z.yuchoToZengin(k,b));
    assert.match(standalone(k,b), /class="result-ng"/);
    const row = Z.normalizeRow({yuchoKigo:k,yuchoBango:b,name:'テスト',amount:100});
    assert.ok(Z.validateRow(row,Z.KIND.SOGO).some(e => /口座番号/.test(e)));
    const explicit = Z.normalizeRow({yuchoKigo:k,yuchoBango:b,bankCode:'9900',branchCode:'238',accountNo:'1234561',depositType:'4',name:'テスト',amount:100});
    assert.equal(explicit.accountNo,'1234561');
    assert.equal(explicit.depositType,'4');
    assert.deepEqual(Z.validateRow(explicit,Z.KIND.SOGO), []);
  });
}
test('already-converted fields remain unchanged without passbook fields', () => {
  const row = Z.normalizeRow({bankCode:'9900',branchCode:'238',accountNo:'1234561',depositType:'4',name:'テスト',amount:100});
  assert.equal(row.accountNo,'1234561');
  assert.equal(row.depositType,'4');
  assert.deepEqual(Z.validateRow(row,Z.KIND.SOGO), []);
});
