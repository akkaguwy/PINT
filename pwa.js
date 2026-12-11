/* PINT updates: detect newer deployments even in a Home Screen web app. */
(() => {
  'use strict';

  const localVersion = document.querySelector('meta[name="pint-version"]').content;
  const title = document.getElementById('pint-update-title');
  const notice = document.getElementById('pint-update-notice');
  const updateButton = document.getElementById('pint-update-now');
  const dismissButton = document.getElementById('pint-update-later');
  const message = document.getElementById('pint-update-message');
  let latestVersion = null;
  let dismissed = false;
  let lastCheck = 0;
  let pendingCheck = null;

  function isNewer(version, current) {
    const a = version.split('.').map(Number);
    const b = current.split('.').map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const left = a[i] || 0, right = b[i] || 0;
      if (left !== right) return left > right;
    }
    return false;
  }

  let confirmationTimer;
  function confirmUpdate() {
    const url = new URL(location.href);
    const requested = url.searchParams.get('v');
    if (!url.searchParams.has('updated') || !requested || !/^\d+(?:\.\d+)*$/.test(requested)) return;
    if (isNewer(requested, localVersion)) {
      showUpdate(requested);
      return;
    }
    url.searchParams.delete('updated');
    history.replaceState(history.state, '', url.href);
    title.textContent = 'You’re on the latest version';
    message.textContent = 'PINT v' + localVersion;
    updateButton.hidden = true;
    notice.hidden = false;
    confirmationTimer = window.setTimeout(() => { notice.hidden = true; }, 3000);
  }

  function showUpdate(version) {
    if (!notice || dismissed || !isNewer(version, localVersion)) return;
    window.clearTimeout(confirmationTimer);
    title.textContent = 'A new PINT is ready';
    updateButton.hidden = false;
    latestVersion = version;
    if (message) message.textContent = 'PINT v' + version + ' is ready. Refresh to see the latest features.';
    notice.hidden = false;
  }

  // Fetch the CURRENT published release directly, not the version of this installed app.
  async function fetchPublishedVersion() {
    if (!navigator.onLine) return null;
    try {
      const url = new URL('./sw.js', document.baseURI);
      url.searchParams.set('pint_check', String(Date.now()));
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return null;
      const source = await res.text();
      const found = source.match(/CACHE_NAME\s*=\s*['"]pint-offline-v(\d+(?:\.\d+)*)['"]/);
      return found?.[1] || null;
    } catch (_) {
      return null;
    }
  }

  // Also used by the Share button. An offline sender falls back to their local version.
  window.PintUpdates = {
    getPublishedVersion: async () => {
      const published = await fetchPublishedVersion();
      if (published && isNewer(published, localVersion)) showUpdate(published);
      return published || localVersion;
    }
  };

  async function checkLatest(force = false) {
    if (!navigator.onLine) return;
    if (!force && Date.now() - lastCheck < 120000) return;
    if (pendingCheck) return pendingCheck;
    lastCheck = Date.now();
    pendingCheck = (async () => {
      try {
        const published = await fetchPublishedVersion();
        if (published) showUpdate(published);
      } finally {
        pendingCheck = null;
      }
    })();
    return pendingCheck;
  }

  async function refreshToLatest() {
    if (!latestVersion) return;
    updateButton.disabled = true;
    if (message) message.textContent = 'Opening the latest PINT…';
    try {
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration('./');
        if (registration) await registration.update().catch(() => {});
      }
    } finally {
      // Keep destination and screen. Force a fresh HTML request without losing local data.
      const url = new URL(location.href);
      url.searchParams.set('v', latestVersion);
      url.searchParams.set('updated', Date.now().toString(36));
      location.replace(url.href);
    }
  }

  confirmUpdate();
  updateButton?.addEventListener('click', refreshToLatest);
  dismissButton?.addEventListener('click', () => {
    dismissed = true;
    if (notice) notice.hidden = true;
  });

  window.addEventListener('load', () => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js', {
        scope: './',
        updateViaCache: 'none'
      }).then(reg => reg.update()).catch(err => {
        console.info('Offline support unavailable:', err.message);
      });
    }
    // Check again after initial startup to account for browser and SW activation delays.
    checkLatest(true);
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkLatest(true);
  });
  window.addEventListener('pageshow', () => checkLatest(true));
  window.addEventListener('online', () => checkLatest(true));
  window.setInterval(() => {
    if (!document.hidden) checkLatest();
  }, 300000);
})();
