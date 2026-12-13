#!/usr/bin/env node
// Makes a signing key so the extension gets the same ID on every machine.
// Writes .private/key.pem (keep it secret) and puts the public key in deploy.config.json.
import { generateKeyPairSync, createPublicKey } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extensionIdFromKey } from './extension-id.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pemPath = join(root, '.private', 'key.pem');
const cfgPath = join(root, 'deploy.config.json');

let pem;
if (existsSync(pemPath)) {
  pem = readFileSync(pemPath, 'utf8');
  console.log(`Using the existing key in .private/key.pem`);
} else {
  ({ privateKey: pem } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  }));
  mkdirSync(dirname(pemPath), { recursive: true });
  writeFileSync(pemPath, pem, { mode: 0o600 });
  console.log('Wrote .private/key.pem. Keep a copy somewhere safe; never commit it.');
}

const key = createPublicKey(pem).export({ type: 'spki', format: 'der' }).toString('base64');
const cfg = existsSync(cfgPath) ? JSON.parse(readFileSync(cfgPath, 'utf8')) : {};
cfg.key = key;
writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
console.log(`Saved the public key to deploy.config.json.\nExtension ID: ${extensionIdFromKey(key)}`);
