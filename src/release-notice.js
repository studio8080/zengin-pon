/* Nonmodal release notice. The only persistent value is a version string. */
(function () {
  const notice = document.getElementById('releaseNotice');
  const dismiss = document.getElementById('releaseNoticeDismiss');
  if (!notice || !dismiss || !notice.dataset.noticeVersion) return;
  const key = 'zenginpon.releaseNotice.seenVersion';
  const version = notice.dataset.noticeVersion;
  let storage;
  try {
    storage = window.localStorage;
    if (storage.getItem(key) === version) return;
  } catch (_) { return; } // The permanent links remain usable.

  const homeSlot = document.getElementById('homeReleaseNoticeSlot');
  const toolSlot = document.getElementById('toolReleaseNoticeSlot');
  let observer, watching = true;
  function stopWatching() {
    watching = false;
    observer?.disconnect();
    window.removeEventListener('scroll', recordIfVisible);
    window.removeEventListener('resize', recordIfVisible);
    document.removeEventListener('visibilitychange', recordIfVisible);
  }
  function recordIfVisible() {
    if (!watching || notice.hidden || document.visibilityState === 'hidden') return;
    const r = notice.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= window.innerHeight
      || r.right <= 0 || r.left >= window.innerWidth) return;
    try { storage.setItem(key, version); }
    catch (_) { notice.hidden = true; } // No recurring notification if storage can't be written.
    stopWatching();
  }
  function placeNotice() {
    const target = window.location.hash === '#tool' ? toolSlot : homeSlot;
    if (target && notice.parentElement !== target) target.appendChild(notice);
    recordIfVisible();
  }

  placeNotice(); // Move the one shared banner before revealing it.
  window.addEventListener('hashchange', placeNotice);
  dismiss.addEventListener('click', () => {
    const focusWasOnDismiss = document.activeElement === dismiss;
    recordIfVisible();
    notice.hidden = true;
    stopWatching();
    if (focusWasOnDismiss) {
      const historyLinkId = notice.parentElement === toolSlot ? 'toolUpdatesLink' : 'homeUpdatesLink';
      document.getElementById(historyLinkId)?.focus({ preventScroll: true });
    }
  });
  dismiss.hidden = false;
  notice.hidden = false;
  if ('IntersectionObserver' in window) {
    observer = new window.IntersectionObserver(recordIfVisible);
    observer.observe(notice);
  }
  window.addEventListener('scroll', recordIfVisible, { passive:true });
  window.addEventListener('resize', recordIfVisible);
  document.addEventListener('visibilitychange', recordIfVisible);
  recordIfVisible();
})();
