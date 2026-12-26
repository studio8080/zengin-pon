'use strict';
(function (root) {
  const key = 'zenginpon.transferPlans.v1';
  const statuses = Object.freeze(['pending', 'submitted', 'received']);
  function datetime(value) {
    if (typeof value !== 'string' || !/^[2-9]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw Error('Invalid JST date/time');
    const date = new Date(value + ':00Z');
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 16) !== value) throw Error('Invalid JST date/time');
    return value;
  }
  function plan({ deadline, receipt, leadHours, status = 'pending', draft = false }) {
    if (draft !== false) throw Error('Unreviewed draft');
    deadline = datetime(deadline); receipt = datetime(receipt);
    if (deadline > receipt) throw Error('Deadline after expected receipt');
    if (!Number.isInteger(leadHours) || leadHours < 0 || leadHours > 744) throw Error('Invalid alert lead');
    if (!statuses.includes(status)) throw Error('Invalid status');
    return { deadline, receipt, leadHours, status };
  }
  function previousMonth(month) {
    if (typeof month !== 'string' || !/^[2-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) throw Error('Invalid target month');
    const date = new Date(month + '-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth()-1);
    return date.toISOString().slice(0, 7);
  }
  function duplicatePrevious(plans, targetMonth) {
    const previous = previousMonth(targetMonth);
    return plans.map(plan).filter(p => p.receipt.startsWith(previous + '-')).map(p => ({
      sourceDeadline: p.deadline, sourceReceipt: p.receipt,
      deadline: '', receipt: '', leadHours: p.leadHours, status: 'pending', targetMonth, draft: true,
    }));
  }
  function confirmDraft(draft, { deadline, receipt, reviewed } = {}) {
    if (draft.draft !== true || reviewed !== true || typeof receipt !== 'string' || !receipt.startsWith(draft.targetMonth + '-')) throw Error('Review target dates, bank hours and holidays');
    previousMonth(draft.targetMonth);
    return plan({ deadline, receipt, leadHours: draft.leadHours });
  }
  function sorted(plans) {
    return plans.map(plan).sort((a,b) => a.deadline.localeCompare(b.deadline) || a.receipt.localeCompare(b.receipt));
  }
  function decode(raw) {
    const values = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(values)) throw Error('Invalid plan storage');
    return sorted(values);
  }
  function load(storage) { return decode(storage.getItem(key)); }
  const storeName = 'plans';
  function openStore(indexeddb) {
    return new Promise((resolve, reject) => {
      if (!indexeddb || typeof indexeddb.open !== 'function') { reject(Error('Storage unavailable')); return; }
      const request = indexeddb.open('zenginpon-transfer-plans-v1', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(storeName)) request.result.createObjectStore(storeName);
      };
      request.onerror = () => reject(Error('Storage unavailable'));
      request.onblocked = () => reject(Error('Storage unavailable'));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(Object.freeze({
          read: () => transaction(db, 'readonly'),
          commit: (expected, next, clear = false) => {
            const nextRaw = clear ? null : JSON.stringify(sorted(next));
            return transaction(db, 'readwrite', expected, nextRaw);
          },
        }));
      };
    });
  }
  function transaction(db, mode, expected, nextRaw) {
    return new Promise((resolve, reject) => {
      const txn = db.transaction(storeName, mode);
      const store = txn.objectStore(storeName);
      let result;
      txn.oncomplete = () => resolve(result);
      txn.onabort = () => reject(Error('Storage write aborted'));
      const get = store.get(key);
      get.onsuccess = () => {
        const actual = get.result === undefined ? null : get.result;
        if (mode === 'readonly') { result = actual; return; }
        // The read and write run in the same cross-tab readwrite transaction.
        if (actual !== expected) { result = { ok: false, reason: 'stale', raw: actual }; return; }
        if (nextRaw !== actual) {
          if (nextRaw === null) store.delete(key);
          else store.put(nextRaw, key);
        }
        result = { ok: true, raw: nextRaw };
      };
    });
  }
  const api = Object.freeze({ key, statuses, plan, sorted, load, decode, openStore, duplicatePrevious, confirmDraft });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TransferPlans = api;
})(globalThis);
