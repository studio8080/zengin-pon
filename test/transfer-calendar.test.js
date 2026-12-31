'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calendarPlan, makeCalendar, displayJst } = require('../src/transfer-calendar');
const now = Date.parse('2026-12-15T00:00:00Z');
const defaults = { arrivalDate:'2026-12-28', deadlineDate:'2026-12-25', deadlineTime:'15:30', notify:true, amount:'1', unit:'days' };
const plan = (extra={}) => calendarPlan({...defaults,...extra}, now);
const uid = '12345678-abcd-4a23-8f00-123456789abc';
test('single neutral event with default one day alert and correct UTC deadline', () => {
 const p=plan(), out=makeCalendar(p,uid,now);
 assert.equal(icsLine(out,'DTSTART:'),'DTSTART:20261225T063000Z');
 assert.equal(icsLine(out,'TRIGGER:'),'TRIGGER:-PT24H');
 assert.equal(p.alarm,Date.parse('2026-12-24T06:30:00Z'));
 assert.match(displayJst(p.alarm), /2026年12月24日.*15:30/);
 assert.equal(out.match(/BEGIN:VEVENT/g).length,1);
 assert.match(out,/SUMMARY:振込期日の確認\r\n/);
 assert.doesNotMatch(out,/20261228|https?:|ATTENDEE|LOCATION|ORGANIZER|URL:/);
 assert.equal(out.split('\r\n').at(-1),'');
 assert.ok(out.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
});
test('hours option rolls back across the day and year in Japan',()=>{
 const p=plan({deadlineDate:'2027-01-01',arrivalDate:'2027-01-05',deadlineTime:'01:30',unit:'hours',amount:'2'});
 assert.equal(p.deadline,Date.parse('2026-12-31T16:30:00Z'));
 assert.match(displayJst(p.alarm), /2026年12月31日.*23:30/);
 assert.equal(icsLine(makeCalendar(p,uid,now),'TRIGGER:'),'TRIGGER:-PT2H');
});
test('no reminder exports without VALARM and ignores obsolete lead',()=>{
 assert.doesNotMatch(makeCalendar(plan({notify:false,amount:'0'}),uid,now),/VALARM|TRIGGER/);
});
test('deadline may match receipt date but may not follow it',()=>{
 assert.ok(plan({arrivalDate:defaults.deadlineDate}).deadline);
 assert.equal(plan({deadlineDate:'2026-12-29'}).field,'deadlineDate');
});
test('validation rejects impossible dates and time',()=>{
 assert.equal(plan({arrivalDate:'2026-02-29'}).field,'arrivalDate');
 assert.equal(plan({deadlineTime:'24:01'}).field,'deadlineTime');
 assert.equal(plan({deadlineDate:'2026-12-14'}).field,'deadlineTime');
});
test('rejects invalid lead, unsupported unit, and expired alert',()=>{
 for(const [amount,unit] of [['0','days'],['-1','hours'],['1.5','hours'],['31','days'],['721','hours'],['1','weeks'],['','hours']]) assert.equal(plan({amount,unit}).field,'amount');
 assert.equal(plan({deadlineDate:'2026-12-15',deadlineTime:'09:30',amount:'1',unit:'hours'}).field,'amount');
 const extended=plan({deadlineDate:'2027-02-01',arrivalDate:'2027-02-03',amount:'720',unit:'hours'});
 assert.equal(extended.leadHours,720);
});
test('Saturday notice instructs verification but is not a bank cutoff',()=>{
 const p=plan({deadlineDate:'2026-12-26'});
 assert.equal(p.weekend,true); assert.ok(p.deadline);
});
function icsLine(s,k){ return s.split('\r\n').find(l=>l.startsWith(k)); }
