import { DEFAULT_SHEET_ID, REFRESH_MINUTES } from './lib/config.js';
import { matchEntries, hostnameFromUrl, todayIso } from './lib/match.js';
import { fetchSheet, appendEntry, setStatus, createSheet, SheetError } from './lib/sheet.js';

// ---------- settings and cache ----------

async function getSettings() {
  const s = await chrome.storage.sync.get({ sheetId: DEFAULT_SHEET_ID, person: '' });
  return { sheetId: s.sheetId || DEFAULT_SHEET_ID, person: s.person || '' };
}

async function getCache() {
  const { cache } = await chrome.storage.local.get('cache');
  return cache || { entries: [], sources: [], meta: {}, headers: null, fetchedAt: null, error: null };
}

// ---------- auth ----------

function getToken(interactive) {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, (result) => {
      const err = chrome.runtime.lastError;
      if (err || !result) return reject(new Error(err?.message || 'Not signed in'));
      resolve(typeof result === 'string' ? result : result.token);
    });
  });
}

// Runs fn(token); on a 401 drops the cached token and tries once more.
async function withToken(interactive, fn) {
  let token = await getToken(interactive);
  try {
    return await fn(token);
  } catch (e) {
    if (e instanceof SheetError && e.status === 401) {
      await chrome.identity.removeCachedAuthToken({ token });
      token = await getToken(interactive);
      return fn(token);
    }
    throw e;
  }
}

// ---------- refresh ----------

let inFlight = null;

async function refresh(interactive = false) {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const { sheetId } = await getSettings();
    const prev = await getCache();
    if (!sheetId) {
      await chrome.storage.local.set({ cache: { ...prev, error: 'No sheet set. Open Options to pick or create one.' } });
      return { ok: false, error: 'No sheet set' };
    }
    try {
      const data = await withToken(interactive, (t) => fetchSheet(t, sheetId));
      await chrome.storage.local.set({
        cache: { ...data, fetchedAt: new Date().toISOString(), error: null },
      });
      return { ok: true, count: data.entries.length };
    } catch (e) {
      // Keep the last good data so the badge still works offline.
      await chrome.storage.local.set({ cache: { ...prev, error: e.message } });
      return { ok: false, error: e.message };
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

// ---------- badge ----------

async function updateBadge(tabId, url) {
  const host = hostnameFromUrl(url);
  const [{ person }, cache] = await Promise.all([getSettings(), getCache()]);
  const n = host ? matchEntries(host, cache.entries, { person, today: todayIso() }).length : 0;
  await chrome.action.setBadgeText({ tabId, text: n ? String(n) : '' });
  if (n) await chrome.action.setBadgeBackgroundColor({ tabId, color: '#0F7B4A' });
  await chrome.action.setTitle({
    tabId,
    title: n ? `Discount Reminder: ${n} discount${n > 1 ? 's' : ''} on this site` : 'Discount Reminder',
  });
}

async function updateAllBadges() {
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((t) => (t.id != null ? updateBadge(t.id, t.url).catch(() => {}) : null)));
}

// ---------- events ----------

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('refresh', { periodInMinutes: REFRESH_MINUTES });
  refresh(false).then(updateAllBadges);
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create('refresh', { periodInMinutes: REFRESH_MINUTES });
  refresh(false).then(updateAllBadges);
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'refresh') refresh(false);
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url || info.status === 'complete') updateBadge(tabId, tab.url).catch(() => {});
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab) updateBadge(tabId, tab.url).catch(() => {});
});

chrome.storage.onChanged.addListener((changes, area) => {
  if ((area === 'local' && changes.cache) || (area === 'sync' && changes.person)) updateAllBadges();
  if (area === 'sync' && changes.sheetId) refresh(false);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === 'refresh') return sendResponse(await refresh(Boolean(msg.interactive)));
      if (msg.type === 'markUsed') {
        const { sheetId } = await getSettings();
        await withToken(false, (t) => setStatus(t, sheetId, msg.id, 'used'));
        return sendResponse(await refresh(false));
      }
      if (msg.type === 'append') {
        const { sheetId } = await getSettings();
        const cache = await getCache();
        await withToken(true, (t) => appendEntry(t, sheetId, msg.entry, cache.headers || undefined));
        return sendResponse(await refresh(false));
      }
      if (msg.type === 'createSheet') {
        const sheetId = await withToken(true, (t) => createSheet(t, msg.title || 'Discounts'));
        await chrome.storage.sync.set({ sheetId });
        return sendResponse({ ok: true, sheetId });
      }
      if (msg.type === 'signOut') {
        const token = await getToken(false).catch(() => null);
        if (token) await chrome.identity.removeCachedAuthToken({ token });
        return sendResponse({ ok: true });
      }
      sendResponse({ ok: false, error: 'unknown message' });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
  })();
  return true; // async response
});
