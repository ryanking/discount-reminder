#!/usr/bin/env node
// Checks the discounts tab of the sheet for mistakes.
// Usage: node scripts/validate.mjs discounts.csv   (File > Download > CSV of the "discounts" tab)
//    or: node scripts/validate.mjs rows.json       (a JSON 2D array, e.g. a get_values result's "values")
// Reports problems; changes nothing. Exit code 1 if there are errors.
import { readFileSync } from 'node:fs';
import { rowsToObjects, DISCOUNT_COLUMNS } from '../lib/sheet.js';
import { parseDomains, toIsoDate } from '../lib/match.js';

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/validate.mjs <discounts.csv | rows.json>');
  process.exit(2);
}
const text = readFileSync(file, 'utf8');
let values = file.endsWith('.json') ? JSON.parse(text) : parseCsv(text);
if (values && !Array.isArray(values) && Array.isArray(values.values)) values = values.values;

const errors = [];
const warnings = [];
const headers = (values[0] || []).map((h) => String(h).trim());
for (const col of DISCOUNT_COLUMNS) if (!headers.includes(col)) errors.push(`missing column "${col}"`);

const KINDS = new Set(['code', 'link', 'login', 'card', 'request']);
const STATUS = new Set(['active', 'used', 'expired', 'hidden', '']);
const seenIds = new Map();
const seenCodes = new Map();

for (const r of rowsToObjects(values)) {
  const at = `row ${r._row}${r.brand ? ` (${r.brand})` : ''}`;
  if (!r.id) errors.push(`${at}: no id`);
  else if (seenIds.has(r.id)) errors.push(`${at}: id "${r.id}" also used on row ${seenIds.get(r.id)}`);
  else seenIds.set(r.id, r._row);
  if (!r.source) errors.push(`${at}: no source`);
  if (!r.brand) errors.push(`${at}: no brand`);
  if (r.kind && !KINDS.has(r.kind)) errors.push(`${at}: kind "${r.kind}" should be one of ${[...KINDS].join('/')}`);
  if (!/^[a-z][a-z0-9_-]*$|^$/.test(String(r.for || '').toLowerCase())) errors.push(`${at}: for "${r.for}" should be "shared" or one person's name`);
  if (!STATUS.has(String(r.status || '').toLowerCase())) errors.push(`${at}: status "${r.status}" should be active/used/expired/hidden`);
  if (r.kind === 'code' && !r.code && (r.status || 'active') === 'active') warnings.push(`${at}: kind is code but no code`);
  for (const d of parseDomains(r.domains)) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) errors.push(`${at}: "${d}" doesn't look like a domain`);
  }
  if (!r.domains && r.kind !== 'card') warnings.push(`${at}: no domains, so the badge never shows for it`);
  for (const k of ['expires', 'addedOn']) {
    if (r[k] && !toIsoDate(r[k])) errors.push(`${at}: ${k} "${r[k]}" should be YYYY-MM-DD`);
  }
  if (r.url && !/^https?:\/\//i.test(r.url)) errors.push(`${at}: url should start with https://`);
  if (r.code && (r.status || 'active') === 'active') {
    const key = `${r.source}|${r.brand}|${r.code}`.toLowerCase();
    if (seenCodes.has(key)) warnings.push(`${at}: same source, brand and code as row ${seenCodes.get(key)}`);
    else seenCodes.set(key, r._row);
  }
}

for (const w of warnings) console.log(`warning: ${w}`);
for (const e of errors) console.log(`error: ${e}`);
console.log(`${seenIds.size} rows checked, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
