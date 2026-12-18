'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const p = require('../src/transfer-plans');
const feb = {deadline:'2027-02-26T12:00',receipt:'2027-02-28T17:00',leadHours:48,status:'received'};
const dec = {deadline:'2026-12-30T12:00',receipt:'2026-12-31T17:00',leadHours:2,status:'submitted'};
test('allowlist drops all metadata; sorts by procedure deadline; persistence only through supplied storage',()=>{
  const m = new Map();
  const storage = {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
  assert.deepEqual(p.load(storage),[]);
  storage.setItem(p.key, JSON.stringify(p.sorted([{...feb,bank:'private',amount:100,account:'private',name:'private'},dec])));
  assert.deepEqual(p.load(storage),[dec,feb]);
  assert.ok(!m.get(p.key).includes('private'));
  assert.equal(p.plan({...dec,status:'received'}).status,'received');
  m.set(p.key,'bad'); assert.throws(()=>p.load(storage));
});
test('validates real dates, JST minute precision, timeline, lead and status',()=>{
  for(const input of [{...feb,receipt:'2027-02-29T17:00'},{...feb,deadline:'2027-02-26T24:00'},{...feb,deadline:'2027-02-26T12:00+09:00'},{...feb,deadline:'2027-02-28T17:01'},{...feb,leadHours:-1},{...feb,status:'paid'}]) assert.throws(()=>p.plan(input));
});
test('duplicate from previous receipt month across year; requires new dates and explicit review',()=>{
  const [draft] = p.duplicatePrevious([feb,dec],'2027-01');
  assert.equal(draft.sourceReceipt,dec.receipt);
  assert.equal(draft.deadline,'');
  assert.equal(draft.receipt,'');
  assert.equal(draft.status,'pending');
  assert.throws(()=>p.plan(draft));
  assert.throws(()=>p.plan({...draft,deadline:dec.deadline,receipt:'2027-01-31T10:00'}));
  assert.throws(()=>p.confirmDraft(draft,{...dec}));
  assert.throws(()=>p.confirmDraft(draft,{...feb,reviewed:true}));
  assert.deepEqual(p.confirmDraft(draft,{deadline:'2026-12-30T12:00',receipt:'2027-01-31T10:00',reviewed:true}),{deadline:'2026-12-30T12:00',receipt:'2027-01-31T10:00',leadHours:2,status:'pending'});
});
test('Jan 31 does not silently shift or clamp into February',()=>{
  const jan = {...feb,deadline:'2027-01-29T16:00',receipt:'2027-01-31T15:00'};
  const [draft] = p.duplicatePrevious([jan],'2027-02');
  assert.equal(draft.receipt,'');
  assert.throws(()=>p.confirmDraft(draft,{deadline:jan.deadline,receipt:'2027-02-31T15:00',reviewed:true}));
  assert.throws(()=>p.duplicatePrevious([],'2027-13'));
});

test('missing or rejected IndexedDB fails without changing the existing localStorage reader', async()=>{
  const saved=JSON.stringify([dec]); const legacy={getItem:()=>saved};
  await assert.rejects(p.openStore(null), /Storage unavailable/);
  const fake={open(){const req={};queueMicrotask(()=>req.onerror());return req}};
  await assert.rejects(p.openStore(fake), /Storage unavailable/);
  assert.deepEqual(p.load(legacy),[dec]);
});
test('aborted IndexedDB write never reports success before transaction completion', async()=>{
  let puts=0; const db={transaction(name,mode){assert.equal(mode,'readwrite');const txn={objectStore(){return {get(){const r={result:null};queueMicrotask(()=>r.onsuccess());return r},put(){puts++;queueMicrotask(()=>txn.onabort())}}}};return txn}};
  const fake={open(){const request={result:db};queueMicrotask(()=>request.onsuccess());return request}};
  const store=await p.openStore(fake);
  await assert.rejects(store.commit(null,[dec]),/Storage write aborted/);assert.equal(puts,1);
});