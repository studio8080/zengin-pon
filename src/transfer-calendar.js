'use strict';

const JST = 9 * 3600000;
const DAY = 86400000;
const TITLE = '振込期日の確認';

function isoDay(value) {
  if (!/^[2-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

function calendarPlan({ arrivalDate, deadlineDate, deadlineTime, notify, amount, unit }, now = Date.now()) {
  const arrival = isoDay(arrivalDate), deadlineDay = isoDay(deadlineDate);
  const issue = (field, error) => ({ field, error });
  if (arrival === null) return issue('arrivalDate', '相手先への入金予定日を入力してください。');
  if (deadlineDay === null) return issue('deadlineDate', '振込手続き期限の日付を入力してください。');
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(deadlineTime)) return issue('deadlineTime', '振込手続き期限の時刻を入力してください。');
  if (deadlineDay > arrival) return issue('deadlineDate', '振込手続き期限は入金予定日と同じ日か、それより前にしてください。');
  const [hour, minute] = deadlineTime.split(':').map(Number);
  const deadline = deadlineDay + (hour * 60 + minute) * 60000 - JST;
  if (deadline <= now) return issue('deadlineTime', '振込手続き期限には未来の日時（日本時間）を入力してください。');
  const weekend = [arrival, deadlineDay].some(day => [0, 6].includes(new Date(day).getUTCDay()));
  if (!notify) return { deadline, alarm: null, leadHours: null, weekend };
  const lead = Number(amount), limit = unit === 'days' ? 30 : 720;
  if (!['days', 'hours'].includes(unit) || !/^\d+$/.test(String(amount)) || !Number.isInteger(lead) || lead < 1 || lead > limit) {
    return issue('amount', '通知は1〜30日前、または1〜720時間前の整数を入力してください。');
  }
  const leadHours = lead * (unit === 'days' ? DAY / 3600000 : 1);
  const alarm = deadline - leadHours * 3600000;
  if (alarm <= now) return issue('amount', 'その通知時刻は過ぎています。通知を遅らせるか、通知なしにしてください。');
  return { deadline, alarm, leadHours, weekend };
}

function icsStamp(ms) {
  return new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
}

function makeCalendar(plan, uid, now = Date.now()) {
  if (!/^[0-9a-f-]{36}$/i.test(uid) || !Number.isFinite(plan.deadline)) throw new TypeError('Invalid iCalendar input');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Zengin Pon//Transfer Deadline//JA', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', 'UID:' + uid + '@zenginpon.kokokikaku.com', 'DTSTAMP:' + icsStamp(now),
    'DTSTART:' + icsStamp(plan.deadline), 'DURATION:PT15M', 'TRANSP:TRANSPARENT', 'SUMMARY:' + TITLE,
    ...(plan.leadHours === null ? [] : ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + TITLE,
      'TRIGGER:-PT' + plan.leadHours + 'H', 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

function displayJst(ms) {
  return new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'long',
    timeStyle: 'short', hourCycle: 'h23' }).format(ms) + '（日本時間）';
}

if (typeof module !== 'undefined') module.exports = { calendarPlan, makeCalendar, displayJst };
if (typeof document !== 'undefined') {
  const form = document.getElementById('transferCalendar');
  if (form) {
    const get = name => form.elements.namedItem(name);
    const preview = document.getElementById('calendarPreview');
    const status = document.getElementById('calendarStatus');
    const submit = document.getElementById('calendarDownload');
    let latestBlobUrl = null;
    function update(showError = false) {
      const notify = get('notify').checked;
      get('amount').disabled = get('unit').disabled = !notify;
      const plan = calendarPlan({ arrivalDate: get('arrivalDate').value, deadlineDate: get('deadlineDate').value,
        deadlineTime: get('deadlineTime').value, notify, amount: get('amount').value, unit: get('unit').value });
      const enteredDates = Boolean(get('arrivalDate').value && get('deadlineDate').value && get('deadlineTime').value);
      const error = Boolean(plan.error) && (showError || enteredDates);
      status.textContent = error ? plan.error : '';
      for (const field of ['arrivalDate', 'deadlineDate', 'deadlineTime', 'amount']) {
        get(field).setAttribute('aria-invalid', String(error && plan.field === field));
      }
      submit.disabled = Boolean(plan.error);
      if (plan.error) {
        preview.textContent = '入力後に、登録する期限と通知時刻を確認できます。';
        if (showError) get(plan.field).focus();
        return null;
      }
      preview.textContent = '振込手続き期限: ' + displayJst(plan.deadline) + '。' +
        (plan.alarm === null ? '通知なし。' : '通知予定: ' + displayJst(plan.alarm) + '。') +
        (plan.weekend ? ' 土日を含みます。金融機関の取扱日と締切を確認してください。' : '');
      return plan;
    }
    get('unit').addEventListener('change', () => { get('amount').max = get('unit').value === 'days' ? '30' : '720'; });
    form.addEventListener('input', () => update());
    form.addEventListener('change', () => update());
    form.addEventListener('submit', event => {
      event.preventDefault();
      const plan = update(true);
      if (!plan) return;
      const anchor = document.createElement('a');
      if (latestBlobUrl) URL.revokeObjectURL(latestBlobUrl);
      latestBlobUrl = URL.createObjectURL(new Blob([makeCalendar(plan, crypto.randomUUID())], { type: 'text/calendar;charset=utf-8' }));
      anchor.href = latestBlobUrl;
      anchor.download = 'zengin-pon-transfer-deadline.ics';
      form.appendChild(anchor);
      anchor.click();
      anchor.remove();
      status.textContent = 'カレンダーファイルを作成しました。取り込んだ後、予定と通知時刻を確認してください。';
    });
    window.addEventListener('pagehide', () => { if (latestBlobUrl) URL.revokeObjectURL(latestBlobUrl); });
    update();
  }
}
