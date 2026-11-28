// Minimal Web Push (RFC 8030 + VAPID RFC 8292 + aes128gcm RFC 8291) using
// WebCrypto only, so it runs in the Pages Functions (workerd) runtime.
import { PagesContext } from '../../_shared';

function b64uToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function bytesToB64u(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, length * 8);
  return new Uint8Array(bits);
}

async function vapidJwt(endpoint: string, publicB64u: string, privateB64u: string): Promise<string> {
  const aud = new URL(endpoint).origin;
  const header = bytesToB64u(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = bytesToB64u(
    new TextEncoder().encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:admin@souqna.ps' }))
  );
  const pubBytes = b64uToBytes(publicB64u);
  const jwk: JsonWebKey = {
    kty: 'EC', crv: 'P-256',
    x: bytesToB64u(pubBytes.slice(1, 33)),
    y: bytesToB64u(pubBytes.slice(33, 65)),
    d: privateB64u,
  };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${header}.${payload}`));
  // WebCrypto returns DER in some runtimes, raw r||s in workerd/browsers.
  let raw: Uint8Array;
  const sigBytes = new Uint8Array(sig);
  if (sigBytes.length === 64) {
    raw = sigBytes;
  } else {
    // DER -> raw
    const rLen = sigBytes[3];
    const r = sigBytes.slice(4, 4 + rLen);
    const sOff = 4 + rLen;
    const sLen = sigBytes[sOff + 1];
    const s = sigBytes.slice(sOff + 2, sOff + 2 + sLen);
    raw = new Uint8Array(64);
    raw.set(r.length > 32 ? r.slice(r.length - 32) : r, 32 - Math.min(32, r.length));
    raw.set(s.length > 32 ? s.slice(s.length - 32) : s, 64 - Math.min(32, s.length));
  }
  return `${header}.${payload}.${bytesToB64u(raw)}`;
}

export interface PushSubscriptionKeys { p256dh: string; auth: string }

export async function sendWebPush(
  ctx: PagesContext,
  endpoint: string,
  keys: PushSubscriptionKeys,
  payloadText: string
): Promise<number> {
  const pub = ctx.env.VAPID_PUBLIC_KEY?.trim();
  const priv = ctx.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) return 500;

  const jwt = await vapidJwt(endpoint, pub, priv);

  // Encrypt payload (aes128gcm, single record).
  const uaPub = b64uToBytes(keys.p256dh);
  const authSecret = b64uToBytes(keys.auth);

  const serverKeyPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const serverPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', serverKeyPair.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhBits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, serverKeyPair.privateKey, 256));

  const keyInfo = concatBytes(new TextEncoder().encode('WebPush: info\0'), uaPub, serverPubRaw);
  const ikm = await hkdf(authSecret, ecdhBits, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: nonce\0'), 12);

  const record = concatBytes(new TextEncoder().encode(payloadText), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, aesKey, record as BufferSource));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  const body = concatBytes(salt, rs, new Uint8Array([serverPubRaw.length]), serverPubRaw, ciphertext);

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${pub}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
    },
    body: body as unknown as BodyInit,
  });
  return res.status;
}
