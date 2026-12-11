const crypto = require('crypto');
const KEY = crypto.createHash('sha256').update(process.env.ENCRYPT_KEY || '').digest();
if (!process.env.ENCRYPT_KEY || process.env.ENCRYPT_KEY.length < 32) {
  throw new Error('ENCRYPT_KEY manquante ou trop courte (32+ chars).');
}

function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}

function decrypt(payload) {
  const b = Buffer.from(payload, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt };