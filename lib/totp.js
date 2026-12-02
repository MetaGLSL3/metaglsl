// @ts-check
'use strict';
// TOTP (RFC 6238) for the optional two-factor authentication — no dependency.
const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** @param {Buffer} buf */
function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/** @param {string} str */
function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0; const out = [];
  for (const c of clean) {
    value = (value << 5) | B32.indexOf(c); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

/** @returns {string} new random secret (base32) */
function newSecret() { return base32Encode(crypto.randomBytes(20)); }

/**
 * @param {string} secret base32
 * @param {number} [counter]
 */
function hotp(secret, counter = 0) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const code = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 1e6).padStart(6, '0');
}

/**
 * @param {string} secret
 * @param {number} [time] ms
 */
function totp(secret, time = Date.now()) { return hotp(secret, Math.floor(time / 30000)); }

/**
 * Accepts the current code and its neighbours (±30 s clock drift).
 * @param {string} secret
 * @param {unknown} code
 * @param {number} [time]
 */
function verifyTotp(secret, code, time = Date.now()) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  const step = Math.floor(time / 30000);
  return [-1, 0, 1].some(d => crypto.timingSafeEqual(Buffer.from(hotp(secret, step + d)), Buffer.from(c)));
}

/**
 * @param {string} secret
 * @param {string} account
 * @param {string} [issuer]
 */
function otpauthURL(secret, account, issuer = 'MetaGLSL') {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

module.exports = { base32Encode, base32Decode, newSecret, hotp, totp, verifyTotp, otpauthURL };
