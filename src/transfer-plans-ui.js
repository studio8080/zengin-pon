'use strict';
(() => {
  const p = window.TransferPlans;
  const by = id => document.getElementById(id);
  const listing = by('plans-list'), drafts = by('plans-drafts');
  const feedback = message => { by('plans-feedback').textContent = message; };
  const statuses = { pending:'未手続き', submitted:'手続き済み', received:'着金確認済み' };
  const showDate = date => date.replace('T', ' ');
  let storage, plans = [];
  function node(tag, message) {
    const el = document.createElement(tag);
    if (message) el.textContent = message;
    return el;
  }
  function button(label, action) {
    const el = node('button',label); el.type = 'button'; el.addEventListener('click', action); return el;
  }
  function render() {
    listing.replaceChildren();
    if (!plans.length) listing.append(node('li','保存した予定はありません。'));
    plans.forEach((plan, i) => {
      const overdue = plan.status === 'pending' && Date.parse(plan.deadline + ':00+09:00') < Date.now();
      const li = node('li');
      const date = node('p','振込手続き期限：' + showDate(plan.deadline) + ' ／ 入金予定：' + showDate(plan.receipt) + ' ／ アラームの早さの控え：' + plan.leadHours + '時間前');
      if (overdue) date.append(' ／ ',node('strong','手続き期限を経過'));
      const field = node('label','手入力の状態 ');
      const select = node('select');
      for (const state of p.statuses) {
        const option = node('option',statuses[state]); option.value = state; option.selected = state === plan.status;
        select.append(option);
      }
      select.addEventListener('change', () => {
        if (!write(plans.map((entry, index) => index === i ? {...entry,status:select.value} : entry))) select.value=plan.status;
      });
      field.append(select);
      li.append(date,field,button('この予定を消す', () => {
        if (window.confirm('この端末だけで、この振込予定を消しますか？')) write(plans.filter((_, index) => index !== i));
      }));
      listing.append(li);
    });
  }
  function write(next) {
    try {
      p.save(storage,next);
      plans = p.sorted(next);
      render();
      feedback('この端末で保存しました。');
      return true;
    } catch {
      feedback('保存できませんでした。ブラウザーの保存設定と空き容量を確認してください。');
      return false;
    }
  }
  function showDraft(draft) {
    const box = node('fieldset');
    box.append(node('legend','前月分の下書き：' + draft.targetMonth));
    box.append(node('p','前月の目安：手続き期限 ' + showDate(draft.sourceDeadline) + ' ／ 入金予定 ' + showDate(draft.sourceReceipt) + '。新しい日時は自動で設定しません。'));
    const newField = (label, type) => {
      const wrapper = node('label',label + ' ');
      const value = node('input'); value.type = type; value.required = true;
      wrapper.append(value); box.append(wrapper); return value;
    };
    const deadline = newField('新しい振込手続き期限','datetime-local');
    const receipt = newField('新しい入金予定日・時刻','datetime-local');
    const review = newField('対象の日時・銀行の受付時間・休日を確認した','checkbox');
    box.append(button('確認して予定を保存', () => {
      if (!deadline.reportValidity() || !receipt.reportValidity() || !review.reportValidity()) return;
      try {
        const plan = p.confirmDraft(draft,{deadline:deadline.value,receipt:receipt.value,reviewed:review.checked});
        if (write([...plans,plan])) box.remove();
      } catch {
        feedback('入金予定は複製先の月にし、振込手続き期限が後にならないよう確認してください。');
      }
    }), button('下書きを破棄', () => box.remove()));
    drafts.append(box);
  }
  try { storage = window.localStorage; plans = p.load(storage); render(); }
  catch {
    by('plans-write').disabled = true;
    by('plans-clear').disabled = !storage;
    feedback('この端末の予定を読み込めません。保存設定を確認してください。保存内容を消す場合は下の消去ボタンを使えます。');
  }
  by('plans-add').addEventListener('click', () => {
    const deadline=by('plans-deadline'),receipt=by('plans-receipt'),lead=by('plans-lead');
    if (!deadline.reportValidity() || !receipt.reportValidity() || !lead.reportValidity()) return;
    try {
      if (write([...plans,p.plan({deadline:deadline.value,receipt:receipt.value,leadHours:lead.valueAsNumber})])) {
        deadline.value=''; receipt.value='';
      }
    } catch { feedback('手続き期限・入金予定の日時とアラームの早さを確認してください。'); }
  });
  by('plans-copy').addEventListener('click', () => {
    const month=by('plans-month');
    if (!month.reportValidity()) return;
    if (drafts.childElementCount) { feedback('表示中の下書きを保存するか破棄してから、次を複製してください。'); return; }
    try {
      const copies = p.duplicatePrevious(plans,month.value);
      copies.forEach(showDraft);
      feedback(copies.length ? '下書きはまだ保存されていません。新しい日時を入力してください。' : '指定月の前月に入金予定がある保存済みの予定はありません。');
    } catch { feedback('複製先の入金予定月を確認してください。'); }
  });
  by('plans-clear').addEventListener('click', () => {
    if (!window.confirm('このブラウザーに保存した振込予定と表示中の下書きだけをすべて消しますか？')) return;
    try {
      storage.removeItem(p.key);
      plans=[]; drafts.replaceChildren(); render(); by('plans-write').disabled=false;
      feedback('この端末の振込予定を消しました。');
    } catch { feedback('消去できませんでした。ブラウザーの保存設定を確認してください。'); }
  });
})();
