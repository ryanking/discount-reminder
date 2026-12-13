import { createHash } from 'node:crypto';

// Chrome's extension ID: SHA-256 of the DER public key, first 32 hex digits mapped 0-f -> a-p.
export function extensionIdFromKey(base64Key) {
  const hex = createHash('sha256').update(Buffer.from(base64Key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}
