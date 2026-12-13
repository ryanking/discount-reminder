import { DEFAULT_SHEET_ID } from './lib/config.js';
import { makeId } from './lib/sheet.js';
import { parseDomains, todayIso } from './lib/match.js';

const $ = (id) => document.getElementById(id);

async function showStatus() {
  const { cache } = await chrome.storage.local.get('cache');
  const s = $('conn-status');
  if (!cache?.fetchedAt) s.textContent = 'Not connected yet.';
  else if (cache.error) s.textContent = `Last refresh failed: ${cache.error}`;
  else s.textContent = `${cache.entries.length} rows, updated ${new Date(cache.fetchedAt).toLocaleString()}`;
  const opts = (values) => values.map((v) => Object.assign(document.createElement('option'), { value: v }));
  $('sources').replaceChildren(...opts((cache?.sources || []).map((x) => x.source)));
  // Names already used in the sheet's `for` columns.
  const names = [...new Set([...(cache?.entries || []), ...(cache?.sources || [])]
    .map((r) => String(r.for || '').trim().toLowerCase())
    .filter((f) => f && f !== 'shared'))].sort();
  $('people').replaceChildren(...opts(names));
  $('people-for').replaceChildren(...opts(['shared', ...names]));
}

async function init() {
  const s = await chrome.storage.sync.get({ sheetId: DEFAULT_SHEET_ID, person: '' });
  $('sheetId').value = s.sheetId || DEFAULT_SHEET_ID;
  $('person').value = s.person || '';
  $('f-for').value = 'shared';
  const setLink = () => {
    const id = $('sheetId').value.trim();
    $('sheet-link').hidden = !id;
    $('sheet-link').href = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit`;
  };
  setLink();

  $('person').addEventListener('change', () =>
    chrome.storage.sync.set({ person: $('person').value.trim().toLowerCase() }));
  $('sheetId').addEventListener('change', () => {
    // Accept a pasted sheet URL as well as a bare ID.
    const raw = $('sheetId').value.trim();
    const id = (raw.match(/\/spreadsheets\/d\/([\w-]+)/) || [])[1] || raw;
    $('sheetId').value = id || DEFAULT_SHEET_ID;
    chrome.storage.sync.set({ sheetId: id || DEFAULT_SHEET_ID });
    setLink();
  });
  $('create-sheet').addEventListener('click', async () => {
    $('create-status').textContent = 'Creating…';
    const res = await chrome.runtime.sendMessage({ type: 'createSheet', title: 'Discounts' });
    if (!res?.ok) { $('create-status').textContent = `Failed: ${res?.error || 'unknown error'}`; return; }
    $('sheetId').value = res.sheetId;
    setLink();
    $('create-status').textContent = 'Created "Discounts" in your Google Drive. Share it with anyone else who should use it.';
  });

  $('signin').addEventListener('click', async () => {
    $('conn-status').textContent = 'Signing in…';
    const res = await chrome.runtime.sendMessage({ type: 'refresh', interactive: true });
    if (!res?.ok) $('conn-status').textContent = `Failed: ${res?.error || 'unknown error'}`;
    else showStatus();
  });
  $('signout').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'signOut' });
    $('conn-status').textContent = 'Signed out of this extension.';
  });

  $('add').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const person = $('person').value.trim();
    const v = (id) => $(id).value.trim();
    const entry = {
      id: makeId(v('f-source'), v('f-brand')),
      source: v('f-source'),
      brand: v('f-brand'),
      domains: parseDomains(v('f-domains')).join(', '),
      kind: v('f-kind'),
      code: v('f-code'),
      discount: v('f-discount'),
      howTo: v('f-howTo'),
      url: v('f-url'),
      expires: v('f-expires'),
      for: v('f-for').toLowerCase() || 'shared',
      wanted: 'FALSE',
      notes: v('f-notes'),
      addedBy: person ? `${person[0].toUpperCase()}${person.slice(1)} via extension` : 'extension',
      addedOn: todayIso(),
      status: 'active',
    };
    $('add-status').textContent = 'Adding…';
    const res = await chrome.runtime.sendMessage({ type: 'append', entry });
    if (res?.ok) {
      $('add-status').textContent = `Added ${entry.brand}.`;
      $('add').reset();
      $('f-for').value = 'shared';
    } else {
      $('add-status').textContent = `Failed: ${res?.error || 'unknown error'}`;
    }
  });

  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.cache) showStatus(); });
  showStatus();
}

init();
