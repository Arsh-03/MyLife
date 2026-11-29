/*
  PRIVATE LETTERS
  ---------------
  • A locked letter's words are encrypted with AES-256-GCM. The key is derived
    from the answer to its personal question with PBKDF2-SHA-256 at 600,000
    rounds (the current OWASP recommendation), which makes guessing slow.
  • Every photo and song attached to a letter is encrypted in the browser
    BEFORE it is uploaded, each with its own random 256-bit key. For a locked
    letter, those file keys live inside the letter's encrypted content — so
    without the answer, the files on the server are just noise.
  Answers are forgiving about capital letters, spacing and the curly quotes
  phone keyboards type.

  Browsers only offer their built-in crypto (crypto.subtle) on secure pages:
  https, or localhost. Opened over plain http from another device (a phone on
  the same Wi-Fi, say) it isn't there at all, so the very same algorithms run
  from audited pure-JavaScript code instead (@noble/hashes, @noble/ciphers).
  Same keys, same results: a letter sealed on one device opens on any other.
*/
import { pbkdf2Async } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha256';
import { gcm } from '@noble/ciphers/aes';

const enc = new TextEncoder();
const dec = new TextDecoder();
const ROUNDS = 600000;
const subtle = typeof crypto !== 'undefined' && crypto.subtle ? crypto.subtle : null;
const random = (n) => crypto.getRandomValues(new Uint8Array(n)); // available on any page

/** How answers have always been compared (kept so older letters still open). */
const legacyNormalize = (a) => String(a || '').trim().toLowerCase().replace(/\s+/g, ' ');
/** Also forgives phone keyboards: curly quotes, long dashes, odd spaces, accents typed differently. */
export const normalizeAnswer = (a) =>
  legacyNormalize(
    String(a || '')
      .normalize('NFKC')
      .replace(/[\u2018\u2019\u201A\u201B\u2032\u00B4\u0060]/g, "'")
      .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, ' ')
  );

const toB64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** The 256-bit key for an answer: PBKDF2-SHA-256. Returns raw key bytes. */
async function keyBytes(normalized, salt, iterations) {
  if (subtle) {
    const base = await subtle.importKey('raw', enc.encode(normalized), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, 256));
  }
  // asyncTick keeps the page responsive while the 600k rounds run
  return pbkdf2Async(sha256, enc.encode(normalized), salt, { c: iterations, dkLen: 32, asyncTick: 20 });
}

async function aesEncrypt(key, iv, plain) {
  if (subtle) {
    const k = await subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
    return new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, k, plain));
  }
  return gcm(key, iv).encrypt(new Uint8Array(plain));
}

/** Throws if the key is wrong or the data was tampered with (GCM checks both). */
async function aesDecrypt(key, iv, data) {
  if (subtle) {
    const k = await subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv }, k, data));
  }
  return gcm(key, iv).decrypt(new Uint8Array(data));
}

/** Encrypt any JSON-able value with an answer. */
export async function seal(value, answer) {
  const salt = random(16);
  const iv = random(12);
  const key = await keyBytes(normalizeAnswer(answer), salt, ROUNDS);
  const data = await aesEncrypt(key, iv, enc.encode(JSON.stringify(value)));
  return { v: 2, it: ROUNDS, salt: toB64(salt), iv: toB64(iv), data: toB64(data) };
}

/** Decrypt; resolves to the value, or null if the answer is wrong. Throws only if this device can't decrypt at all. */
export async function unseal(cipher, answer) {
  const salt = fromB64(cipher.salt);
  const iv = fromB64(cipher.iv);
  const data = fromB64(cipher.data);
  const it = cipher.it || 150000;
  // try the forgiving form first, then exactly how older letters were sealed
  const tries = [...new Set([normalizeAnswer(answer), legacyNormalize(answer)])];
  for (const t of tries) {
    const key = await keyBytes(t, salt, it);
    try {
      return JSON.parse(dec.decode(await aesDecrypt(key, iv, data)));
    } catch {
      /* wrong answer: try the next form */
    }
  }
  return null;
}

// ------------------------------------------------------------ private files

/** Encrypt a file's bytes with a fresh random key. Returns the ciphertext and the key material. */
export async function sealFile(file) {
  const raw = random(32);
  const iv = random(12);
  const data = await aesEncrypt(raw, iv, new Uint8Array(await file.arrayBuffer()));
  return { data, key: toB64(raw), iv: toB64(iv), type: file.type || 'application/octet-stream' };
}

const opened = new Map(); // src -> object URL (decrypt each file once per visit)

/** Fetch and decrypt a private file; resolves to a local object URL. */
export async function openFile(item) {
  if (!item) return null;
  if (typeof item === 'string') return item; // older, unencrypted file
  if (!item.key) return item.src;
  if (opened.has(item.src)) return opened.get(item.src);
  const res = await fetch(item.src);
  if (!res.ok) throw new Error('missing file');
  const plain = await aesDecrypt(fromB64(item.key), fromB64(item.iv), new Uint8Array(await res.arrayBuffer()));
  const url = URL.createObjectURL(new Blob([plain], { type: item.type }));
  opened.set(item.src, url);
  return url;
}

export const isPrivateFile = (item) => !!item && typeof item === 'object' && !!item.key;
