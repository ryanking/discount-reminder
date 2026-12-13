// Reading and writing the "Discounts" Google Sheet through the Sheets API.
// Rows are mapped by header name, so columns can be reordered or added in the sheet.

export const DISCOUNT_COLUMNS = [
  'id', 'source', 'brand', 'domains', 'kind', 'code', 'discount', 'howTo', 'url',
  'expires', 'for', 'wanted', 'notes', 'addedBy', 'addedOn', 'status',
];
export const SOURCE_COLUMNS = [
  'source', 'for', 'membershipStatus', 'renewsOrExpires', 'portalUrl',
  'loginStatus', 'lastPortalScan', 'notes',
];

const API = 'https://sheets.googleapis.com/v4/spreadsheets';

export class SheetError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// values: 2D array from the API (first row = headers). Returns objects keyed by header,
// with the 1-based sheet row number in `_row`. Rows with no values are skipped.
export function rowsToObjects(values) {
  if (!Array.isArray(values) || values.length === 0) return [];
  const headers = values[0].map((h) => String(h || '').trim());
  const out = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i] || [];
    if (!row.some((c) => String(c ?? '').trim() !== '')) continue;
    const obj = { _row: i + 1 };
    headers.forEach((h, j) => {
      if (h) obj[h] = String(row[j] ?? '').trim();
    });
    out.push(obj);
  }
  return out;
}

export function parseMeta(values) {
  const meta = {};
  for (const row of (values || []).slice(1)) {
    if (row && row[0]) meta[String(row[0]).trim()] = String(row[1] ?? '').trim();
  }
  return meta;
}

export function parseBatch(json) {
  const byTab = {};
  for (const vr of json.valueRanges || []) {
    const tab = String(vr.range || '').split('!')[0].replace(/^'|'$/g, '');
    byTab[tab] = vr.values || [];
  }
  return {
    entries: rowsToObjects(byTab.discounts).filter((e) => e.id || e.brand),
    sources: rowsToObjects(byTab.sources).filter((s) => s.source),
    meta: parseMeta(byTab.meta),
    headers: (byTab.discounts && byTab.discounts[0]) || DISCOUNT_COLUMNS,
  };
}

async function call(token, url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.error?.message) msg = `${res.status}: ${body.error.message}`;
    } catch { /* keep status text */ }
    throw new SheetError(msg, res.status);
  }
  return res.json();
}

export async function fetchSheet(token, sheetId) {
  const ranges = ['discounts!A:Z', 'sources!A:Z', 'meta!A:B']
    .map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const json = await call(token, `${API}/${sheetId}/values:batchGet?${ranges}`);
  return parseBatch(json);
}

// Builds a row in the sheet's current header order. RAW input keeps codes and dates as text.
export function entryToRow(entry, headers = DISCOUNT_COLUMNS) {
  return headers.map((h) => String(entry[String(h).trim()] ?? ''));
}

export async function appendEntry(token, sheetId, entry, headers) {
  const range = encodeURIComponent('discounts!A:A');
  return call(token,
    `${API}/${sheetId}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values: [entryToRow(entry, headers)] }) });
}

// Finds the row by id at write time (rows may have moved since the last read).
export async function setStatus(token, sheetId, id, status) {
  const json = await call(token, `${API}/${sheetId}/values/${encodeURIComponent('discounts!1:1000')}`);
  const values = json.values || [];
  const headers = (values[0] || []).map((h) => String(h).trim());
  const idCol = headers.indexOf('id');
  const statusCol = headers.indexOf('status');
  if (idCol < 0 || statusCol < 0) throw new SheetError('The discounts tab needs id and status columns');
  const rowIdx = values.findIndex((r, i) => i > 0 && String(r[idCol] || '').trim() === id);
  if (rowIdx < 0) throw new SheetError(`No row with id ${id}`);
  const a1 = `discounts!${columnLetter(statusCol)}${rowIdx + 1}`;
  return call(token, `${API}/${sheetId}/values/${encodeURIComponent(a1)}?valueInputOption=RAW`,
    { method: 'PUT', body: JSON.stringify({ values: [[status]] }) });
}

// Makes a new sheet with the three tabs and their header rows. Returns its ID.
export async function createSheet(token, title = 'Discounts') {
  const tabs = [['discounts', DISCOUNT_COLUMNS], ['sources', SOURCE_COLUMNS], ['meta', ['key', 'value']]];
  const created = await call(token, API, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: tabs.map(([name], i) => ({
        properties: { sheetId: i, title: name, gridProperties: { frozenRowCount: 1 } },
      })),
    }),
  });
  const id = created.spreadsheetId;
  // Plain-text columns, so codes like 0123 and dates stay as typed; bold headers.
  await call(token, `${API}/${id}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: tabs.flatMap((_, i) => [
        { repeatCell: { range: { sheetId: i }, cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } }, fields: 'userEnteredFormat.numberFormat' } },
        { repeatCell: { range: { sheetId: i, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
      ]),
    }),
  });
  await call(token, `${API}/${id}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: [
        ...tabs.map(([name, cols]) => ({ range: `${name}!A1`, values: [cols] })),
        { range: 'meta!A2', values: [['schemaVersion', '1']] },
      ],
    }),
  });
  return id;
}

export function columnLetter(index) {
  let s = '';
  let n = index + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function makeId(source, brand) {
  const slug = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return [slug(source).slice(0, 12), slug(brand).slice(0, 24), Math.random().toString(36).slice(2, 6)]
    .filter(Boolean).join('-');
}
