import crypto from 'k6/crypto';
import { base32Decode, codeFromMac, counterBytes, stepAt } from './totp.js';

const toArrayBuffer = (bytes) => new Uint8Array(bytes).buffer;

/** The current TOTP code of a base32 secret. */
export function totpNow(secret) {
  const key = toArrayBuffer(base32Decode(secret));
  const mac = crypto.hmac('sha1', key, toArrayBuffer(counterBytes(stepAt(Date.now()))), 'binary');
  return codeFromMac(Array.from(new Uint8Array(mac)));
}
