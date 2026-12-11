// Cofre de DNS (D1) e cifra de listas para a TV. Só construções reconhecidas da libsodium:
//   crypto_box_seal (X25519 + XSalsa20-Poly1305) para fechar chaves para um destinatário,
//   crypto_secretbox (XSalsa20-Poly1305) para dados com chave simétrica,
//   crypto_generichash (BLAKE2b) para derivar a chave de recuperação e o código de emparelhamento.
// A chave privada deste dispositivo fica no IndexedDB cifrada com uma chave WebCrypto NÃO exportável
// (um ficheiro copiado do browser não serve de nada fora dele). O servidor só vê texto cifrado.

let S = null, P = null;
/** Carrega a libsodium uma vez. Se falhar (sem internet), a próxima chamada volta a tentar em vez de ficar presa. */
export function sodium() {
  if (S) return Promise.resolve(S);
  P ||= (async () => {
    if (!globalThis.sodium?.ready) {
      await loadScript("/assets/vendor/libsodium.js");
      await loadScript("/assets/vendor/libsodium-wrappers.js");
    }
    await globalThis.sodium.ready;
    S = globalThis.sodium;
    return S;
  })().catch((e) => { P = null; throw e; });
  return P;
}
function loadScript(src) {
  return new Promise((ok, bad) => {
    document.querySelector(`script[data-src="${src}"]`)?.remove();
    const s = document.createElement("script"); s.src = src; s.dataset.src = src;
    s.onload = ok; s.onerror = () => { s.remove(); bad(new Error("load " + src)); };
    document.head.append(s);
  });
}
const b64 = (u) => S.to_base64(u, S.base64_variants.ORIGINAL);
const unb64 = (s) => S.from_base64(s, S.base64_variants.ORIGINAL);

// ───────── TV: cifra de uma lista (sealed box para a chave pública da TV) ─────────
export async function sealForTv(tvPublicKeyB64, list) {
  await sodium();
  return b64(S.crypto_box_seal(S.from_string(JSON.stringify(list)), unb64(tvPublicKeyB64)));
}

// ───────── IndexedDB (chave do dispositivo) ─────────
function idb() {
  return new Promise((ok, bad) => {
    const r = indexedDB.open("melito-vault", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
  });
}
async function idbGet(k) { const db = await idb(); return new Promise((ok, bad) => { const r = db.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); }); }
async function idbSet(k, v) { const db = await idb(); return new Promise((ok, bad) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = ok; t.onerror = () => bad(t.error); }); }
async function idbDel(k) { const db = await idb(); return new Promise((ok) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").delete(k); t.oncomplete = ok; }); }

/** Par de chaves deste browser para esta conta de parceiro (criado uma vez). */
export async function deviceKeys(partnerId) {
  await sodium();
  const k = `dev:${partnerId}`;
  let rec = await idbGet(k);
  if (!rec) {
    const kp = S.crypto_box_keypair();
    const wrap = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const enc = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, wrap, kp.privateKey));
    rec = { pub: b64(kp.publicKey), wrap, iv, enc };
    await idbSet(k, rec);
  }
  const priv = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: rec.iv }, rec.wrap, rec.enc));
  return { publicKey: unb64(rec.pub), privateKey: priv, publicB64: rec.pub };
}
export async function forgetDevice(partnerId) { await idbDel(`dev:${partnerId}`); }

/** Código de 6 dígitos derivado da chave pública: igual nos dois ecrãs = ninguém trocou a chave. */
export async function pairingCode(publicB64) {
  await sodium();
  const h = S.crypto_generichash(8, unb64(publicB64), null);
  const n = new DataView(h.buffer).getUint32(0) % 1_000_000;
  return String(n).padStart(6, "0").replace(/(\d{3})(\d{3})/, "$1 $2");
}
export async function fingerprint(publicB64) {
  await sodium();
  return S.to_hex(S.crypto_generichash(8, unb64(publicB64), null)).replace(/(.{4})(?=.)/g, "$1 ");
}

// ───────── secretbox (nonce || texto cifrado) ─────────
function box(key, bytes) { const n = S.randombytes_buf(S.crypto_secretbox_NONCEBYTES); const c = S.crypto_secretbox_easy(bytes, n, key); const o = new Uint8Array(n.length + c.length); o.set(n); o.set(c, n.length); return b64(o); }
function unbox(key, s) { const u = unb64(s); const n = u.slice(0, S.crypto_secretbox_NONCEBYTES); return S.crypto_secretbox_open_easy(u.slice(S.crypto_secretbox_NONCEBYTES), n, key); }

// ───────── chave de recuperação: 20 bytes aleatórios (160 bits) em grupos legíveis ─────────
const B32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function encodeRecovery(bytes) { let bits = "", out = ""; for (const b of bytes) bits += b.toString(2).padStart(8, "0"); for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)]; return out.match(/.{1,4}/g).join("-"); }
function decodeRecovery(code) { const s = code.toUpperCase().replace(/[^A-Z0-9]/g, ""); let bits = ""; for (const ch of s) { const i = B32.indexOf(ch); if (i < 0) throw new Error("recovery_invalid"); bits += i.toString(2).padStart(5, "0"); } const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return new Uint8Array(out); }
function recoveryKey(code, saltB64) { return S.crypto_generichash(32, decodeRecovery(code), unb64(saltB64)); }

/** Cria o cofre: devolve o que vai para o servidor (só cifrado) e a chave de recuperação para mostrar UMA vez. */
export async function createVault(partnerId) {
  await sodium();
  const dev = await deviceKeys(partnerId);
  const vk = S.crypto_secretbox_keygen();
  const recBytes = S.randombytes_buf(20);
  const code = encodeRecovery(recBytes);
  const salt = b64(S.randombytes_buf(16));
  const acc = S.crypto_box_keypair();
  return {
    recoveryCode: code,
    vk,
    payload: {
      recovery_salt: salt,
      recovery_wrapped_key: box(recoveryKey(code, salt), vk),
      account_public_key: b64(acc.publicKey),
      account_secret_key_enc: box(vk, acc.privateKey),
      device_public_key: dev.publicB64,
      wrapped_vault_key: b64(S.crypto_box_seal(vk, dev.publicKey)),
    },
  };
}

/** Abre a chave do cofre neste dispositivo (dispositivo de confiança). */
export async function openWithDevice(partnerId, wrappedB64) {
  await sodium();
  const dev = await deviceKeys(partnerId);
  return S.crypto_box_seal_open(unb64(wrappedB64), dev.publicKey, dev.privateKey);
}
/** Abre com a chave de recuperação e devolve o registo deste dispositivo para guardar no servidor. */
export async function openWithRecovery(partnerId, vault, code) {
  await sodium();
  const vk = unbox(recoveryKey(code, vault.recovery_salt), vault.recovery_wrapped_key);
  const dev = await deviceKeys(partnerId);
  return { vk, device: { device_public_key: dev.publicB64, wrapped_vault_key: b64(S.crypto_box_seal(vk, dev.publicKey)) } };
}
/** Aprovar outro dispositivo: fecha a chave do cofre para a chave pública dele. */
export async function wrapForDevice(vk, publicB64) { await sodium(); return b64(S.crypto_box_seal(vk, unb64(publicB64))); }

// ───────── entradas ─────────
export async function encryptEntry(key, entry) { await sodium(); return box(key, S.from_string(JSON.stringify({ v: 1, ...entry }))); }
export async function decryptEntry(key, ct) { await sodium(); return JSON.parse(S.to_string(unbox(key, ct))); }

// ───────── partilha com subs ─────────
export async function accountSecret(vk, vault) { await sodium(); return unbox(vk, vault.account_secret_key_enc); }
export async function newSharedKey(vk) { await sodium(); const sk = S.crypto_secretbox_keygen(); return { sk, enc: box(vk, sk) }; }
export async function openSharedKeyOwner(vk, encB64) { await sodium(); return unbox(vk, encB64); }
export async function sealSharedForSub(sk, subAccountPubB64) { await sodium(); return b64(S.crypto_box_seal(sk, unb64(subAccountPubB64))); }
export async function openSharedKeySub(vk, vault, wrappedB64) {
  await sodium();
  const secret = unbox(vk, vault.account_secret_key_enc);
  const pub = unb64(vault.account_public_key);
  return S.crypto_box_seal_open(unb64(wrappedB64), pub, secret);
}
