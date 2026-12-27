import { ALWAYS_ENCRYPT_ENTITIES, SENSITIVE_FIELDS } from '../config.js';

const PBKDF2_ITERATIONS = 100_000;
const ENC_PREFIX = 'enc:v1:';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Cache CryptoKey theo (passphrase + saltB64) trong bộ nhớ để giải mã nhanh hàng trăm dòng
const keyCache = new Map();

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomSaltB64(len = 16) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

async function deriveAesKey(passphrase, saltB64) {
  const cacheKey = `${saltB64}::${passphrase}`;
  if (keyCache.has(cacheKey)) {
    return keyCache.get(cacheKey);
  }

  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: base64ToBytes(saltB64),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  keyCache.set(cacheKey, key);
  return key;
}

export function clearCryptoCache() {
  keyCache.clear();
}

/**
 * Băm PIN bằng PBKDF2-SHA256 + salt ngẫu nhiên (không bao giờ lưu PIN gốc).
 */
export async function hashPin(pin, saltB64 = randomSaltB64(16)) {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(pin)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: base64ToBytes(saltB64),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return {
    salt: saltB64,
    hash: bytesToBase64(new Uint8Array(bits)),
  };
}

export async function verifyPin(pin, stored) {
  if (!stored || !stored.salt || !stored.hash) return false;
  const computed = await hashPin(pin, stored.salt);
  if (computed.hash.length !== stored.hash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.hash.length; i++) {
    diff |= computed.hash.charCodeAt(i) ^ stored.hash.charCodeAt(i);
  }
  return diff === 0;
}

export function isEncryptedValue(val) {
  return typeof val === 'string' && val.startsWith(ENC_PREFIX);
}

/**
 * Mã hóa 1 chuỗi văn bản bằng AES-GCM 256-bit.
 * Định dạng tự chứa: enc:v1:<salt_b64>:<iv_b64>:<cipher_b64>
 */
export async function encryptField(plainText, passphrase, saltB64) {
  if (plainText === undefined || plainText === null || plainText === '') return '';
  const text = String(plainText);
  if (!passphrase || isEncryptedValue(text)) return text;

  const salt = saltB64 || randomSaltB64(16);
  const key = await deriveAesKey(passphrase, salt);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);

  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(text)
  );

  return `${ENC_PREFIX}${salt}:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

/**
 * Giải mã 1 chuỗi enc:v1:... bằng passphrase.
 * Nếu sai passphrase trả về '[Không giải mã được]'.
 */
export async function decryptField(value, passphrase) {
  if (value === undefined || value === null || value === '') return '';
  const text = String(value);
  if (!isEncryptedValue(text)) return text;
  if (!passphrase) return '[Đã mã hóa]';

  const parts = text.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) return '[Lỗi định dạng mã hóa]';

  const [saltB64, ivB64, cipherB64] = parts;
  try {
    const key = await deriveAesKey(passphrase, saltB64);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(ivB64) },
      key,
      base64ToBytes(cipherB64)
    );
    return decoder.decode(plainBuf);
  } catch {
    return '[Sai mật khẩu E2EE]';
  }
}

/**
 * Mã hóa các trường nhạy cảm của 1 bản ghi trước khi gửi lên Google Sheets.
 */
export async function encryptRecord(entity, record, passphrase, { encryptNames = false, sessionSalt = '' } = {}) {
  if (!passphrase) return { ...record };
  const fields = SENSITIVE_FIELDS[entity] || [];
  if (fields.length === 0) return { ...record };
  if (!ALWAYS_ENCRYPT_ENTITIES.has(entity) && !encryptNames) return { ...record };

  const out = { ...record };
  const salt = sessionSalt || randomSaltB64(16);
  for (const field of fields) {
    if (out[field]) {
      out[field] = await encryptField(out[field], passphrase, salt);
    }
  }
  return out;
}

/**
 * Giải mã các trường nhạy cảm của 1 bản ghi khi kéo từ Google Sheets về.
 */
export async function decryptRecord(entity, record, passphrase) {
  const fields = SENSITIVE_FIELDS[entity] || [];
  if (fields.length === 0) return { ...record };

  const out = { ...record };
  for (const field of fields) {
    if (isEncryptedValue(out[field])) {
      out[field] = await decryptField(out[field], passphrase);
    }
  }
  return out;
}

export function generateTokenHex(byteLen = 24) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
