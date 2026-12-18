// Pure parts of TOTP (RFC 6238, SHA-1, 30 s, 6 digits); the HMAC itself is done in k6 with k6/crypto (lib/mfa.js).

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Bytes of a base32 secret (spaces, padding and case ignored). */
export function base32Decode(text) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const c of text.toUpperCase().replace(/[= ]/g, '')) {
    const idx = B32.indexOf(c);
    if (idx < 0) throw new Error('not a base32 secret');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return out;
}

/** The 8-byte big-endian counter of a time step. */
export function counterBytes(step) {
  const out = new Array(8).fill(0);
  let n = step;
  for (let i = 7; i >= 0; i -= 1) {
    out[i] = n % 256;
    n = Math.floor(n / 256);
  }
  return out;
}

/** Dynamic truncation of an HMAC-SHA1 (20 bytes) to a 6 digit code. */
export function codeFromMac(mac) {
  const offset = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

export const stepAt = (ms) => Math.floor(ms / 30_000);
