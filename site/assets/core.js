// MelitoPlayer — núcleo partilhado (site, portal, Partners, Admin). Sem dependências.
import qrcode from "/assets/vendor/qrcode.js";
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
    blocked: "Conta suspensa. Fala com o suporte.", no_partner_account: "Esta conta não está associada a nenhum parceiro. Entra com a conta de parceiro ou faz o registo em Tornar-me parceiro.", not_staff: "Esta conta não tem acesso ao Admin.", pending_approval: "A tua conta ainda está à espera de aprovação.", legacy_key_disabled: "As chaves antigas foram desligadas. Entra com email e palavra-passe.",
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
    stripe_unavailable: "Os pagamentos ainda não estão disponíveis. Tenta mais tarde ou fala connosco.",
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
    unauthorized: "Session invalide. Reconnectez-vous.", session_expired: "Votre session a expiré. Reconnectez-vous.", session_revoked: "Cette session a été fermée. Reconnectez-vous.",
    mfa_required: "Entrez le code de votre application d’authentification.", mfa_step_up: "Confirmez avec le code de votre application d’authentification.",
    password_change_required: "Vous devez d’abord changer votre mot de passe.", password_too_short: "Le mot de passe doit comporter au moins 10 caractères.",
    password_too_long: "Le mot de passe est trop long.", password_too_common: "Ce mot de passe est trop courant. Choisissez-en un autre.",
    password_contains_email: "Le mot de passe ne peut pas contenir votre e-mail.", invalid_recovery_code: "Code de récupération invalide.",
    forbidden: "Vous n’avez pas l’autorisation pour cette action.", too_many_attempts: "Trop de tentatives. Réessayez plus tard.",
    blocked: "Ce compte est bloqué. Contactez-nous.", no_partner_account: "Ce compte n’est associé à aucun partenaire. Connectez-vous avec le compte partenaire ou inscrivez-vous via Devenir partenaire.", not_staff: "Ce compte n’a pas accès à l’administration.", pending_approval: "Votre demande est en attente de validation.",
    insufficient_credits: "Crédits insuffisants.", stripe_unavailable: "Les paiements ne sont pas encore disponibles. Réessayez plus tard ou contactez-nous.",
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
    unauthorized: "Invalid session. Please sign in again.", session_expired: "Your session has expired. Please sign in again.", session_revoked: "This session was closed. Please sign in again.",
    mfa_required: "Enter the code from your authenticator app.", mfa_step_up: "Confirm with the code from your authenticator app.",
    password_change_required: "You need to change your password first.", password_too_short: "The password must be at least 10 characters.",
    password_too_long: "The password is too long.", password_too_common: "That password is too common. Choose another one.",
    password_contains_email: "The password can’t contain your email.", invalid_recovery_code: "Invalid recovery code.",
    forbidden: "You don’t have permission for this action.", too_many_attempts: "Too many attempts. Try again later.",
    blocked: "This account is blocked. Contact us.", no_partner_account: "This account isn’t linked to a partner. Sign in with the partner account or register under Become a partner.", not_staff: "This account has no Admin access.", pending_approval: "Your request is waiting for approval.",
    insufficient_credits: "Not enough credits.", stripe_unavailable: "Payments aren’t available yet. Try again later or contact us.",
  },
};
// Mensagens por tipo de resposta, para códigos sem frase própria. Nunca se mostra o código técnico.
const BY_STATUS = {
  pt: { unavailable: "O serviço está temporariamente indisponível. Tenta de novo dentro de alguns minutos.", not_found: "Não encontrámos o que pediste. Atualiza a página e tenta de novo.",
    conflict: "Os dados mudaram entretanto. Atualiza a página e tenta de novo.", too_large: "O conteúdo é demasiado grande.", generic: "Não foi possível concluir. Tenta de novo.",
    upload_session_expired: "A ligação à TV expirou. Volta a escrever o código e a chave da TV.", too_many_lists: "Esta TV já tem o número máximo de listas. Apaga uma antes de adicionar outra.",
    duplicate: "Este pedido já tinha sido feito." },
  fr: { unavailable: "Le service est momentanément indisponible. Réessayez dans quelques minutes.", not_found: "Élément introuvable. Actualisez la page et réessayez.",
    conflict: "Les données ont changé entre-temps. Actualisez la page et réessayez.", too_large: "Le contenu est trop volumineux.", generic: "Impossible de terminer. Réessayez.",
    upload_session_expired: "La connexion à la TV a expiré. Saisissez à nouveau le code et la clé de la TV.", too_many_lists: "Cette TV a déjà le nombre maximal de listes. Supprimez-en une avant d’en ajouter une autre.",
    duplicate: "Cette demande avait déjà été faite." },
  en: { unavailable: "The service is temporarily unavailable. Try again in a few minutes.", not_found: "We couldn’t find that. Refresh the page and try again.",
    conflict: "The data changed in the meantime. Refresh the page and try again.", too_large: "The content is too large.", generic: "That didn’t work. Please try again.",
    upload_session_expired: "The link to the TV has expired. Enter the TV code and key again.", too_many_lists: "This TV already has the maximum number of lists. Delete one before adding another.",
    duplicate: "This request had already been made." },
};
// Códigos do servidor que dizem o mesmo que uma frase já existente.
const ALIAS = {
  wrong_pair_key: "bad_key", too_many_wrong_keys: "locked", too_many_requests: "rate_limited", unknown_device: "device_not_found", invalid_code: "invalid_device_code",
  invalid_device: "invalid_device_code", unknown_target_device: "device_not_found", invalid_upload_token: "upload_session_expired", duplicate_request: "duplicate",
  admin_disabled: "unavailable", auth_unavailable: "unavailable", auth_keys_unavailable: "unavailable", signing_key_unavailable: "unavailable", internal: "unavailable",
  body_too_large: "too_large", invalid_email: "invalid_input", invalid_fields: "invalid_input", missing_fields: "invalid_input", invalid_name: "invalid_input",
};
const STATUS_KEY = (st) => st === 0 ? "network" : st === 401 ? "unauthorized" : st === 403 ? "forbidden" : st === 404 ? "not_found" : st === 409 ? "conflict"
  : st === 413 ? "too_large" : st === 423 ? "locked" : st === 429 ? "rate_limited" : st >= 500 ? "unavailable" : st === 400 || st === 422 ? "invalid_input" : "generic";
const pick = (k) => { const l = lang(); return (ERR[l] || {})[k] || (BY_STATUS[l] || {})[k] || ERR.pt[k] || BY_STATUS.pt[k]; };
/** Texto para mostrar: aceita o erro (ApiError) ou só o código. Códigos sem frase caem na frase do tipo de resposta. */
export const errText = (x) => {
  const code = typeof x === "string" ? x : (x?.code || "network");
  const hit = pick(code) || (ALIAS[code] && pick(ALIAS[code]));
  if (hit) return hit;
  const st = typeof x === "object" && x ? x.status : Number((/^http_(\d+)$/.exec(code) || [])[1] ?? NaN);
  if (typeof console !== "undefined") console.warn("erro do servidor sem frase própria:", code, st);
  return pick(Number.isFinite(st) ? STATUS_KEY(st) : (code.startsWith("invalid_") || code.startsWith("missing_") ? "invalid_input" : "generic"));
};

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
export const errorState = (e, retryId = "") => `<div class="notice bad state-error"><span>${icon("circle-alert")} ${esc(errText(e || "network"))}</span>${retryId ? `<button class="btn sm" id="${retryId}">${icon("refresh-cw", "sm")}${({ pt: "Tentar de novo", fr: "Réessayer", en: "Try again" })[lang()] || "Tentar de novo"}</button>` : ""}</div>`;
export const busy = (btn, on) => { if (!btn) return; btn.toggleAttribute("disabled", on); btn.setAttribute("aria-busy", on ? "true" : "false"); };

// ───────── tradução dos painéis (Partners/Admin) ─────────
// Os painéis desenham-se em português; aqui cada texto visível (e placeholder/title/aria-label) é trocado pela
// tradução exata do dicionário, também nos desenhos seguintes (MutationObserver). Português fica como está.
export function panelLang() {
  let l = "pt";
  try { l = (localStorage.getItem("mp-lang") || navigator.language || "pt").slice(0, 2); } catch { /* sem armazenamento */ }
  l = ["pt", "fr", "en"].includes(l) ? l : "pt";
  document.documentElement.lang = l;
  return l;
}
export function i18nDom(dicts, patterns = []) {
  const L = panelLang(); const d = dicts[L]; if (!d) return;
  const col = L === "fr" ? 1 : 2;
  const pats = patterns.map((p) => [new RegExp(p[0]), p[col]]);
  const tr = (s) => {
    const t = s.trim(); if (!t) return null;
    if (d[t] != null) return s.replace(t, d[t]);
    for (const [re, to] of pats) if (re.test(t)) return s.replace(t, t.replace(re, to));
    return null;
  };
  const attrs = ["placeholder", "title", "aria-label"];
  const visit = (root) => {
    if (root.nodeType === 3) { const v = tr(root.nodeValue); if (v != null && v !== root.nodeValue) root.nodeValue = v; return; }
    if (root.nodeType !== 1 || root.tagName === "SCRIPT" || root.tagName === "STYLE") return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = root; n; n = w.nextNode()) {
      if (n.nodeType === 3) { if (n.parentNode && /^(SCRIPT|STYLE)$/.test(n.parentNode.tagName)) continue; const v = tr(n.nodeValue); if (v != null && v !== n.nodeValue) n.nodeValue = v; continue; }
      for (const a of attrs) { const x = n.getAttribute(a); if (x) { const v = tr(x); if (v != null && v !== x) n.setAttribute(a, v); } }
    }
  };
  visit(document.body);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "characterData") visit(m.target);
      else m.addedNodes.forEach(visit);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
/** Escolha de língua nos painéis: guarda e volta a desenhar. */
export const langSwitch = () => `<div class="langs" style="display:flex;gap:12px;justify-content:center;margin-top:14px">${["pt", "fr", "en"].map((l) => `<button type="button" class="btn sm ${lang() === l ? "primary" : "ghost"}" data-lang="${l}">${l.toUpperCase()}</button>`).join("")}</div>`;
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-lang]"); if (!b) return;
  try { localStorage.setItem("mp-lang", b.dataset.lang); } catch { /* sem armazenamento */ }
  location.reload();
});

/** QR desenhado aqui (SVG em linha, sem imagens externas nem data: URLs). Fundo branco e margem de 4 módulos. */
export function qrSvg(text, px = 200) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(), m = 4, t = n + 2 * m; let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg class="qr" role="img" aria-label="QR" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${px}" height="${px}" shape-rendering="crispEdges" style="background:#fff;border-radius:8px;display:block;justify-self:center"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
/** Chave do 2FA em grupos de 4, para escrever à mão. */
export const groupSecret = (s) => String(s || "").replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
/** QR + alternativa manual para ativar o 2FA (resposta do Supabase em /factors). */
export function totpBlock(f, who = "") {
  const sec = f?.totp?.secret || "";
  const uri = f?.totp?.uri || `otpauth://totp/MelitoPlayer${who ? ":" + encodeURIComponent(who) : ""}?secret=${sec}&issuer=MelitoPlayer`;
  let qr = ""; try { qr = qrSvg(uri, 200); } catch { /* sem QR: fica só a chave */ }
  return `${qr}<details class="totp-manual"${qr ? "" : " open"}><summary class="faint" style="font-size:var(--t-sm)">Não consigo ler o QR</summary>
    <p class="faint" style="font-size:var(--t-sm);margin:8px 0">Na aplicação de autenticação escolhe "Introduzir chave" e escreve esta chave. Tipo: baseado no tempo, 6 dígitos.</p>
    <div class="row" style="gap:8px;align-items:center"><div class="code-box grow" style="font-size:var(--t-sm);letter-spacing:.04em">${esc(groupSecret(sec))}</div><button type="button" class="btn sm ghost" data-copy-secret="${esc(sec)}">Copiar</button></div></details>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest?.("[data-copy-secret]"); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copySecret); toast("Copiado.", "ok"); } catch { toast("Não deu para copiar.", "bad"); }
});
