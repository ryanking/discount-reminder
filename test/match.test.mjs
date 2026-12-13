import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  matchEntries, parseDomains, toIsoDate, isExpired, hostnameFromUrl, isSafeLink,
} from '../lib/match.js';
import { rowsToObjects, parseBatch, entryToRow, columnLetter } from '../lib/sheet.js';

const today = '2026-12-13';
const e = (over) => ({ id: 'x', brand: 'B', domains: 'toddsnyder.com', status: 'active', for: 'alex', ...over });

test('exact domain and subdomains match; lookalikes do not', () => {
  const entries = [e({})];
  assert.equal(matchEntries('toddsnyder.com', entries, { person: 'alex', today }).length, 1);
  assert.equal(matchEntries('www.toddsnyder.com', entries, { person: 'alex', today }).length, 1);
  assert.equal(matchEntries('shop.toddsnyder.com', entries, { person: 'alex', today }).length, 1);
  assert.equal(matchEntries('nottoddsnyder.com', entries, { person: 'alex', today }).length, 0);
  assert.equal(matchEntries('toddsnyder.com.evil.net', entries, { person: 'alex', today }).length, 0);
  assert.equal(matchEntries('', entries, { person: 'alex', today }).length, 0);
});

test('multiple domains in one cell', () => {
  const entries = [e({ domains: 'garmin.com, mammut.com\nhttps://www.scarpa.com/us' })];
  for (const h of ['garmin.com', 'www.mammut.com', 'scarpa.com']) {
    assert.equal(matchEntries(h, entries, { person: 'alex', today }).length, 1, h);
  }
});

test('used, hidden and expired rows are skipped', () => {
  assert.equal(matchEntries('toddsnyder.com', [e({ status: 'used' })], { person: 'alex', today }).length, 0);
  assert.equal(matchEntries('toddsnyder.com', [e({ status: 'hidden' })], { person: 'alex', today }).length, 0);
  assert.equal(matchEntries('toddsnyder.com', [e({ expires: '2026-12-12' })], { person: 'alex', today }).length, 0);
  assert.equal(matchEntries('toddsnyder.com', [e({ expires: '2026-12-13' })], { person: 'alex', today }).length, 1);
  assert.equal(matchEntries('toddsnyder.com', [e({ status: '' })], { person: 'alex', today }).length, 1);
});

test('for column filters by person', () => {
  const rows = [e({ id: 'r', for: 'alex' }), e({ id: 's', for: 'shared' }), e({ id: 'k', for: 'sam' }), e({ id: 'b', for: '' })];
  const ids = (p) => matchEntries('toddsnyder.com', rows, { person: p, today }).map((x) => x.id).sort();
  assert.deepEqual(ids('alex'), ['b', 'r', 's']);
  assert.deepEqual(ids('sam'), ['b', 'k', 's']);
});

test('dates', () => {
  assert.equal(toIsoDate('2027-10-27'), '2027-10-27');
  assert.equal(toIsoDate('10/27/2027'), '2027-10-27');
  assert.equal(toIsoDate('2027-02'), '2027-02-28');
  assert.equal(toIsoDate('renews about 2027-08'), null);
  assert.equal(isExpired({ expires: '' }, today), false);
});

test('url helpers', () => {
  assert.equal(hostnameFromUrl('https://shop.toddsnyder.com/cart?x=1'), 'shop.toddsnyder.com');
  assert.equal(hostnameFromUrl('chrome://extensions'), '');
  assert.equal(isSafeLink('javascript:alert(1)'), false);
  assert.equal(isSafeLink('https://example.org/benefits'), true);
  assert.deepEqual(parseDomains(' A.com,,b.com '), ['a.com', 'b.com']);
});

test('sheet parsing by header name', () => {
  const values = [
    ['id', 'brand', 'domains', 'status'],
    ['a', 'Sonos', 'sonos.com'],
    [],
    ['', '', '', ''],
    ['b', 'Rhone', 'rhone.com', 'used'],
  ];
  const rows = rowsToObjects(values);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].status, '');
  assert.equal(rows[1]._row, 5);
  const batch = parseBatch({ valueRanges: [
    { range: 'discounts!A1:Z5', values },
    { range: 'sources!A1:Z2', values: [['source', 'loginStatus'], ['Ski Pass', 'needs sign-in']] },
    { range: 'meta!A1:B2', values: [['key', 'value'], ['lastGmailScan', '2026-12-13']] },
  ] });
  assert.equal(batch.entries.length, 2);
  assert.equal(batch.sources[0].loginStatus, 'needs sign-in');
  assert.equal(batch.meta.lastGmailScan, '2026-12-13');
});

test('entryToRow follows header order', () => {
  assert.deepEqual(entryToRow({ brand: 'X', id: '1' }, ['id', 'brand', 'code']), ['1', 'X', '']);
  assert.equal(columnLetter(0), 'A');
  assert.equal(columnLetter(15), 'P');
  assert.equal(columnLetter(26), 'AA');
});

test('person filter ignores case and blank person shows all', () => {
  const rows = [e({ id: 'a', for: 'Alex' }), e({ id: 's', for: 'sam' })];
  assert.deepEqual(matchEntries('toddsnyder.com', rows, { person: 'alex', today }).map((x) => x.id), ['a']);
  assert.equal(matchEntries('toddsnyder.com', rows, { person: '', today }).length, 2);
});

test('extension ID from the manifest key', async () => {
  const { extensionIdFromKey } = await import('../scripts/extension-id.mjs');
  const { generateKeyPairSync } = await import('node:crypto');
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 1024 });
  const id = extensionIdFromKey(publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
  assert.match(id, /^[a-p]{32}$/);
});

test('keys and local config are not tracked by git', async () => {
  const { execFileSync } = await import('node:child_process');
  let files;
  try { files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n'); } catch { return; }
  const bad = files.filter((f) => /(^|\/)\.private\/|\.pem$|^deploy\.config\.json$|^manifest\.json$|^lib\/deploy-config\.js$/.test(f));
  assert.deepEqual(bad, []);
});
