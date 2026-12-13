import { DEFAULT_SHEET_ID } from './lib/config.js';
import {
  matchEntries, hostnameFromUrl, normalizeHost, isVisible, isForPerson, todayIso, isSafeLink,
} from './lib/match.js';

// Everything from the sheet is rendered with textContent: rows can be written by agents from emails.

const $ = (id) => document.getElementById(id);
const state = { host: '', person: '', sheetId: DEFAULT_SHEET_ID, cache: null, query: '' };

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

function link(url, label) {
  if (!isSafeLink(url)) return null;
  return el('a', { href: url, target: '_blank', rel: 'noopener', text: label });
}

const KIND_LABEL = {
  code: 'code', link: 'use link', login: 'sign in', card: 'show card', request: 'request code',
};

// "sam" -> "Sam's"; nothing for shared rows.
function ownerTag(f) {
  const name = String(f || '').trim();
  if (!name || name.toLowerCase() === 'shared') return '';
  return `${name[0].toUpperCase()}${name.slice(1)}'s`;
}

function card(entry, { hit }) {
  const title = el('div', { class: 'title' },
    el('span', { class: 'brand', text: entry.brand || entry.id }),
    el('span', { class: 'src', text: entry.source || '' }),
    entry.kind ? el('span', { class: 'tag', text: KIND_LABEL[entry.kind] || entry.kind }) : null,
    ownerTag(entry.for) ? el('span', { class: 'tag', text: ownerTag(entry.for) }) : null);

  const body = el('div', { class: 'card' + (hit ? ' hit' : '') }, title);
  if (entry.discount) body.append(el('div', { text: entry.discount }));

  if (entry.code) {
    const copyBtn = el('button', { class: 'primary', text: 'Copy' });
    copyBtn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(entry.code);
      copyBtn.textContent = 'Copied';
      setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
    });
    body.append(el('div', { class: 'code-row' }, el('span', { class: 'code', text: entry.code }), copyBtn));
  }
  if (entry.howTo) body.append(el('div', { class: 'small muted', text: entry.howTo }));
  if (entry.notes) body.append(el('div', { class: 'small muted', text: entry.notes }));
  if (entry.expires) body.append(el('div', { class: 'small muted', text: `Expires ${entry.expires}` }));

  const actions = el('div', { class: 'actions' });
  const l = link(entry.url, entry.kind === 'code' ? 'Get a new code' : 'Open');
  if (l) actions.append(l);
  if (entry.code) {
    const used = el('a', { href: '#', text: 'Mark used' });
    used.addEventListener('click', async (ev) => {
      ev.preventDefault();
      used.textContent = 'Saving…';
      const res = await chrome.runtime.sendMessage({ type: 'markUsed', id: entry.id });
      used.textContent = res?.ok ? 'Marked used' : `Failed: ${res?.error || ''}`;
    });
    actions.append(used);
  }
  if (actions.childNodes.length) body.append(actions);
  return body;
}

function render() {
  const cache = state.cache || { entries: [], sources: [] };
  const today = todayIso();
  const opts = { person: state.person, today };

  // Notices: not set up, errors, sources that need a sign-in.
  const notices = $('notices');
  notices.replaceChildren();
  if (!cache.fetchedAt) {
    notices.append(el('div', { class: 'note' },
      'Not connected to the sheet yet. ',
      el('a', { href: '#', text: 'Sign in with Google', onclick: (e) => { e.preventDefault(); doRefresh(true); } })));
  } else if (cache.error) {
    notices.append(el('div', { class: 'note', text: `Last refresh failed (${cache.error}). Showing saved data.` }));
  }
  for (const s of cache.sources || []) {
    if (!isForPerson(s, state.person)) continue;
    if (String(s.loginStatus || '').toLowerCase() === 'needs sign-in') {
      const n = el('div', { class: 'note' }, `${s.source} needs a sign-in in Chrome so agents can read its perks. `);
      const l = link(s.portalUrl, 'Sign in');
      if (l) n.append(l);
      notices.append(n);
    }
  }

  // On this site.
  const hits = state.host ? matchEntries(state.host, cache.entries, opts) : [];
  $('here-heading').textContent = state.host ? `On ${normalizeHost(state.host)}` : 'On this site';
  const here = $('here');
  here.replaceChildren();
  if (hits.length) hits.forEach((e) => here.append(card(e, { hit: true })));
  else here.append(el('div', { class: 'muted small', text: 'No discounts for this site.' }));

  // Everything, grouped by source, filtered by search.
  const q = state.query.trim().toLowerCase();
  const visible = cache.entries.filter((e) => isVisible(e, opts)).filter((e) => !q ||
    [e.brand, e.source, e.domains, e.discount, e.notes].some((v) => String(v || '').toLowerCase().includes(q)));
  const groups = new Map();
  for (const e of visible) {
    const k = e.source || 'Other';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const sourceInfo = new Map((cache.sources || []).map((s) => [s.source, s]));
  const all = $('all');
  all.replaceChildren();
  for (const [source, entries] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    const det = el('details', q ? { open: '' } : {});
    det.append(el('summary', { text: `${source} (${entries.length})` }));
    const info = sourceInfo.get(source);
    if (info && (info.membershipStatus || info.renewsOrExpires)) {
      det.append(el('div', { class: 'status-line',
        text: [info.membershipStatus, info.renewsOrExpires].filter(Boolean).join(' · ') }));
    }
    entries.sort((a, b) => String(a.brand).localeCompare(String(b.brand)))
      .forEach((e) => det.append(card(e, { hit: false })));
    all.append(det);
  }
  if (!visible.length) all.append(el('div', { class: 'muted small', text: q ? 'No matches.' : 'Nothing yet.' }));

  $('footer').textContent = cache.fetchedAt
    ? `Updated ${new Date(cache.fetchedAt).toLocaleString()} · showing shared + ${state.person}`
    : '';
}

async function doRefresh(interactive) {
  const btn = $('refresh');
  btn.disabled = true;
  btn.textContent = '…';
  await chrome.runtime.sendMessage({ type: 'refresh', interactive });
  btn.disabled = false;
  btn.textContent = 'Refresh';
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.host = hostnameFromUrl(tab?.url);
  const s = await chrome.storage.sync.get({ person: '', sheetId: DEFAULT_SHEET_ID });
  state.person = s.person;
  state.sheetId = s.sheetId || DEFAULT_SHEET_ID;
  state.cache = (await chrome.storage.local.get('cache')).cache || null;
  render();

  $('search').addEventListener('input', (e) => { state.query = e.target.value; render(); });
  $('refresh').addEventListener('click', () => doRefresh(true));
  $('open-sheet').addEventListener('click', () =>
    chrome.tabs.create({ url: `https://docs.google.com/spreadsheets/d/${state.sheetId}/edit` }));
  $('open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.cache) { state.cache = changes.cache.newValue; render(); }
  });

  doRefresh(false); // pick up rows agents added since the last alarm
}

init();
