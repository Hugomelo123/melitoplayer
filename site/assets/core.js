// MelitoPlayer — núcleo partilhado (site, portal, Partners, Admin). Sem dependências.
// Segurança: nunca inserir texto do servidor/utilizador com innerHTML sem esc(); CSP sem scripts inline.

export const CFG = Object.assign({ api: "/functions/v1", auth: "/auth/v1", anonKey: "", env: "dev" }, globalThis.MELITO_CONFIG || {});

// ───────── utilitários ─────────
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const icon = (name, cls = "") => `<svg class="icon ${cls}" aria-hidden="true"><use href="/assets/icons.svg#i-${name}"></use></svg>`;
export const rid = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
export const lang = () => { try { return (document.documentElement.lang || localStorage.getItem("mp-lang") || "pt").slice(0, 2); } catch { return "pt"; } };
const LOCALE = { pt: "pt-PT", fr: "fr-FR", en: "en-GB" };
export const fmtDate = (v, withTime = false) => {
  if (!v) return "—";
  const d = new Date(v); if (isNaN(d)) return "—";
  return d.toLocaleDateString(LOCALE[lang()] || "pt-PT", withTime ? { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "short", year: "numeric" });
};
export const fmtMoney = (cents, cur = "EUR") => cents == null ? "—" : (cents / 100).toLocaleString(LOCALE[lang()] || "pt-PT", { style: "currency", currency: cur });
export const fmtNum = (n) => n == null ? "—" : Number(n).toLocaleString(LOCALE[lang()] || "pt-PT");
export const normCode = (s) => { const h = String(s || "").replace(/[^0-9a-f]/gi, "").toUpperCase(); return h.length === 12 ? h.match(/.{2}/g).join(":") : null; };
export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ───────── mensagens de erro (códigos do servidor -> texto) ─────────
const ERR = {
  pt: {
    unauthorized: "Sessão inválida. Volta a entrar.", session_expired: "A sessão expirou. Volta a entrar.", session_revoked: "A sessão foi terminada. Volta a entrar.",
    mfa_required: "Confirma o código de 2 passos para continuar.", mfa_step_up: "Esta ação pede o código de 2 passos.",
    password_change_required: "Escolhe primeiro a tua palavra-passe.", password_too_short: "A palavra-passe precisa de pelo menos 12 caracteres.",
    password_too_long: "A palavra-passe é demasiado longa.", password_too_common: "Essa palavra-passe é demasiado comum. Escolhe outra.",
    password_contains_email: "A palavra-passe não pode conter o teu email.", invalid_recovery_code: "Código de recuperação errado ou já usado.", forbidden: "Não tens permissão para isto.", too_many_attempts: "Demasiadas tentativas. Espera alguns minutos.",
    blocked: "Conta suspensa. Fala com o suporte.", pending_approval: "A tua conta ainda está à espera de aprovação.", legacy_key_disabled: "As chaves antigas foram desligadas. Entra com email e palavra-passe.",
    invalid_device_code: "Código do aparelho inválido. Confirma os 12 caracteres que aparecem na TV.", device_not_found: "Este código não existe. Confirma o que aparece na TV.",
    device_blocked: "Este aparelho está bloqueado.", already_lifetime: "Este aparelho já tem licença vitalícia.", owned_by_other_reseller: "Este cliente pertence a outro parceiro.",
    insufficient_credits: "Créditos insuficientes.", reseller_blocked: "Conta suspensa.", network_suspended: "A rede do teu parceiro principal está suspensa.",
    retraction_window_expired: "Já passaram mais de 24 horas: esta ativação não pode ser anulada.", already_retracted: "Esta ativação já foi anulada.",
    later_operation: "Houve outra operação neste aparelho depois desta ativação.", retraction_limit_reached: "Atingiste o limite de anulações deste mês.",
    network_retraction_limit_reached: "A tua rede atingiu o limite de anulações deste mês.", reason_required: "Indica o motivo.",
    sub_limit_reached: "Atingiste o limite de sub-revendedores do teu pack.", sub_limit_not_set: "O limite de sub-revendedores ainda não foi definido.", code_taken: "Esse código já está a ser usado.",
    below_min_purchase: "A quantidade é inferior ao mínimo.", sub_cannot_buy: "Os créditos de um sub-revendedor vêm do parceiro principal.",
    white_label_not_in_tier: "A marca branca está disponível a partir do pack Master.", dns_limit_reached: "Atingiste o limite de servidores guardados.",
    message_daily_limit: "Atingiste o limite de mensagens de hoje.", message_active_limit: "Tens demasiadas mensagens ativas. Cancela uma primeiro.",
    bad_key: "Chave errada. Confirma os 6 dígitos que aparecem na TV.", locked: "Demasiadas chaves erradas. Tenta daqui a uma hora.", key_expired: "A chave expirou. Abre a app na TV para ver uma nova.",
    tv_not_ready: "A TV ainda não está pronta para receber listas. Abre a app na TV e tenta de novo.",
    transfer_limit_reached: "Já usaste as transferências gratuitas deste ano.", nothing_to_transfer: "Este aparelho não tem licença para transferir.",
    partner_confirmation_required: "Este aparelho está associado a um parceiro.", price_mismatch: "O pagamento está temporariamente indisponível. Tenta mais tarde.",
    network: "Sem ligação ao servidor. Verifica a internet e tenta de novo.", principal_only: "Disponível só para o parceiro principal.",
    not_your_client: "Este aparelho não é teu cliente.", invalid_status: "Estado inválido.", unknown_action: "Operação desconhecida.",
    invalid_input: "Confirma os campos assinalados.", weak_password: "A palavra-passe tem de ter pelo menos 10 caracteres.",
    terms_required: "Tens de aceitar os termos.", already_partner: "Esta conta já tem um parceiro associado.", unknown_tier: "Pack inválido.",
    invalid_pair_key: "A chave tem 6 dígitos.", same_device: "As duas TVs são a mesma.", rate_limited: "Demasiados pedidos. Espera um pouco.",
  },
  fr: {
    invalid_device_code: "Code d’appareil invalide. Vérifiez les 12 caractères affichés sur la TV.", device_not_found: "Ce code n’existe pas. Vérifiez ce qu’affiche la TV.",
    device_blocked: "Cet appareil est bloqué.", bad_key: "Clé erronée. Vérifiez les 6 chiffres affichés sur la TV.", locked: "Trop de clés erronées. Réessayez dans une heure.",
    key_expired: "La clé a expiré. Ouvrez l’app sur la TV pour en obtenir une nouvelle.", tv_not_ready: "La TV n’est pas encore prête. Ouvrez l’app sur la TV et réessayez.",
    transfer_limit_reached: "Vous avez utilisé les transferts gratuits de l’année.", nothing_to_transfer: "Cet appareil n’a pas de licence à transférer.",
    price_mismatch: "Le paiement est momentanément indisponible. Réessayez plus tard.", network: "Pas de connexion au serveur. Vérifiez internet et réessayez.",
    invalid_input: "Vérifiez les champs indiqués.", weak_password: "Le mot de passe doit comporter au moins 10 caractères.", terms_required: "Vous devez accepter les conditions.",
    already_partner: "Ce compte est déjà associé à un partenaire.", unknown_tier: "Pack invalide.", invalid_pair_key: "La clé comporte 6 chiffres.",
    same_device: "Les deux TV sont identiques.", rate_limited: "Trop de demandes. Patientez un peu.", already_lifetime: "Cet appareil a déjà une licence à vie.",
  },
  en: {
    invalid_device_code: "Invalid device code. Check the 12 characters shown on the TV.", device_not_found: "This code doesn’t exist. Check what the TV shows.",
    device_blocked: "This device is blocked.", bad_key: "Wrong key. Check the 6 digits shown on the TV.", locked: "Too many wrong keys. Try again in an hour.",
    key_expired: "The key has expired. Open the app on the TV to get a new one.", tv_not_ready: "The TV isn’t ready yet. Open the app on the TV and try again.",
    transfer_limit_reached: "You’ve used this year’s free transfers.", nothing_to_transfer: "This device has no licence to transfer.",
    price_mismatch: "Payment is temporarily unavailable. Try again later.", network: "Can’t reach the server. Check your connection and try again.",
    invalid_input: "Check the highlighted fields.", weak_password: "The password must be at least 10 characters.", terms_required: "You need to accept the terms.",
    already_partner: "This account already has a partner.", unknown_tier: "Invalid pack.", invalid_pair_key: "The key has 6 digits.",
    same_device: "Both TVs are the same.", rate_limited: "Too many requests. Please wait a moment.", already_lifetime: "This device already has a lifetime licence.",
  },
};
const GENERIC = { pt: "Ocorreu um erro", fr: "Une erreur est survenue", en: "Something went wrong" };
export const errText = (code) => (ERR[lang()] || ERR.pt)[code] || ERR.pt[code] || `${GENERIC[lang()] || GENERIC.pt} (${code}).`;

export class ApiError extends Error { constructor(code, status, body) { super(code); this.code = code; this.status = status; this.body = body; } }

// ───────── pedidos ─────────
export async function call(fn, body = {}, { token, method = "POST", raw = false, headers: extra = {} } = {}) {
  const headers = { "content-type": "application/json", ...extra };
  if (token) headers.authorization = `Bearer ${token}`;
  if (CFG.anonKey) headers.apikey = CFG.anonKey;
  let res;
  try {
    res = await fetch(`${CFG.api}/${fn}`, { method, headers, body: method === "GET" ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError("network", 0);
  }
  if (raw && res.ok) return res;
  let data = null;
  try { data = await res.json(); } catch { /* vazio */ }
  if (!res.ok) throw new ApiError(data?.error || `http_${res.status}`, res.status, data);
  return data;
}

// ───────── sessão (Supabase Auth via REST; em dev, o servidor local imita os mesmos endpoints) ─────────
const SKEY = "mp-session";
export const Auth = {
  get() { try { return JSON.parse(sessionStorage.getItem(SKEY) || localStorage.getItem(SKEY) || "null"); } catch { return null; } },
  save(s, remember) { const v = JSON.stringify(s); (remember ? localStorage : sessionStorage).setItem(SKEY, v); },
  clear() { sessionStorage.removeItem(SKEY); localStorage.removeItem(SKEY); },
  async req(path, body, token) {
    const h = { "content-type": "application/json" };
    if (CFG.anonKey) h.apikey = CFG.anonKey;
    if (token) h.authorization = `Bearer ${token}`;
    let r;
    try { r = await fetch(`${CFG.auth}${path}`, { method: body === undefined ? "GET" : "POST", headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw new ApiError("network", 0); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(d.error_code || d.error || d.msg || `http_${r.status}`, r.status, d);
    return d;
  },
  async login(email, password, remember) {
    const d = await this.req("/token?grant_type=password", { email, password });
    const s = { access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000, user: d.user, legacy: null };
    this.save(s, remember); return s;
  },
  async refresh() {
    const s = this.get(); if (!s?.refresh) return null;
    const d = await this.req("/token?grant_type=refresh_token", { refresh_token: s.refresh });
    const n = { ...s, access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000, user: d.user || s.user };
    this.save(n, !!localStorage.getItem(SKEY)); return n;
  },
  aal(token) { try { return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal || "aal1"; } catch { return "aal1"; } },
  async factors(token) { const u = await this.req("/user", undefined, token); return (u.factors || []).filter((f) => f.factor_type === "totp"); },
  async enrollTotp(token) { return await this.req("/factors", { factor_type: "totp", friendly_name: "MelitoPlayer" }, token); },
  async verifyTotp(token, factorId, code) {
    const ch = await this.req(`/factors/${factorId}/challenge`, {}, token);
    const d = await this.req(`/factors/${factorId}/verify`, { challenge_id: ch.id, code }, token);
    const s = this.get();
    const n = { ...s, access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
    this.save(n, !!localStorage.getItem(SKEY)); return n;
  },
  /** Sessão vinda de um link de email (#access_token=…&refresh_token=…). */
  fromHash(hash, remember = false) {
    const p = new URLSearchParams(hash.replace(/^#/, ""));
    const access = p.get("access_token"), refresh = p.get("refresh_token");
    if (!access || !refresh) return null;
    let user = null; try { const c = JSON.parse(atob(access.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); user = { id: c.sub, email: c.email }; } catch { /* ok */ }
    const s = { access, refresh, exp: Date.now() + 3600 * 1000, user, legacy: null };
    this.save(s, remember); return { session: s, type: p.get("type") };
  },
  async logout() { const s = this.get(); if (s?.access) { try { await this.req("/logout", {}, s.access); } catch { /* ok */ } } this.clear(); },
  async token() {
    const s = this.get(); if (!s) return null;
    if (s.legacy) return s.legacy;
    if (s.exp - Date.now() < 60_000) { try { return (await this.refresh())?.access; } catch { this.clear(); return null; } }
    return s.access;
  },
};

// ───────── interface ─────────
export function toast(msg, kind = "") {
  let box = $(".toasts"); if (!box) { box = document.createElement("div"); box.className = "toasts"; box.setAttribute("role", "status"); document.body.append(box); }
  const el = document.createElement("div"); el.className = `toast ${kind}`;
  el.innerHTML = `${icon(kind === "bad" ? "circle-alert" : kind === "ok" ? "circle-check" : "info")}<span>${esc(msg)}</span>`;
  box.append(el); setTimeout(() => el.remove(), 4200);
}
export function confirmDlg({ title, body = "", ok = "Confirmar", cancel = "Cancelar", danger = false, input = null }) {
  return new Promise((resolve) => {
    const d = document.createElement("dialog"); d.className = "dlg";
    d.innerHTML = `<header><h3>${esc(title)}</h3></header><div class="body"><p class="muted">${esc(body)}</p>
      ${input ? `<div class="field"><label for="dlg-in">${esc(input.label)}</label><input id="dlg-in" class="input" maxlength="${input.max || 300}" placeholder="${esc(input.placeholder || "")}"></div>` : ""}</div>
      <footer><button class="btn ghost" value="no">${esc(cancel)}</button><button class="btn ${danger ? "danger solid" : "primary"}" value="ok">${esc(ok)}</button></footer>`;
    document.body.append(d); d.showModal();
    d.addEventListener("click", (e) => {
      const v = e.target.closest("button")?.value; if (!v) return;
      const val = input ? $("#dlg-in", d).value.trim() : true;
      if (v === "ok" && input && input.required && val.length < 3) { $("#dlg-in", d).setAttribute("aria-invalid", "true"); return; }
      d.close(); d.remove(); resolve(v === "ok" ? val : null);
    });
    d.addEventListener("cancel", () => { d.remove(); resolve(null); });
  });
}
export const skeleton = (rows = 5) => Array.from({ length: rows }, () => `<div class="skeleton sk-row"></div>`).join("");
export const emptyState = (ic, title, text = "", action = "") => `<div class="empty">${icon(ic)}<h4>${esc(title)}</h4>${text ? `<p>${esc(text)}</p>` : ""}${action}</div>`;
export const errorState = (e, retryId = "") => `<div class="notice bad state-error"><span>${icon("circle-alert")} ${esc(errText(e?.code || "network"))}</span>${retryId ? `<button class="btn sm" id="${retryId}">${icon("refresh-cw", "sm")}Tentar de novo</button>` : ""}</div>`;
export const busy = (btn, on) => { if (!btn) return; btn.toggleAttribute("disabled", on); btn.setAttribute("aria-busy", on ? "true" : "false"); };
