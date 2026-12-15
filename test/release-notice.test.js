'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = pathName => fs.readFileSync(path.join(__dirname, '..', pathName), 'utf8');
const script = read('src/release-notice.js');
const key = 'zenginpon.releaseNotice.seenVersion';
function mount(values = new Map(), opt = {}) {
  let inView=opt.inView ?? true;
  const notice={ hidden:true, dataset:{ noticeVersion:opt.version ?? 'release-1' },
    getBoundingClientRect(){return {width:100,height:100,bottom:inView?150:1500,top:inView?50:1400,left:0,right:100}} };
  const dismiss={hidden:true,addEventListener(_type,fn){this.click=fn}};
  const makeLink = () => ({calls:0,focus(){this.calls++}});
  const homeLink=makeLink(), toolLink=makeLink();
  const makeSlot = () => ({appendChild(el){el.parentElement=this}});
  const homeSlot=makeSlot(), toolSlot=makeSlot();
  const location={hash:opt.hash ?? ''}, listeners={}, docListeners={};
  const window={location,innerWidth:375,innerHeight:812,
    addEventListener(type,fn){listeners[type]=fn},removeEventListener(type){delete listeners[type]}};
  const document={activeElement:opt.inputFocus ? {} : dismiss, visibilityState:opt.hiddenTab ? 'hidden' : 'visible',
    addEventListener(type,fn){docListeners[type]=fn},removeEventListener(type){delete docListeners[type]},
    getElementById(id){ return {releaseNotice:notice,releaseNoticeDismiss:dismiss,homeUpdatesLink:homeLink,toolUpdatesLink:toolLink,homeReleaseNoticeSlot:homeSlot,toolReleaseNoticeSlot:toolSlot}[id] } };
  Object.defineProperty(window,'localStorage',{get(){
    if(opt.blocked) throw Error('SecurityError');
    return {getItem(k){return values.get(k)},setItem(k,v){if(opt.readonly)throw Error('QuotaExceededError');values.set(k,v)}};
  }});
  vm.runInNewContext(script,{document,window});
  return {notice,dismiss,homeLink,toolLink,homeSlot,toolSlot,hash(value){location.hash=value;listeners.hashchange?.()},
    reveal(){inView=true; listeners.scroll?.()}, foreground(){document.visibilityState='visible';docListeners.visibilitychange?.()}};
}
test('first opening is recorded on visibility; reload does not repeat even without dismiss', () => {
  const values=new Map([['unrelated','keep']]);
  const page=mount(values);
  assert.equal(page.notice.hidden,false);
  assert.equal(page.dismiss.hidden,false);
  assert.equal(page.homeLink.calls,0);
  assert.equal(page.toolLink.calls,0);
  assert.deepEqual([...values], [['unrelated','keep'],[key,'release-1']]);
  assert.equal(mount(values).notice.hidden,true);
  page.dismiss.click();
  assert.equal(page.notice.hidden,true);
  assert.equal(page.homeLink.calls,1);
  assert.equal(page.toolLink.calls,0);
  assert.equal(mount(values,{version:'release-2'}).notice.hidden,false);
});
test('direct tool route uses one banner and an offscreen or background visit is not recorded', () => {
  const values=new Map(), page=mount(values,{hash:'#tool',inView:false,hiddenTab:true});
  assert.equal(page.notice.parentElement,page.toolSlot);
  assert.equal(values.size,0);
  page.reveal(); assert.equal(values.size,0);
  page.foreground(); assert.equal(values.get(key),'release-1');
  page.hash(''); assert.equal(page.notice.parentElement,page.homeSlot);
  assert.equal(page.homeLink.calls,0);
  assert.equal(page.toolLink.calls,0);
});
test('keyboard dismissal returns focus to history in the current slot', () => {
  for (const opt of [{hash:'#tool'}, { moved:true }]) {
    const page=mount(new Map(),opt);
    if (opt.moved) page.hash('#tool');
    page.dismiss.click();
    assert.equal(page.notice.hidden,true);
    assert.equal(page.homeLink.calls,0);
    assert.equal(page.toolLink.calls,1);
  }
  const page=mount(new Map(),{inputFocus:true});
  page.dismiss.click();
  assert.equal(page.homeLink.calls,0);
  assert.equal(page.toolLink.calls,0);
});
test('blocked storage falls back to history instead of repeating the banner', () => {
  for (const opt of [{ blocked:true }, { readonly:true }]) {
    const values=new Map(), page=mount(values,{...opt,inputFocus:true});
    assert.equal(page.notice.hidden,true);
    assert.equal(page.homeLink.calls,0);
    assert.equal(page.toolLink.calls,0);
    assert.equal(values.size,0);
    assert.equal(mount(values,opt).notice.hidden,true);
  }
});
test('notice is nonmodal, unsent and linked only to the two released entries', () => {
  const html=read('index.html'), updates=read('updates.html');
  const notice=html.match(/<aside id="releaseNotice"[\s\S]*?<\/aside>/)[0];
  assert.match(notice,/aria-label="お知らせ（全銀ポンの更新通知）"/);
  assert.match(notice,/button id="releaseNoticeDismiss".*?type="button".*?hidden/);
  assert.doesNotMatch(notice,/dialog|autofocus|aria-live/);
  const ids=[...notice.matchAll(/href="\/updates\.html#([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(ids,['2026-12-15-calendar','2026-12-15-bank-mergers']);
  for (const id of ids) assert.ok(updates.includes(`id="${id}"`));
  assert.match(html,/id="homeUpdatesLink"[^>]+href="\/updates\.html"/);
  assert.match(html,/id="toolUpdatesLink"[^>]+href="\/updates\.html"/);
  assert.doesNotMatch(script,/fetch\(|sendBeacon|setTimeout|setInterval/);
});
