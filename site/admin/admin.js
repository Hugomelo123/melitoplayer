// MelitoPlayer Admin — contas individuais, 2 passos obrigatórios, papéis admin/suporte.
// O servidor valida tudo (requireStaff + aal2); a interface só esconde o que o papel não pode fazer.
import { ADMIN, PARTNERS, PATTERNS } from "/assets/i18n-panels.js?v=9fc104ac4e";
import { $, $$, ApiError, Auth, busy, call, confirmDlg, debounce, emptyState, errText, errorState, esc, i18nDom, langSwitch, totpBlock, fmtDate, fmtMoney, fmtNum, icon, normCode, skeleton, toast } from "/assets/core.js?v=067b56d19b";

const root = $("#root");
let TOKEN = null, ROLE = "support";
const isAdmin = () => ROLE === "admin";

// Dispositivo de confiança: segredo aleatório guardado só neste browser (o servidor guarda o resumo).
const DKEY = "mp-admin-device";
const deviceToken = () => { try { return localStorage.getItem(DKEY) || ""; } catch { return ""; } };
const setDevice = (t) => { try { t ? localStorage.setItem(DKEY, t) : localStorage.removeItem(DKEY); } catch { /* ok */ } };
const deviceLabel = () => {
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Linux/.test(ua) ? "Linux" : "Dispositivo";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "browser";
  return `${br} em ${os}`;
};

async function rawApi(action, body = {}) {
  return await call("admin-api", { action, ...body }, { token: await Auth.token(), headers: deviceToken() ? { "x-melito-device": deviceToken() } : {} });
}

async function api(action, body = {}) {
  try { return await rawApi(action, body); }
  catch (e) {
    if (e instanceof ApiError && e.code === "mfa_step_up") {   // ação sensível: pede o código agora e repete
      if (await stepUp()) return await rawApi(action, body);
      throw e;
    }
    if (e instanceof ApiError && e.code === "password_change_required") { renderChangePassword(true); throw e; }
    if (e instanceof ApiError && (e.status === 401 || e.code === "mfa_required")) { Auth.clear(); renderLogin(errText(e)); }
    throw e;
  }
}

const loginShell = (inner) => `<main class="login"><h1 class="sr-only">MelitoPlayer Admin</h1><div class="card">
  <a class="brand" href="/"><img src="/assets/img/simbolo-m-96.webp" alt="" width="37" height="32"><span>MelitoPlayer</span><span class="role">Admin</span></a>${inner}${langSwitch()}</div></main>`;
const eyeToggle = (inp, btn) => { $(btn).onclick = () => { const i = $(inp); const v = i.type === "password"; i.type = v ? "text" : "password"; $(btn).innerHTML = icon(v ? "eye-off" : "eye"); }; };

// ───────── entrada: email + palavra-passe; o código 2FA só num dispositivo novo ─────────
function renderLogin(msg = "") {
  root.innerHTML = loginShell(`
    <form class="panel body grid" id="f">
      <h3>Entrar</h3>${msg ? `<div class="notice bad">${icon("circle-alert")}<span>${esc(msg)}</span></div>` : ""}
      <div class="field"><label for="em">Email</label><div class="ifield">${icon("mail")}<input class="input" id="em" type="email" autocomplete="username" required></div></div>
      <div class="field"><label for="pw">Palavra-passe</label><div class="ifield">${icon("lock")}<input class="input" id="pw" type="password" autocomplete="current-password" required><button type="button" class="act" id="pweye" aria-label="Mostrar palavra-passe">${icon("eye")}</button></div></div>
      <button class="btn primary block lg" id="go">Entrar</button>
      <div class="row" style="justify-content:space-between"><a href="#" id="forgot" class="faint tap" style="font-size:var(--t-sm)">Esqueci-me da palavra-passe</a>
      ${deviceToken() ? `<span class="badge ok" title="Neste browser não é pedido o código de 2 passos">${icon("shield-check", "sm")}Dispositivo de confiança</span>` : ""}</div>
    </form>`);
  eyeToggle("#pw", "#pweye");
  $("#em").focus();
  $("#forgot").onclick = (e) => { e.preventDefault(); renderForgot($("#em").value.trim()); };
  $("#f").onsubmit = async (e) => {
    e.preventDefault(); busy($("#go"), true);
    try {
      await Auth.login($("#em").value.trim(), $("#pw").value, !!deviceToken());
      await afterPassword();
    } catch (err) {
      busy($("#go"), false);
      renderLogin(err.status === 400 ? "Email ou palavra-passe errados." : errText(err));
    }
  };
}

/** Depois da palavra-passe: dispositivo de confiança entra logo; senão pede o código (ou ativa o 2FA). */
async function afterPassword() {
  let w;
  try { w = await rawApi("whoami"); } catch (e) { Auth.clear(); return renderLogin(errText(e)); }
  if (w.mfa === "trusted" || w.mfa === "aal2") return w.must_change_password ? renderChangePassword(true) : boot();
  if (deviceToken()) setDevice("");   // o dispositivo deixou de ser de confiança (expirou, foi revogado ou a palavra-passe mudou)
  const fs = (await Auth.factors(Auth.get().access)).filter((f) => f.status === "verified");
  if (fs.length) renderMfa(fs[0].id, w); else renderEnroll(w);
}

const trustBox = (checked = true) => `<label class="check"><input type="checkbox" id="trust" ${checked ? "checked" : ""}><span>Confiar neste dispositivo durante 90 dias<br><span class="faint" style="font-size:var(--t-xs)">Aqui passas a entrar só com email e palavra-passe. Não marques num computador partilhado.</span></span></label>`;

async function maybeTrust() {
  if (!$("#trust")?.checked) return;
  try { const r = await rawApi("trust_device", { label: deviceLabel() }); setDevice(r.token); Auth.save(Auth.get(), true); }
  catch { toast("Não foi possível guardar este dispositivo. Vais ter de pôr o código na próxima vez.", "warn"); }
}

function renderMfa(factorId, w) {
  root.innerHTML = loginShell(`<form class="panel body grid" id="f">
    <h3>Código de 2 passos</h3><p class="muted">Escreve o código de 6 dígitos da tua aplicação de autenticação.</p>
    <div class="field"><label for="otp">Código</label><input class="input code" id="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div>
    ${trustBox()}
    <button class="btn primary block lg" id="go">Entrar</button>
    <a href="#" id="lost" class="faint" style="font-size:var(--t-sm)">Perdi o acesso à aplicação de autenticação</a></form>`);
  $("#otp").focus();
  $("#lost").onclick = (e) => { e.preventDefault(); renderRecoveryCode(); };
  $("#f").onsubmit = async (e) => {
    e.preventDefault(); busy($("#go"), true);
    try {
      await Auth.verifyTotp(Auth.get().access, factorId, $("#otp").value.trim());
      await maybeTrust();
      if (w?.must_change_password) return renderChangePassword(true);
      if (w && !w.recovery_codes_left) return renderRecoveryCodes(true);
      await boot();
    } catch { toast("Código errado.", "bad"); busy($("#go"), false); $("#otp").select(); }
  };
}

async function renderEnroll(w) {
  const f = await Auth.enrollTotp(Auth.get().access);
  root.innerHTML = loginShell(`<form class="panel body grid" id="f">
    <h3>Ativar verificação em 2 passos</h3><p class="muted">Lê o código QR com uma aplicação de autenticação (Google Authenticator, Microsoft Authenticator, 1Password…) e escreve o código que aparece. Só se faz uma vez.</p>
    ${totpBlock(f, Auth.get()?.email || "")}
    <div class="field"><label for="otp">Código</label><input class="input code" id="otp" inputmode="numeric" maxlength="6" required></div>
    ${trustBox()}
    <button class="btn primary block lg" id="go">Ativar e continuar</button></form>`);
  $("#f").onsubmit = async (e) => {
    e.preventDefault(); busy($("#go"), true);
    try {
      await Auth.verifyTotp(Auth.get().access, f.id, $("#otp").value.trim());
      await maybeTrust();
      if (w?.must_change_password) return renderChangePassword(true, true);
      return renderRecoveryCodes(true);
    } catch { toast("Código errado.", "bad"); busy($("#go"), false); }
  };
}

/** Palavra-passe nova (obrigatória com a temporária; também em "Minha conta" e na recuperação). */
function renderChangePassword(forced, thenCodes = false) {
  root.innerHTML = loginShell(`<form class="panel body grid" id="f">
    <h3>${forced ? "Escolhe a tua palavra-passe" : "Palavra-passe nova"}</h3>
    <p class="muted">${forced ? "Estás a usar uma palavra-passe temporária. Escolhe uma só tua para continuar." : "A partir de agora entras com esta palavra-passe."} Pelo menos 12 caracteres; uma frase fácil de lembrar funciona bem.</p>
    <div class="field"><label for="p1">Palavra-passe nova</label><div class="ifield">${icon("lock")}<input class="input" id="p1" type="password" autocomplete="new-password" minlength="12" required><button type="button" class="act" id="e1" aria-label="Mostrar">${icon("eye")}</button></div></div>
    <div class="field"><label for="p2">Repetir</label><div class="ifield">${icon("lock")}<input class="input" id="p2" type="password" autocomplete="new-password" minlength="12" required></div></div>
    <p class="faint" style="font-size:var(--t-xs)">Ao mudar, os outros dispositivos de confiança e sessões terminam.</p>
    <button class="btn primary block lg" id="go">Guardar e continuar</button></form>`);
  eyeToggle("#p1", "#e1");
  $("#p1").focus();
  $("#f").onsubmit = async (e) => {
    e.preventDefault();
    if ($("#p1").value !== $("#p2").value) return toast("As duas palavras-passe não são iguais.", "bad");
    busy($("#go"), true);
    try {
      await api("change_password", { password: $("#p1").value });
      setDevice("");   // os dispositivos de confiança antigos deixaram de valer: este volta a ser marcado já
      if (Auth.aal(await Auth.token()) === "aal2") { try { const r = await rawApi("trust_device", { label: deviceLabel() }); setDevice(r.token); Auth.save(Auth.get(), true); } catch { /* fica sem confiança */ } }
      toast("Palavra-passe guardada.", "ok");
      const w = await rawApi("whoami");
      if (thenCodes || !w.recovery_codes_left) return renderRecoveryCodes(true);
      await boot();
    } catch (err) { busy($("#go"), false); if (err.code !== "mfa_step_up") toast(errText(err), "bad"); }
  };
}

/** Códigos de recuperação: mostrados uma só vez. */
async function renderRecoveryCodes(onboarding) {
  let codes;
  try { codes = (await api("recovery_codes")).codes; } catch (e) { if (onboarding) return boot(); throw e; }
  const html = `<div class="panel body grid">
    <h3>Códigos de recuperação</h3>
    <p class="muted">Se perderes o telemóvel com a aplicação de autenticação, entras com a palavra-passe e um destes códigos. Cada um serve uma vez. Guarda-os fora do computador (papel ou gestor de palavras-passe). Não voltam a aparecer.</p>
    <div class="code-box" style="display:grid;grid-template-columns:1fr 1fr;gap:6px 18px;font-size:var(--t-md)">${codes.map((c) => `<span>${esc(c)}</span>`).join("")}</div>
    <div class="row"><button class="btn" id="cp">${icon("copy", "sm")}Copiar</button><button class="btn" id="dl">${icon("download", "sm")}Descarregar .txt</button></div>
    <button class="btn primary block lg" id="go">Já guardei os códigos</button></div>`;
  if (onboarding) root.innerHTML = loginShell(html); else $("#view").innerHTML = `<div style="max-width:560px">${html}</div>`;
  const txt = `MelitoPlayer Admin — códigos de recuperação (${new Date().toLocaleDateString("pt-PT")})\n${codes.join("\n")}\n`;
  $("#cp").onclick = async () => { try { await navigator.clipboard.writeText(txt); toast("Copiados.", "ok"); } catch { toast("Não deu para copiar.", "bad"); } };
  $("#dl").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" })); a.download = "melitoplayer-codigos-recuperacao.txt"; a.click(); };
  $("#go").onclick = () => onboarding ? boot() : route();
}

/** Ação sensível num dispositivo de confiança: confirma com o código agora (eleva a sessão). */
async function stepUp() {
  const fs = (await Auth.factors(Auth.get().access)).filter((f) => f.status === "verified");
  if (!fs.length) { toast("Ativa primeiro a verificação em 2 passos.", "bad"); return false; }
  const code = await confirmDlg({ title: "Confirmar com o código", body: "Por segurança, esta ação pede o código de 2 passos da tua aplicação de autenticação.", ok: "Confirmar", input: { label: "Código de 6 dígitos", max: 6, required: true } });
  if (!code) return false;
  try { await Auth.verifyTotp(Auth.get().access, fs[0].id, code.replace(/\s/g, "")); return true; }
  catch { toast("Código errado.", "bad"); return false; }
}

// ───────── recuperar o acesso ─────────
function renderForgot(email = "") {
  root.innerHTML = loginShell(`<form class="panel body grid" id="f">
    <h3>Recuperar a palavra-passe</h3><p class="muted">Enviamos um link para o teu email. Ao abri-lo, confirmas com o código de 2 passos e escolhes uma palavra-passe nova.</p>
    <div class="field"><label for="em">Email</label><div class="ifield">${icon("mail")}<input class="input" id="em" type="email" autocomplete="username" required value="${esc(email)}"></div></div>
    <button class="btn primary block lg" id="go">Enviar link</button><a href="#" id="back" class="faint" style="font-size:var(--t-sm)">Voltar</a></form>`);
  $("#back").onclick = (e) => { e.preventDefault(); renderLogin(); };
  $("#f").onsubmit = async (e) => {
    e.preventDefault(); busy($("#go"), true);
    try { await Auth.req(`/recover?redirect_to=${encodeURIComponent(location.origin + "/admin/")}`, { email: $("#em").value.trim(), redirect_to: location.origin + "/admin/" }); } catch { /* a resposta é sempre a mesma */ }
    root.innerHTML = loginShell(`<div class="panel body grid"><h3>Vê o teu email</h3><p class="muted">Se o email for de uma conta da equipa, chega um link dentro de minutos. O link só funciona uma vez.</p><button class="btn block" id="back">Voltar</button></div>`);
    $("#back").onclick = () => renderLogin();
  };
}

/** Link de recuperação aberto: confirma o 2FA (ou usa um código de recuperação) e define a palavra-passe nova. */
async function recoveryFromLink() {
  let w; try { w = await rawApi("whoami"); } catch (e) { Auth.clear(); return renderLogin(errText(e)); }
  const fs = (await Auth.factors(Auth.get().access)).filter((f) => f.status === "verified");
  if (!fs.length) return renderEnroll({ ...w, must_change_password: true });
  root.innerHTML = loginShell(`<form class="panel body grid" id="f">
    <h3>Confirmar que és tu</h3><p class="muted">Código de 6 dígitos da aplicação de autenticação. Depois escolhes a palavra-passe nova.</p>
    <div class="field"><label for="otp">Código</label><input class="input code" id="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div>
    <button class="btn primary block lg" id="go">Continuar</button>
    <a href="#" id="lost" class="faint" style="font-size:var(--t-sm)">Perdi o acesso à aplicação de autenticação</a></form>`);
  $("#otp").focus();
  $("#lost").onclick = (e) => { e.preventDefault(); renderRecoveryCode(true); };
  $("#f").onsubmit = async (e) => {
    e.preventDefault(); busy($("#go"), true);
    try { await Auth.verifyTotp(Auth.get().access, fs[0].id, $("#otp").value.trim()); renderChangePassword(false); }
    catch { toast("Código errado.", "bad"); busy($("#go"), false); }
  };
}

/** Sem a aplicação de autenticação: palavra-passe (já feita) + um código de recuperação -> 2FA novo. */
function renderRecoveryCode(fromLink = false) {
  root.innerHTML = loginShell(`<form class="panel body grid" id="f">
    <h3>Usar um código de recuperação</h3><p class="muted">Escreve um dos códigos que guardaste quando ativaste a verificação em 2 passos. A seguir ativas a aplicação de autenticação de novo${fromLink ? " e escolhes a palavra-passe nova" : ""}.</p>
    <div class="field"><label for="rc">Código de recuperação</label><input class="input code" id="rc" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXXX-XXXXX" required></div>
    <button class="btn primary block lg" id="go">Continuar</button><a href="#" id="back" class="faint" style="font-size:var(--t-sm)">Voltar</a></form>`);
  $("#back").onclick = (e) => { e.preventDefault(); renderLogin(); };
  $("#f").onsubmit = async (e) => {
    e.preventDefault(); busy($("#go"), true);
    try {
      await rawApi("mfa_reset_with_code", { code: $("#rc").value });
      toast("Código aceite. Ativa agora a aplicação de autenticação.", "ok");
      const w = await rawApi("whoami");
      renderEnroll({ ...w, must_change_password: w.must_change_password || fromLink });
    } catch (err) { busy($("#go"), false); toast(errText(err), "bad"); }
  };
}

async function boot() {
  TOKEN = await Auth.token();
  if (!TOKEN) return renderLogin();
  let w;
  try { w = await rawApi("whoami"); } catch (e) {
    // Conta de parceiro no mesmo browser: recusa legítima (403 not_staff). Não fecha a sessão dela.
    if (e instanceof ApiError && e.code === "not_staff") {
      root.innerHTML = `<main class="login"><h1 class="sr-only">MelitoPlayer Admin</h1><div class="card"><div class="panel body grid">
        <div class="notice bad">${icon("circle-alert")}<span>${esc(errText(e))}</span></div>
        <button class="btn primary block" id="other">Entrar com outra conta</button>
        <a class="btn block" href="/parceiros/painel/">Ir para o painel Partners</a></div></div></main>`;
      $("#other").addEventListener("click", () => { Auth.clear(); renderLogin(); });
      return;
    }
    Auth.clear(); return renderLogin(e?.code ? errText(e) : "");
  }
  if (w.mfa === "aal1") return afterPassword();
  if (w.must_change_password) return renderChangePassword(true);
  ROLE = w.actor.role;
  shell(); route();
}

// ───────── estrutura (Design Kit: barra lateral, barra superior, barra inferior no telemóvel) ─────────
const NAV = [
  ["", "house", "Visão geral"], ["aparelhos", "tv", "Aparelhos"], ["parceiros", "users", "Parceiros"],
  ["encomendas", "receipt", "Créditos e pagamentos"], ["escaloes", "package", "Escalões e preços"], ["mensagens", "megaphone", "Comunicações"],
  ["definicoes", "settings", "Definições"], ["versoes", "download", "Versões e OTA"], ["saude", "activity", "Monitorização"], ["desempenho", "cpu", "Desempenho", "admin"],
  ["auditoria", "history", "Auditoria"], ["equipa", "shield-check", "Equipa", "admin"], ["conta", "user-cog", "Minha conta"],
];
const SUB = {
  "": "Resumo do sistema, das operações e dos pagamentos.", aparelhos: "Todas as TVs registadas e as suas licenças.", parceiros: "Parceiros, subs, escalões e aprovações.",
  encomendas: "Compras de créditos dos parceiros.", escaloes: "Packs, preços e benefícios. O site e os painéis leem daqui.", mensagens: "Mensagens para as TVs.",
  definicoes: "Valores do sistema. Cada alteração fica na auditoria.", versoes: "Atualizações da app nas três origens.", saude: "Falhas, listas e tarefas agendadas.", desempenho: "Métricas reais das TVs durante uma monitorização temporária.",
  auditoria: "Quem fez o quê, e quando.", equipa: "Contas da equipa e papéis.", conta: "A tua conta.",
};
function shell() {
  const items = NAV.filter((n) => n[3] !== "admin" || isAdmin());
  const nav = items.map(([h, ic, l]) => `<a href="#/${h}" data-h="${h}">${icon(ic)}${esc(l)}</a>`).join("");
  const email = Auth.get()?.user?.email || "";
  const ini = (email[0] || "A").toUpperCase() + (email.split("@")[0][1] || "").toUpperCase();
  const roleTxt = isAdmin() ? "Administrador" : "Suporte (só leitura)";
  const brand = `<img src="/assets/img/simbolo-m-96.webp" alt="" width="37" height="32"><span>MelitoPlayer</span><span class="role">Admin</span>`;
  root.innerHTML = `<div class="app">
    <aside class="side"><a class="brand" href="#/">${brand}</a>
      ${globalThis.MELITO_CONFIG?.env === "dev" ? `<span class="badge warn env">desenvolvimento</span>` : ""}
      <nav class="nav">${nav}</nav>
      <div class="who"><span class="avatar">${esc(ini)}</span><div class="grow"><strong>${esc(email)}</strong><span class="faint">${roleTxt}</span></div></div></aside>
    <div class="main"><header class="top">
      <a class="brand tbrand" href="#/">${brand}</a>
      <form class="search ifield" id="qs" role="search">${icon("search")}<input class="input" id="qsi" placeholder="Código do aparelho (Enter)" aria-label="Abrir aparelho pelo código" autocomplete="off" autocapitalize="characters" spellcheck="false"></form>
      <span class="spacer"></span>
      <a class="ibtn" href="#/" aria-label="Alertas">${icon("bell")}<span class="dot" id="bdot" hidden></span></a>
      <button class="acct desk" id="acct" aria-haspopup="menu" aria-expanded="false" aria-label="Conta"><span class="avatar">${esc(ini)}</span>${icon("chevron-down", "sm")}</button>
      <div class="menu-pop" id="acctmenu" role="menu" hidden><div class="head"><strong>${esc(email)}</strong><div class="faint">${roleTxt}</div></div>
        <a href="#/conta" role="menuitem">${icon("user-cog", "sm")}Minha conta</a><button id="out" role="menuitem">${icon("log-out", "sm")}Sair</button></div>
    </header>
      <main class="content"><div class="page-head"><div><h1 id="title"></h1><p id="sub"></p></div><div id="phx" class="row"></div></div><div id="view" class="vgrid"></div></main></div>
    <nav class="bottomnav"><a href="#/" data-h="">${icon("house")}Início</a><a href="#/aparelhos" data-h="aparelhos">${icon("tv")}Aparelhos</a><a href="#/parceiros" data-h="parceiros">${icon("users")}Parceiros</a><a href="#/encomendas" data-h="encomendas">${icon("receipt")}Pagamentos</a><a href="#" id="more">${icon("menu")}Mais</a></nav>
    <div class="drawer" id="drawer" role="dialog" aria-label="Menu"><div class="shade"></div><div class="sheet"><div class="grab"></div><nav class="nav">${nav}<button class="btn ghost" id="out2" style="justify-content:flex-start">${icon("log-out")}Sair</button></nav></div></div></div>`;
  const out = async () => { await Auth.logout(); renderLogin(); };
  $("#out").onclick = out; $("#out2").onclick = out;
  $("#more").onclick = (e) => { e.preventDefault(); $("#drawer").classList.add("open"); };
  $("#drawer").onclick = (e) => { if (e.target.closest(".shade") || e.target.closest("a")) $("#drawer").classList.remove("open"); };
  const menu = $("#acctmenu");
  $("#acct").onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; $("#acct").setAttribute("aria-expanded", String(!menu.hidden)); };
  document.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest("#acctmenu")) { menu.hidden = true; $("#acct").setAttribute("aria-expanded", "false"); } });
  $("#qs").onsubmit = (e) => { e.preventDefault(); const c = normCode($("#qsi").value); if (c) location.hash = `#/aparelho/${encodeURIComponent(c)}`; else toast(errText("invalid_device_code"), "bad"); };
}
const V = {};
function route() {
  const [, page = "", arg = ""] = (location.hash || "#/").split("?")[0].split("/");
  $$("[data-h]").forEach((a) => (a.dataset.h === page ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const label = (NAV.find((n) => n[0] === page) || [, , page === "aparelho" ? "Aparelho" : page === "parceiro" ? "Parceiro" : "Visão geral"])[2];
  $("#title").textContent = label; $("#sub").textContent = SUB[page] ?? ""; $("#phx").innerHTML = "";
  document.title = `${label} · MelitoPlayer Admin`;
  $("#view").innerHTML = skeleton(5);
  (V[page] || V[""])(decodeURIComponent(arg)).catch((e) => { $("#view").innerHTML = errorState(e, "retry"); $("#retry")?.addEventListener("click", route); });
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
const stat = (ic, v, l, go) => go ? `<a class="stat" href="#/${go}"><span class="ic">${icon(ic)}</span><span><span class="v">${esc(v)}</span><span class="l">${esc(l)}</span></span></a>`
  : `<div class="stat"><span class="ic">${icon(ic)}</span><span><span class="v">${esc(v)}</span><span class="l">${esc(l)}</span></span></div>`;
const kpi = (v, l, go, ic = "activity") => stat(ic, v, l, go);
const bindKpis = () => {};
const ro = () => isAdmin() ? "" : "disabled title='Só administradores'";
const dlgForm = (title, inner, ok = "Guardar") => new Promise((resolve) => {
  const d = document.createElement("dialog"); d.className = "dlg";
  d.innerHTML = `<form method="dialog"><header><h3>${esc(title)}</h3></header><div class="body">${inner}</div><footer><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">${esc(ok)}</button></footer></form>`;
  document.body.append(d); d.showModal();
  d.addEventListener("close", () => { const r = d.returnValue === "ok" ? Object.fromEntries([...d.querySelectorAll("[name]")].map((i) => [i.name, i.type === "checkbox" ? i.checked : i.value])) : null; d.remove(); resolve(r); });
});
const run = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg, "ok"); route(); return r; } catch (e) { toast(errText(e), "bad"); } };

// ───────── visão geral ─────────
const ALERTS = { clones_7d: "Suspeitas de cópia (7 dias)", crashes_24h: "Falhas da app (24 h)", price_mismatch_7d: "Preço do Stripe diferente do configurado", list_failures_7d: "Listas que falharam na TV (7 dias)", payment_issues_30d: "Disputas ou pagamentos com valor errado", orders_to_validate: "Encomendas à espera de validação", partners_pending: "Parceiros à espera de aprovação" };
const ALERT_GO = { orders_to_validate: "encomendas", partners_pending: "parceiros", crashes_24h: "saude", list_failures_7d: "saude", clones_7d: "aparelhos" };
V[""] = async () => {
  const o = await api("overview");
  const d = o.devices, r = o.revenue, c = o.credits;
  const dot = $("#bdot"); if (dot) { dot.hidden = !o.alerts.length; dot.textContent = String(o.alerts.length); }
  const series = (o.revenue_series || []).map((x) => Number(x.b2c_cents) + Number(x.b2b_cents));
  const total30 = Number(r.b2c_30d_cents) + Number(r.b2b_30d_cents);
  const rate = o.conversion.rate;
  $("#phx").innerHTML = `<button class="btn" id="rf">${icon("refresh-cw", "sm")}Atualizar</button>`;
  $("#view").innerHTML = `
   ${o.alerts.length ? `<div class="grid" style="gap:10px">${o.alerts.map((a) => `<a class="notice warn" href="#/${ALERT_GO[a.kind] || ""}" style="text-decoration:none">${icon("triangle-alert")}<span class="grow">${esc(ALERTS[a.kind] || a.kind)}: <strong>${fmtNum(a.value)}</strong></span>${icon("chevron-right", "sm")}</a>`).join("")}</div>` : `<div class="notice ok">${icon("circle-check")}<span>Sem alertas.</span></div>`}
   <div class="stats">${stat("monitor", fmtNum(d.registered), "Aparelhos registados", "aparelhos")}${stat("badge-check", fmtNum(d.paying), "Licenças pagas", "aparelhos?f=paid")}
     ${stat("flask-conical", fmtNum(d.trial), "Em teste", "aparelhos?f=trial")}${stat("users-round", fmtNum(o.partners.partners), "Parceiros ativos", "parceiros")}</div>
   <div class="ovgrid">
    <div class="panel"><header><h3>${icon("chart-line")}Pagamentos recebidos (30 dias)</h3></header><div class="body">
      <div class="big-num">${fmtMoney(total30)}</div>
      ${chart(series)}
      <div class="legend faint"><span>${esc(fmtDateShort(o.revenue_series?.[0]?.day))}</span><span>Hoje</span></div>
      <div class="rows" style="margin-top:8px">
        <div class="rrow"><span class="k">Clientes (B2C)</span><span class="v num">${fmtMoney(Number(r.b2c_30d_cents))} <span class="faint">· total ${fmtMoney(Number(r.b2c_paid_cents))}</span></span></div>
        <div class="rrow"><span class="k">Parceiros (créditos)</span><span class="v num">${fmtMoney(Number(r.b2b_30d_cents))} <span class="faint">· total ${fmtMoney(Number(r.b2b_paid_cents))}</span></span></div>
        <div class="rrow"><span class="k">Reembolsado</span><span class="v num">${fmtMoney(Number(r.b2c_refunded_cents) + Number(r.b2b_refunded_cents))}</span></div></div>
      <p class="faint" style="font-size:var(--t-xs);margin-top:10px">${esc(o.note)}</p></div></div>
    <div class="panel"><header><h3>${icon("layers")}Créditos</h3></header><div class="body rows">
      <div class="rrow"><span class="k">Emitidos</span><span class="v num">${fmtNum(c.issued)}</span></div><div class="rrow"><span class="k">Gastos em ativações</span><span class="v num">${fmtNum(c.consumed)}</span></div>
      <div class="rrow"><span class="k">Em saldo nos parceiros</span><span class="v num">${fmtNum(c.in_circulation)}</span></div>
      <div class="rrow"><span class="k">Online (24 h)</span><span class="v num"><a href="#/aparelhos?f=online">${fmtNum(d.online_24h)}</a></span></div>
      <div class="rrow"><span class="k">A expirar (7 dias)</span><span class="v num"><a href="#/aparelhos?f=expiring">${fmtNum(d.expiring_7d)}</a></span></div></div></div>
    <div class="panel"><header><h3>Conversão teste → pago</h3></header><div class="body donut-wrap">${donut(rate)}
      <p class="faint" style="font-size:var(--t-xs);text-align:center">${fmtNum(o.conversion.converted)} de ${fmtNum(o.conversion.with_trial)} aparelhos com teste passaram a uma licença paga.</p></div></div>
   </div>
   <div class="panel"><header><h3>${icon("download")}Versões da app (30 dias)</h3><a class="btn ghost sm" href="#/versoes">OTA</a></header><div class="list-rows">${o.versions.map((v) => `<div class="list-row"><span class="grow mono">${esc(v.version)}</span><span class="num">${fmtNum(v.n)}</span></div>`).join("") || "<div class='body faint'>Sem dados.</div>"}</div></div>`;
  $("#rf").onclick = route;
};
const fmtDateShort = (s) => s ? new Date(`${s}T12:00:00`).toLocaleDateString("pt-PT", { day: "2-digit", month: "short" }) : "";
// Gráfico de área simples (SVG, sem bibliotecas). Valores reais; sem dados mostra a linha a zero.
function chart(vals) {
  const W = 600, H = 150, P = 6;
  if (!vals.length) return "";
  const max = Math.max(1, ...vals);
  const pts = vals.map((v, i) => [P + (i * (W - 2 * P)) / Math.max(1, vals.length - 1), H - P - (v / max) * (H - 2 * P)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${H - P} L${pts[0][0].toFixed(1)},${H - P} Z`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Pagamentos por dia nos últimos 30 dias">
    <defs><linearGradient id="cg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#1a86f0" stop-opacity=".35"/><stop offset="1" stop-color="#1a86f0" stop-opacity="0"/></linearGradient></defs>
    ${[0.25, 0.5, 0.75].map((f) => `<line x1="0" x2="${W}" y1="${(H * f).toFixed(1)}" y2="${(H * f).toFixed(1)}" stroke="#1f2a38" stroke-width="1"/>`).join("")}
    <path d="${area}" fill="url(#cg)"/><path d="${line}" fill="none" stroke="#4aa6ff" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
function donut(rate) {
  const pct = rate == null ? null : Math.round(rate * 100);
  const C = 2 * Math.PI * 42, f = pct == null ? 0 : (pct / 100) * C;
  return `<svg class="donut" viewBox="0 0 100 100" role="img" aria-label="Conversão ${pct == null ? "sem dados" : `${pct} %`}">
    <circle cx="50" cy="50" r="42" fill="none" stroke="#1f2a38" stroke-width="9"/>
    <circle cx="50" cy="50" r="42" fill="none" stroke="#2a95ff" stroke-width="9" stroke-linecap="round" stroke-dasharray="${f.toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)"/>
    <text x="50" y="55" text-anchor="middle" fill="#f1f4f8" font-size="18" font-weight="650" font-family="Instrument Sans, sans-serif">${pct == null ? "—" : `${pct}%`}</text></svg>`;
}

// ───────── aparelhos ─────────
const DF = [["all", "Todos"], ["online", "Online 24 h"], ["paid", "Pagos"], ["lifetime", "Vitalícios"], ["trial", "Em teste"], ["expiring", "A expirar"], ["inactive", "Sem licença"], ["partner", "De parceiros"], ["blocked", "Bloqueados"]];
const kindTxt = (k) => ({ trial: "Teste", annual: "Anual", lifetime: "Vitalícia" }[k] || "Sem licença");
V.aparelhos = async () => {
  let filter = new URLSearchParams(location.hash.split("?")[1] || "").get("f") || "all", q = "", cursor = null;
  $("#view").innerHTML = `<div class="toolbar"><input class="input grow" id="q" type="search" placeholder="Pesquisar código"></div>
    <div class="chips" id="cf">${DF.map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${k === filter}">${l}</button>`).join("")}</div>
    <div class="panel"><div id="l"></div><div class="body" id="m" hidden><button class="btn block" id="more2">Carregar mais</button></div></div>`;
  const load = async (reset) => {
    if (reset) { cursor = null; $("#l").innerHTML = skeleton(8); }
    const r = await api("devices", { filter, q, cursor, limit: 50 });
    const rows = r.devices.map((d) => `<tr class="click" data-c="${esc(d.device_code)}"><td class="mono">${esc(d.device_code)}<div class="faint" style="font-family:var(--font)">${esc(d.model || "")}</div></td>
      <td>${d.status === "blocked" ? `<span class="badge bad">Bloqueado</span>` : `<span class="badge ${d.kind === "trial" ? "info" : d.kind ? "ok" : ""}">${kindTxt(d.kind)}</span>`}</td>
      <td data-hide-sm>${d.ends_at ? fmtDate(d.ends_at) : d.kind === "lifetime" ? "∞" : "—"}</td><td data-hide-sm>${d.partner_code ? `<span class="badge plain">${esc(d.partner_code)}</span>` : `<span class="faint">direto</span>`}</td>
      <td data-hide-sm class="faint">${esc(d.app_version || "—")}</td><td data-hide-sm class="faint">${fmtDate(d.last_seen_at, true)}</td></tr>`).join("");
    if (reset) $("#l").innerHTML = r.devices.length ? `<div class="table-wrap"><table class="t cards"><thead><tr><th>Aparelho</th><th>Licença</th><th>Fim</th><th>Parceiro</th><th>Versão</th><th>Última ligação</th></tr></thead><tbody>${rows}</tbody></table></div>` : emptyState("tv", "Nenhum aparelho neste filtro");
    else $("#l tbody").insertAdjacentHTML("beforeend", rows);
    cursor = r.next_cursor; $("#m").hidden = !cursor;
    $$("#l tr.click").forEach((tr) => tr.onclick = () => (location.hash = `#/aparelho/${encodeURIComponent(tr.dataset.c)}`));
  };
  $("#cf").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; filter = b.dataset.f; $$("#cf .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); load(true); };
  $("#q").oninput = debounce(() => { q = $("#q").value.trim(); load(true); }, 300);
  $("#more2").onclick = () => load(false);
  await load(true);
};
V.aparelho = async (code) => {
  const r = await api("device", { device_code: code }); const d = r.device;
  $("#view").innerHTML = `<div class="row"><a class="btn ghost sm" href="#/aparelhos">${icon("chevron-left", "sm")}Aparelhos</a></div>
  <div class="split"><div class="grid">
   <div class="panel"><header><h3 class="mono">${esc(d.device_code)}</h3>${d.status === "blocked" ? `<span class="badge bad">Bloqueado</span>` : `<span class="badge ${d.kind ? "ok" : ""}">${kindTxt(d.kind)}</span>`}</header><div class="body"><dl class="kv">
     <dt>Licença</dt><dd>${kindTxt(d.kind)}${d.ends_at ? ` até ${fmtDate(d.ends_at)}` : ""}</dd><dt>Modelo</dt><dd>${esc(d.model || "—")}</dd><dt>Versão</dt><dd>${esc(d.app_version || "—")}</dd>
     <dt>Registado</dt><dd>${fmtDate(d.created_at)}</dd><dt>Última ligação</dt><dd>${fmtDate(d.last_seen_at, true)}</dd>
     <dt>Parceiro</dt><dd>${r.partner ? `<a href="#/parceiro/${r.partner.id}">${esc(r.partner.name)} (${esc(r.partner.code)})</a>` : "Cliente direto"}</dd>
     ${d.block_reason ? `<dt>Motivo do bloqueio</dt><dd>${esc(d.block_reason)}</dd>` : ""}</dl></div></div>
   <div class="panel"><header><h3>Licenças</h3></header><div class="table-wrap"><table class="t"><tbody>${r.licenses.map((l) => `<tr><td>${kindTxt(l.kind)} <span class="faint">· ${esc({ trial: "teste", payment: "pagamento", reseller: "parceiro", manual: "oferta" }[l.source] || l.source)}${l.partner_code ? ` ${esc(l.partner_code)}` : ""}</span>${l.revoked_at ? `<div class="faint">Revogada: ${esc(l.revoked_reason || "")}</div>` : ""}</td>
      <td class="faint">${fmtDate(l.starts_at)} → ${l.ends_at ? fmtDate(l.ends_at) : "∞"}</td><td>${l.revoked_at ? `<span class="badge">revogada</span>` : isAdmin() && l.kind !== "trial" ? `<button class="btn sm ghost danger" data-rv="${l.id}">Revogar</button>` : ""}</td></tr>`).join("")}</tbody></table></div></div>
   <div class="panel"><header><h3>Listas (só nomes e estados)</h3></header>${r.lists.length ? `<div class="list-rows">${r.lists.map((l) => `<div class="list-row"><span class="grow">${esc(l.name)} <span class="faint">${esc(l.source_type)}</span></span><span class="badge">${esc(l.status)}</span></div>`).join("")}</div>` : `<div class="body faint">Sem listas enviadas pelo site.</div>`}</div>
   <div class="panel"><header><h3>Eventos</h3></header><div class="table-wrap"><table class="t"><tbody>${r.events.slice(0, 25).map((e) => `<tr><td class="mono" style="font-size:var(--t-xs)">${esc(e.type)}</td><td class="faint">${fmtDate(e.created_at, true)}</td></tr>`).join("")}</tbody></table></div></div>
  </div><div class="grid">
   <div class="panel"><header><h3>Ações</h3></header><div class="body grid">
     <button class="btn" id="g1" ${ro()}>${icon("badge-check", "sm")}Oferecer licença</button>
     <button class="btn" id="tr" ${ro()}>${icon("refresh-cw", "sm")}Transferir para outra TV</button>
     <button class="btn" id="msg" ${ro()}>${icon("send", "sm")}Mensagem para esta TV</button>
     ${d.status === "blocked" ? `<button class="btn" id="ub" ${ro()}>Desbloquear</button>` : `<button class="btn danger" id="bl" ${ro()}>${icon("ban", "sm")}Bloquear</button>`}</div></div>
   <form class="panel" id="nf"><header><h3>Notas internas</h3></header><div class="body grid">
     ${r.notes.map((n) => `<div style="font-size:var(--t-sm)"><div>${esc(n.note)}</div><div class="faint" style="font-size:var(--t-xs)">${esc(n.actor)} · ${fmtDate(n.created_at, true)}</div></div>`).join("")}
     <textarea class="input" id="nt" maxlength="1000" placeholder="Nova nota (não se pode apagar)"></textarea><button class="btn" ${ro()}>Adicionar nota</button></div></form>
   ${r.payments.length ? `<div class="panel"><header><h3>Pagamentos</h3></header><div class="list-rows">${r.payments.map((p) => `<div class="list-row"><span class="grow">${esc(p.plan)} · ${fmtDate(p.created_at)}</span><span class="num">${fmtMoney(p.amount_cents, (p.currency || "eur").toUpperCase())}</span><span class="badge">${esc(p.status)}</span></div>`).join("")}</div></div>` : ""}
  </div></div>`;
  const c = d.device_code;
  $("#nf").onsubmit = (e) => { e.preventDefault(); const note = $("#nt").value.trim(); if (note.length >= 3) run(() => api("device_note", { device_code: c, note }), "Nota adicionada."); };
  $("#g1").onclick = async () => { const f = await dlgForm("Oferecer licença", `<div class="field"><label>Tipo</label><select class="input" name="kind"><option value="annual">Dias</option><option value="lifetime">Vitalícia</option></select></div><div class="field"><label>Dias (se não for vitalícia)</label><input class="input" name="days" type="number" min="1" max="400" value="30"></div><div class="field"><label>Motivo</label><input class="input" name="reason" required minlength="3"></div>`, "Oferecer"); if (f) run(() => api("grant", { device_code: c, kind: f.kind, days: Number(f.days), reason: f.reason }), "Licença oferecida."); };
  $("#tr").onclick = async () => { const f = await dlgForm("Transferir licença", `<p class="muted">A licença sai desta TV e passa para a outra. Usar quando a TV avariou.</p><div class="field"><label>Código da TV nova</label><input class="input code" name="to" required></div>`, "Transferir"); if (f) { const to = normCode(f.to); if (!to) return toast(errText("invalid_device_code"), "bad"); run(() => api("transfer", { device_code: c, to_code: to }), "Transferida."); } };
  $("#msg").onclick = async () => { const f = await dlgForm("Mensagem para esta TV", `<div class="field"><label>Título</label><input class="input" name="title" maxlength="60" required></div><div class="field"><label>Texto</label><textarea class="input" name="body" maxlength="280" required></textarea></div><div class="field"><label>Formato</label><select class="input" name="style"><option value="dialog">Janela</option><option value="banner">Faixa</option></select></div>`, "Enviar"); if (f) run(() => api("message_send_device", { device_code: c, ...f }), "Enviada."); };
  $("#bl")?.addEventListener("click", async () => { const reason = await confirmDlg({ title: "Bloquear aparelho", body: "A app deixa de funcionar nesta TV na próxima verificação.", ok: "Bloquear", danger: true, input: { label: "Motivo", required: true } }); if (reason) run(() => api("block", { device_code: c, reason }), "Bloqueado."); });
  $("#ub")?.addEventListener("click", () => run(() => api("unblock", { device_code: c }), "Desbloqueado."));
  $$("[data-rv]").forEach((b) => b.onclick = async () => { const reason = await confirmDlg({ title: "Revogar licença", body: "Não devolve créditos ao parceiro (para isso usa a anulação).", ok: "Revogar", danger: true, input: { label: "Motivo", required: true } }); if (reason) run(() => api("revoke_license", { license_id: b.dataset.rv, reason }), "Revogada."); });
};

// ───────── parceiros ─────────
const ST = { active: ["ok", "Ativo"], pending: ["warn", "Pendente"], blocked: ["bad", "Suspenso"] };
V.parceiros = async () => {
  let status = null, q = "";
  const [tiers] = [await api("tiers")];
  $("#view").innerHTML = `<div class="toolbar"><input class="input grow" id="q" type="search" placeholder="Nome ou código"><button class="btn primary" id="new" ${ro()}>${icon("plus", "sm")}Novo parceiro</button></div>
   <div class="chips" id="cf">${[[null, "Todos"], ["pending", "Pendentes"], ["principal", "Principais"], ["sub", "Subs"], ["blocked", "Suspensos"]].map(([k, l]) => `<button class="chip" data-f="${k ?? ""}" aria-pressed="${!k}">${l}</button>`).join("")}</div><div class="panel" id="l"></div>`;
  const load = async () => {
    const r = await api("partners", { status, q });
    $("#l").innerHTML = r.partners.length ? `<div class="table-wrap"><table class="t cards"><thead><tr><th>Parceiro</th><th>Escalão</th><th>Estado</th><th class="num">Créditos</th><th class="num">Clientes ativos</th><th class="num">Subs</th></tr></thead><tbody>
      ${r.partners.map((p) => `<tr class="click" data-id="${p.id}"><td><strong>${esc(p.name)}</strong><div class="faint mono">${esc(p.code)}${p.login_email ? ` · ${esc(p.login_email)}` : ""}</div></td><td>${p.parent_id ? `sub de ${esc(p.parent_code)}` : esc(tiers.tiers.find((t) => t.code === p.tier_code)?.name || "—")}</td>
       <td><span class="badge ${ST[p.status][0]}">${ST[p.status][1]}</span></td><td class="num">${fmtNum(p.credits)}</td><td class="num" data-hide-sm>${fmtNum(p.active_clients)}</td><td class="num" data-hide-sm>${fmtNum(p.subs)}</td></tr>`).join("")}</tbody></table></div>` : emptyState("users", "Nenhum parceiro");
    $$("#l tr.click").forEach((tr) => tr.onclick = () => (location.hash = `#/parceiro/${tr.dataset.id}`));
  };
  $("#cf").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; status = b.dataset.f || null; $$("#cf .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); load(); };
  $("#q").oninput = debounce(() => { q = $("#q").value.trim(); load(); }, 300);
  $("#new").onclick = async () => {
    const f = await dlgForm("Novo parceiro", `<div class="field"><label>Nome</label><input class="input" name="name" required maxlength="60"></div><div class="field"><label>Código</label><input class="input code" name="code" required maxlength="16"></div>
      <div class="field"><label>Escalão</label><select class="input" name="tier">${tiers.tiers.filter((t) => t.active).map((t) => `<option value="${t.code}">${esc(t.name)}</option>`).join("")}</select></div>
      <div class="field"><label>Email de contacto</label><input class="input" name="contact_email" type="email"></div><label class="check"><input type="checkbox" name="pending"> Criar como pendente (aprovar depois)</label>`, "Criar");
    if (!f) return;
    const r = await run(() => api("partner_create", { name: f.name, code: f.code, tier: f.tier, contact_email: f.contact_email || undefined, status: f.pending ? "pending" : "active" }));
    if (r?.key) await confirmDlg({ title: "Chave de acesso (temporária)", body: `Aparece só agora: ${r.key}. O recomendado é convidar o parceiro por email na ficha dele.`, ok: "Copiei" });
  };
  await load();
};
V.parceiro = async (id) => {
  const [r, tiers] = await Promise.all([api("partner", { id }), api("tiers")]);
  const p = r.partner, tier = tiers.tiers.find((t) => t.code === p.tier_code);
  const tariff = r.tariffs[0];
  $("#view").innerHTML = `<div class="row"><a class="btn ghost sm" href="#/parceiros">${icon("chevron-left", "sm")}Parceiros</a></div>
  ${p.status === "pending" ? `<div class="notice warn">${icon("clock")}<span class="grow">Pedido de adesão${tier ? ` ao escalão <strong>${esc(tier.name)}</strong>` : ""}. Confirma os limites antes de aprovar.</span><button class="btn sm primary" id="ap" ${ro()}>Aprovar</button></div>` : ""}
  <div class="split"><div class="grid">
   <div class="panel"><header><h3>${esc(p.name)}</h3><span class="badge ${ST[p.status][0]}">${ST[p.status][1]}</span></header><div class="body"><dl class="kv">
     <dt>Código</dt><dd class="mono">${esc(p.code)}</dd><dt>Escalão</dt><dd>${p.parent_id ? "Sub-revendedor" : esc(tier?.name || "—")}</dd>
     <dt>Créditos</dt><dd class="num"><strong>${fmtNum(p.credits)}</strong></dd>
     ${r.price ? `<dt>Preço atual</dt><dd>${fmtMoney(r.price.unit_price_cents)} / crédito · recarga mín. ${fmtNum(r.price.min_topup_credits)}${r.price.source === "protected" ? ` · <span class="badge ok">protegida até ${fmtDate(r.price.protected_until)}</span>` : ""}</dd>` : ""}
     <dt>Limites</dt><dd>${p.parent_id ? "—" : `${fmtNum(p.max_subs_override ?? tier?.max_subs)} subs${p.max_subs_override != null ? " (individual)" : ""} · `}${fmtNum(p.dns_limit_override ?? tier?.dns_limit)} servidores DNS (${fmtNum(r.dns_entries)} usados)</dd>
     <dt>Conta</dt><dd>${p.has_account ? esc(p.login_email) : "<span class='faint'>sem conta (chave antiga)</span>"}</dd>
     <dt>Chave antiga</dt><dd>${p.legacy_key_last_used_at ? `usada a ${esc(fmtDate(p.legacy_key_last_used_at, true))}` : "<span class='faint'>sem uso registado</span>"}</dd>
     <dt>Contacto</dt><dd>${esc(p.contact_email || "—")} · ${esc(p.contact_whatsapp || "—")}</dd>
     <dt>Marca</dt><dd>${p.brand_name ? `${esc(p.brand_name)} ${p.brand_published ? "<span class='badge ok'>publicada</span>" : ""}` : "—"}</dd>
     ${p.status_reason ? `<dt>Motivo</dt><dd>${esc(p.status_reason)}</dd>` : ""}<dt>Aprovado</dt><dd>${p.approved_at ? `${fmtDate(p.approved_at)} · ${esc(p.approved_by)}` : "—"}</dd></dl></div></div>
   <div class="panel"><header><h3>Extrato</h3></header><div class="table-wrap"><table class="t cards"><tbody>${r.ledger.map((l) => `<tr><td>${esc(l.kind)}<div class="faint mono">${esc(l.ref || "")}</div></td><td class="num">${l.delta > 0 ? "+" : ""}${l.delta}</td><td class="num faint" data-hide-sm>${l.balance_after}</td><td class="faint" data-hide-sm>${esc(l.actor || "")}</td><td class="faint" data-hide-sm>${fmtDate(l.created_at, true)}</td>
      <td>${l.kind === "activation" && isAdmin() ? `<button class="btn sm ghost" data-rt="${l.id}">Anular</button>` : ""}</td></tr>`).join("") || "<tr><td class='faint'>Sem movimentos.</td></tr>"}</tbody></table></div></div>
   ${r.subs.length ? `<div class="panel"><header><h3>Sub-revendedores</h3></header><div class="list-rows">${r.subs.map((s) => `<a class="list-row" href="#/parceiro/${s.id}" style="text-decoration:none;color:inherit"><span class="grow">${esc(s.name)} <span class="faint mono">${esc(s.code)}</span></span><span class="num">${fmtNum(s.credits)}</span><span class="badge ${ST[s.status][0]}">${ST[s.status][1]}</span></a>`).join("")}</div></div>` : ""}
   ${r.tariffs.length ? `<div class="panel"><header><h3>Histórico de tarifas</h3></header><div class="list-rows">${r.tariffs.map((t) => `<div class="list-row"><span class="grow">${esc(t.tier_code)} · ${fmtMoney(t.unit_price_cents)} · mín. ${t.min_topup_credits}${t.conditions ? `<div class="faint">${esc(t.conditions)}</div>` : ""}</span><span class="faint">${fmtDate(t.starts_at)} → ${fmtDate(t.ends_at)}</span></div>`).join("")}</div></div>` : ""}
  </div><div class="grid">
   <div class="panel"><header><h3>Ações</h3></header><div class="body grid">
    <button class="btn" id="cr" ${ro()}>${icon("wallet", "sm")}Ajustar créditos</button>
    ${p.parent_id ? "" : `<button class="btn" id="ti" ${ro()}>${icon("package", "sm")}Escalão e tarifa</button><button class="btn" id="li" ${ro()}>${icon("settings", "sm")}Limites individuais</button><button class="btn" id="pr" ${ro()}>${icon("star", "sm")}Créditos experimentais</button>`}
    ${p.has_account ? `<button class="btn" id="rs" ${ro()}>${icon("log-out", "sm")}Terminar sessões</button>` : `<button class="btn" id="iv" ${ro()}>${icon("mail", "sm")}Convidar por email</button>`}
    ${p.status === "active" ? `<button class="btn danger" id="bl" ${ro()}>${icon("ban", "sm")}Suspender</button>` : p.status === "blocked" ? `<button class="btn" id="ub" ${ro()}>Reativar</button>` : ""}</div></div>
   ${r.orders.length ? `<div class="panel"><header><h3>Encomendas</h3></header><div class="list-rows">${r.orders.map((o) => `<div class="list-row"><span class="grow">${fmtNum(o.credits)} créditos · ${esc(o.method)}<div class="faint">${fmtDate(o.created_at)}${o.reference ? ` · ${esc(o.reference)}` : ""}</div></span><span class="num">${fmtMoney(o.amount_cents)}</span><span class="badge">${esc(o.status)}</span></div>`).join("")}</div></div>` : ""}
  </div></div>`;
  $("#ap")?.addEventListener("click", async () => { if (await confirmDlg({ title: "Aprovar parceiro", body: `Ativa a conta e aplica a tarifa do escalão${tier ? ` ${tier.name}` : ""} com proteção.`, ok: "Aprovar" })) run(() => api("partner_approve", { id }), "Aprovado."); });
  $("#cr").onclick = async () => { const f = await dlgForm("Ajustar créditos", `<p class="muted">Fica no extrato como movimento compensatório. Nada é apagado.</p><div class="field"><label>Quantidade (negativa para retirar)</label><input class="input" type="number" name="delta" required></div><div class="field"><label>Motivo</label><input class="input" name="reason" required minlength="3"></div>`); if (f) run(() => api("partner_credits", { id, delta: Number(f.delta), reason: f.reason }), "Créditos ajustados."); };
  $("#pr")?.addEventListener("click", () => run(() => api("partner_credits", { id, kind: "promo" }), "Créditos experimentais atribuídos."));
  $("#ti")?.addEventListener("click", async () => {
    const f = await dlgForm("Escalão e tarifa", `<div class="field"><label>Escalão</label><select class="input" name="tier">${tiers.tiers.map((t) => `<option value="${t.code}" ${t.code === p.tier_code ? "selected" : ""}>${esc(t.name)} · ${fmtMoney(t.unit_price_cents)}</option>`).join("")}</select></div>
      <div class="grid two"><div class="field"><label>Preço por crédito (cêntimos, opcional)</label><input class="input" type="number" name="unit" placeholder="do escalão"></div><div class="field"><label>Recarga mínima (opcional)</label><input class="input" type="number" name="min" placeholder="do escalão"></div></div>
      <div class="field"><label>Meses de proteção</label><input class="input" type="number" name="months" value="12" min="1" max="60"></div><div class="field"><label>Condições (Distributor)</label><textarea class="input" name="conditions" maxlength="1000"></textarea></div>`);
    if (f) run(() => api("partner_tier", { id, tier: f.tier, unit_price_cents: f.unit ? Number(f.unit) : null, min_topup_credits: f.min ? Number(f.min) : null, months: Number(f.months), conditions: f.conditions || undefined }), "Tarifa aplicada.");
  });
  $("#li")?.addEventListener("click", async () => { const f = await dlgForm("Limites individuais", `<p class="muted">Vazio = usa o limite do escalão.</p><div class="field"><label>Máximo de subs</label><input class="input" type="number" name="subs" value="${p.max_subs_override ?? ""}"></div><div class="field"><label>Máximo de servidores DNS</label><input class="input" type="number" name="dns" value="${p.dns_limit_override ?? ""}"></div>`); if (f) run(() => api("partner_limits", { id, max_subs_override: f.subs === "" ? null : Number(f.subs), dns_limit_override: f.dns === "" ? null : Number(f.dns) }), "Limites guardados."); });
  $("#iv")?.addEventListener("click", async () => { const f = await dlgForm("Convidar por email", `<p class="muted">O parceiro recebe um link para definir a palavra-passe. A chave antiga deixa de ser precisa.</p><div class="field"><label>Email</label><input class="input" type="email" name="email" required value="${esc(p.contact_email || "")}"></div>`, "Convidar"); if (f) run(() => api("partner_invite", { id, email: f.email }), "Convite enviado."); });
  $("#rs")?.addEventListener("click", () => run(() => api("partner_revoke_sessions", { id }), "Sessões terminadas."));
  $("#bl")?.addEventListener("click", async () => { const reason = await confirmDlg({ title: "Suspender parceiro", body: "Deixa de entrar e de ativar. As licenças pagas dos clientes continuam válidas.", ok: "Suspender", danger: true, input: { label: "Motivo", required: true } }); if (reason) run(() => api("partner_status", { id, status: "blocked", reason }), "Suspenso."); });
  $("#ub")?.addEventListener("click", () => run(() => api("partner_status", { id, status: "active" }), "Reativado."));
  $$("[data-rt]").forEach((b) => b.onclick = async () => { const reason = await confirmDlg({ title: "Anular ativação (exceção)", body: "Ignora o limite mensal do parceiro. Fica registado na auditoria.", ok: "Anular", danger: true, input: { label: "Motivo", required: true } }); if (reason) run(() => api("retract_override", { reseller_id: id, ledger_id: Number(b.dataset.rt), reason }), "Anulada."); });
};

// ───────── créditos e pagamentos ─────────
const OS = { pending: "A preparar", awaiting_payment: "A aguardar pagamento", validating: "Em validação", completed: "Concluída", cancelled: "Cancelada", refunded: "Reembolsada" };
V.encomendas = async () => {
  let st = "validating";
  $("#view").innerHTML = `<div class="chips" id="cf">${[["validating", "Para validar"], ["awaiting_payment", "A aguardar"], ["completed", "Concluídas"], ["", "Todas"]].map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${k === st}">${l}</button>`).join("")}</div><div class="panel" id="l"></div>`;
  const load = async () => {
    const r = await api("orders", { status: st || null });
    $("#l").innerHTML = r.orders.length ? `<div class="table-wrap"><table class="t cards"><thead><tr><th>Parceiro</th><th class="num">Créditos</th><th class="num">Valor</th><th>Método</th><th>Estado</th><th></th></tr></thead><tbody>${r.orders.map((o) => `<tr>
      <td><a href="#/parceiro/${o.reseller_id}">${esc(o.partner_name)}</a><div class="faint">${fmtDate(o.created_at, true)}${o.reference ? ` · ref. ${esc(o.reference)}` : ""}</div></td><td class="num">${fmtNum(o.credits)}</td><td class="num">${fmtMoney(o.amount_cents, o.currency)}</td>
      <td data-hide-sm>${o.method === "stripe" ? "Cartão" : "Transferência"}</td><td><span class="badge ${o.status === "completed" ? "ok" : o.status === "validating" ? "warn" : ""}">${OS[o.status]}</span></td>
      <td class="row" style="justify-content:flex-end">${["validating", "awaiting_payment"].includes(o.status) && o.method === "manual" ? `<button class="btn sm primary" data-ok="${o.id}" ${ro()}>Confirmar pagamento</button>` : ""}${["pending", "awaiting_payment", "validating"].includes(o.status) ? `<button class="btn sm ghost" data-no="${o.id}" ${ro()}>Cancelar</button>` : ""}${o.status === "completed" ? `<button class="btn sm ghost danger" data-rf="${o.id}" ${ro()}>Reembolsar</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : emptyState("receipt", "Nada aqui");
    $$("[data-ok]").forEach((b) => b.onclick = async () => { if (await confirmDlg({ title: "Confirmar pagamento recebido", body: "Os créditos entram no saldo do parceiro uma única vez.", ok: "Confirmar" })) run(() => api("order_approve", { order_id: b.dataset.ok }), "Créditos creditados."); });
    $$("[data-no]").forEach((b) => b.onclick = async () => { const reason = await confirmDlg({ title: "Cancelar encomenda", ok: "Cancelar encomenda", danger: true, input: { label: "Motivo", required: true } }); if (reason) run(() => api("order_cancel", { order_id: b.dataset.no, reason }), "Cancelada."); });
    $$("[data-rf]").forEach((b) => b.onclick = async () => { const reason = await confirmDlg({ title: "Reembolsar", body: "Retira os créditos desta compra. Se já foram gastos, o sistema recusa e decides com um ajuste.", ok: "Reembolsar", danger: true, input: { label: "Motivo", required: true } }); if (reason) run(() => api("order_refund", { order_id: b.dataset.rf, reason }), "Reembolsada."); });
  };
  $("#cf").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; st = b.dataset.f; $$("#cf .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); load(); };
  await load();
};

// ───────── escalões ─────────
const BEN = { white_label: "Marca branca", brand_preview: "Pré-visualização da marca", priority_support: "Suporte prioritário", whatsapp_direct: "WhatsApp direto", early_access: "Acesso antecipado", network_reports: "Relatórios de toda a rede", custom_conditions: "Condições personalizadas" };
V.escaloes = async () => {
  const { tiers } = await api("tiers");
  $("#view").innerHTML = `<div class="notice info">${icon("info")}<span>Os valores vêm daqui para o site, o painel e as funções. Mudar um escalão não altera tarifas já protegidas.</span></div>
   <div class="panel"><div class="table-wrap"><table class="t cards"><thead><tr><th>Escalão</th><th class="num">Pack</th><th class="num">Créditos</th><th class="num">€/crédito</th><th class="num">Recarga mín.</th><th class="num">Subs</th><th class="num">DNS</th><th>Benefícios</th><th></th></tr></thead><tbody>
   ${tiers.map((t) => `<tr><td><strong>${esc(t.name)}</strong>${t.requires_approval ? `<div class="faint">com aprovação</div>` : ""}${t.active ? "" : `<div class="faint">inativo</div>`}</td><td class="num">${fmtMoney(t.pack_price_cents)}</td><td class="num">${fmtNum(t.pack_credits)}</td><td class="num">${fmtMoney(t.unit_price_cents)}</td><td class="num">${fmtNum(t.min_topup_credits)}</td><td class="num">${t.max_subs == null ? "individual" : fmtNum(t.max_subs)}</td><td class="num">${fmtNum(t.dns_limit)}</td>
     <td data-hide-sm class="faint" style="font-size:var(--t-xs)">${Object.entries(t.benefits || {}).filter(([, v]) => v).map(([k]) => esc(BEN[k] || k)).join(", ")}</td><td><button class="btn sm" data-ed="${t.code}" ${ro()}>Editar</button></td></tr>`).join("")}</tbody></table></div></div>`;
  $$("[data-ed]").forEach((b) => b.onclick = async () => {
    const t = tiers.find((x) => x.code === b.dataset.ed);
    const f = await dlgForm(`Editar ${t.name}`, `<div class="grid two">
      <div class="field"><label>Preço do pack (cêntimos)</label><input class="input" type="number" name="pack_price_cents" value="${t.pack_price_cents}"></div><div class="field"><label>Créditos do pack</label><input class="input" type="number" name="pack_credits" value="${t.pack_credits}"></div>
      <div class="field"><label>Preço por crédito (cêntimos)</label><input class="input" type="number" name="unit_price_cents" value="${t.unit_price_cents}"></div><div class="field"><label>Recarga mínima</label><input class="input" type="number" name="min_topup_credits" value="${t.min_topup_credits}"></div>
      <div class="field"><label>Máximo de subs (vazio = individual)</label><input class="input" type="number" name="max_subs" value="${t.max_subs ?? ""}"></div><div class="field"><label>Servidores DNS</label><input class="input" type="number" name="dns_limit" value="${t.dns_limit}"></div></div>
      ${Object.keys(BEN).map((k) => `<label class="check"><input type="checkbox" name="b_${k}" ${t.benefits?.[k] ? "checked" : ""}> ${BEN[k]}</label>`).join("")}
      <label class="check"><input type="checkbox" name="requires_approval" ${t.requires_approval ? "checked" : ""}> Adesão precisa de aprovação</label><label class="check"><input type="checkbox" name="public" ${t.public ? "checked" : ""}> Visível no site</label>`);
    if (!f) return;
    const benefits = Object.fromEntries(Object.keys(BEN).map((k) => [k, !!f[`b_${k}`]]));
    run(() => api("tier_update", { code: t.code, fields: { pack_price_cents: Number(f.pack_price_cents), pack_credits: Number(f.pack_credits), unit_price_cents: Number(f.unit_price_cents), min_topup_credits: Number(f.min_topup_credits), max_subs: f.max_subs === "" ? null : Number(f.max_subs), dns_limit: Number(f.dns_limit), benefits, requires_approval: f.requires_approval, public: f.public } }), "Escalão atualizado.");
  });
};

// ───────── comunicações ─────────
const AUD = { all: "Todos", trial: "Em teste", paid: "Pagos", expiring: "A expirar", inactive: "Sem licença", outdated: "App desatualizada", device: "Uma TV", partner: "Clientes de um parceiro" };
V.mensagens = async () => {
  const { messages } = await api("messages");
  $("#view").innerHTML = `<div class="toolbar"><span class="grow"></span><button class="btn primary" id="new" ${ro()}>${icon("plus", "sm")}Nova mensagem</button></div>
   <div class="panel">${messages.length ? `<div class="table-wrap"><table class="t cards"><thead><tr><th>Mensagem</th><th>Público</th><th>Formato</th><th class="num">Entregue / vista / fechada</th><th>Estado</th><th></th></tr></thead><tbody>${messages.map((m) => `<tr>
     <td><strong>${esc(m.title)}</strong><div class="faint">${esc(m.body)}</div><div class="faint" style="font-size:var(--t-xs)">${m.sender === "partner" ? `parceiro ${esc(m.partner_code)}` : esc(m.created_by)} · ${fmtDate(m.starts_at, true)}${m.ends_at ? ` → ${fmtDate(m.ends_at, true)}` : ""}</div></td>
     <td data-hide-sm>${esc(AUD[m.audience] || m.audience)}${m.partner_code && m.sender === "admin" ? ` ${esc(m.partner_code)}` : ""}</td><td data-hide-sm>${esc({ banner: "Faixa", dialog: "Janela", blocking: "Bloqueante" }[m.style])}</td>
     <td class="num">${m.delivered} / ${m.seen} / ${m.dismissed}</td><td>${m.active ? `<span class="badge ok">ativa</span>` : `<span class="badge">parada</span>`}</td>
     <td class="row" style="justify-content:flex-end">${m.sender === "admin" ? `${m.active ? `<button class="btn sm ghost" data-stop="${m.id}" ${ro()}>Parar</button>` : `<button class="btn sm ghost" data-go="${m.id}" ${ro()}>Ativar</button>`}<button class="btn sm ghost" data-dup="${m.id}" ${ro()}>Duplicar</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : emptyState("megaphone", "Sem mensagens")}</div>`;
  $("#new").onclick = async () => {
    const pr = await api("partners", { status: "principal" });
    const f = await dlgForm("Nova mensagem", `<div class="field"><label>Título</label><input class="input" name="title" maxlength="60" required></div><div class="field"><label>Texto</label><textarea class="input" name="body" maxlength="280" required></textarea></div>
      <div class="grid two"><div class="field"><label>Público</label><select class="input" name="audience">${Object.entries(AUD).filter(([k]) => k !== "device").map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></div>
      <div class="field"><label>Parceiro (se aplicável)</label><select class="input" name="partner"><option value="">—</option>${pr.partners.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></div>
      <div class="field"><label>Formato</label><select class="input" name="style"><option value="banner">Faixa</option><option value="dialog">Janela</option><option value="blocking">Bloqueante (só avisos críticos)</option></select></div><div class="field"><label>Prioridade</label><input class="input" type="number" name="priority" value="0" min="-100" max="100"></div>
      <div class="field"><label>Início</label><input class="input" type="datetime-local" name="starts"></div><div class="field"><label>Fim</label><input class="input" type="datetime-local" name="ends"></div></div>
      <div class="field"><label>Link para QR (opcional)</label><input class="input" name="qr_url" placeholder="https://"></div><label class="check"><input type="checkbox" name="net"> Incluir clientes dos subs do parceiro</label>`, "Criar");
    if (!f) return;
    run(() => api("message_create", { title: f.title, body: f.body, audience: f.audience, style: f.style, priority: Number(f.priority), qr_url: f.qr_url || undefined,
      starts_at: f.starts ? new Date(f.starts).toISOString() : undefined, ends_at: f.ends ? new Date(f.ends).toISOString() : undefined,
      target_reseller_id: f.partner || undefined, include_network: f.net }), "Mensagem criada.");
  };
  $$("[data-stop]").forEach((b) => b.onclick = () => run(() => api("message_update", { id: b.dataset.stop, active: false }), "Parada. Sai das TVs na próxima verificação."));
  $$("[data-go]").forEach((b) => b.onclick = () => run(() => api("message_update", { id: b.dataset.go, active: true }), "Ativa."));
  $$("[data-dup]").forEach((b) => b.onclick = () => run(() => api("message_duplicate", { id: b.dataset.dup }), "Duplicada (fica parada até a ativares)."));
};

// ───────── definições (formulário gerado a partir do valor; nada fixo no código) ─────────
// Só nomes legíveis: os valores e a validação vêm do servidor.
const SL = { auth: "Acesso e contas", b2c: "Preços para clientes", credit_cost: "Créditos por ativação", expiry_notices_days: "Avisos de fim de licença", low_balance_credits: "Aviso de saldo baixo",
  orders: "Encomendas de créditos", owner_grace_days: "Proteção do parceiro após o fim", partner_messages: "Mensagens dos parceiros", promo_credits: "Créditos experimentais",
  retraction: "Anulação de ativações", support: "Contactos de suporte", tariff_protection_months: "Proteção tarifária (meses)", transfers: "Transferências de licença", trial_days: "Dias de teste",
  legacy_admin_key: "Aceitar chave antiga de admin", legacy_partner_keys: "Aceitar chaves antigas de parceiros", admin_mfa_required: "2 passos obrigatórios na equipa", currency: "Moeda",
  annual_cents: "Anual (cêntimos)", lifetime_cents: "Vitalícia (cêntimos)", annual: "Anual", lifetime: "Vitalícia", max_credits: "Máximo por encomenda", max_active: "Ativas ao mesmo tempo",
  max_per_day: "Por dia", enabled: "Ligado", amount: "Créditos", max_per_partner: "Máximo por parceiro", window_hours: "Janela (horas)", max_per_30_days: "Por conta em 30 dias",
  network_max_per_30_days: "Por rede em 30 dias", short_token_minutes: "Validade curta do token (min)", email: "Email", whatsapp: "WhatsApp", site_per_year: "Gratuitas por ano no site", valor: "Valor" };
const sl = (k) => SL[k] || k;
V.definicoes = async () => {
  const { settings } = await api("settings");
  const field = (key, k, v) => {
    const n = `${key}.${k}`;
    if (typeof v === "boolean") return `<label class="check"><input type="checkbox" data-k="${n}" ${v ? "checked" : ""} ${ro()}> ${esc(sl(k))}</label>`;
    if (typeof v === "number") return `<div class="field"><label>${esc(sl(k))}</label><input class="input num" type="number" data-k="${n}" value="${v}" ${ro()}></div>`;
    if (Array.isArray(v)) return `<div class="field"><label>${esc(sl(k) === "Valor" ? "Dias antes do fim" : sl(k))} (separados por vírgulas)</label><input class="input" data-k="${n}" data-arr="1" value="${esc(v.join(", "))}" ${ro()}></div>`;
    return `<div class="field"><label>${esc(sl(k))}</label><input class="input" data-k="${n}" value="${esc(v)}" ${ro()}></div>`;
  };
  $("#view").innerHTML = settings.map((s) => {
    const v = s.value; const obj = v && typeof v === "object" && !Array.isArray(v);
    return `<form class="panel" data-key="${esc(s.key)}"><header><h3>${esc(sl(s.key))} <span class="faint mono" style="font-size:var(--t-xs);font-weight:400">${esc(s.key)}</span></h3><span class="faint" style="font-size:var(--t-xs)">${fmtDate(s.updated_at, true)} · ${esc(s.updated_by)}</span></header><div class="body grid">
      <p class="muted" style="font-size:var(--t-sm)">${esc(s.description || "")}</p><div class="grid two">${obj ? Object.entries(v).map(([k, x]) => field(s.key, k, x)).join("") : field(s.key, "valor", v)}</div>
      ${isAdmin() ? `<div><button class="btn sm">Guardar</button></div>` : ""}</div></form>`;
  }).join("");
  $$("form[data-key]").forEach((f) => f.onsubmit = (e) => {
    e.preventDefault();
    const key = f.dataset.key; const cur = settings.find((s) => s.key === key).value;
    const read = (el, old) => el.type === "checkbox" ? el.checked : el.dataset.arr ? el.value.split(",").map((x) => Number(x.trim())).filter((x) => !isNaN(x)) : typeof old === "number" ? Number(el.value) : el.value;
    let value;
    if (cur && typeof cur === "object" && !Array.isArray(cur)) { value = {}; for (const el of f.querySelectorAll("[data-k]")) { const k = el.dataset.k.split(".").slice(1).join("."); value[k] = read(el, cur[k]); } }
    else value = read(f.querySelector("[data-k]"), cur);
    run(() => api("setting_update", { key, value }), "Guardado.");
  });
};

// ───────── versões, monitorização, auditoria, equipa, conta ─────────
V.versoes = async () => {
  const r = await api("versions");
  $("#view").innerHTML = `<div class="notice ${r.consistent ? "ok" : "bad"}">${icon(r.consistent ? "circle-check" : "circle-alert")}<span>${r.consistent ? "As três origens de atualização têm a mesma versão e o mesmo ficheiro." : "As origens de atualização não estão iguais. Sincroniza antes de publicar."}</span></div>
   <div class="panel"><header><h3>Origens OTA</h3></header><div class="list-rows">${r.origins.map((o) => `<div class="list-row"><span class="grow mono" style="font-size:var(--t-xs)">${esc(o.url)}</span><span>${esc(o.version_name || "—")} (${esc(o.version_code ?? "—")})</span><span class="mono faint" style="font-size:var(--t-xs)">${esc((o.sha256 || "").slice(0, 12))}</span><span class="badge ${o.ok ? "ok" : "bad"}">${o.ok ? "ok" : o.status || "erro"}</span></div>`).join("")}</div></div>
   <div class="panel"><header><h3>Distribuição (30 dias)</h3><span class="faint">${fmtNum(r.update_failures_30d)} falhas de atualização</span></header><div class="table-wrap"><table class="t"><thead><tr><th>Versão</th><th class="num">Aparelhos</th><th class="num">Online 24 h</th></tr></thead><tbody>${r.distribution.map((d) => `<tr><td class="mono">${esc(d.version)}</td><td class="num">${fmtNum(d.devices)}</td><td class="num">${fmtNum(d.online_24h)}</td></tr>`).join("")}</tbody></table></div></div>
   <p class="faint" style="font-size:var(--t-sm)">Publicar uma versão continua a ser feito pelos scripts de publicação (CDN, espelho e GitHub), nunca a partir deste painel.</p>`;
};
V.saude = async () => {
  const r = await api("health");
  $("#view").innerHTML = `<div class="stats">${stat("circle-check", "OK", "Base de dados")}${stat("hard-drive", `${Math.round(Number(r.database.size_bytes) / 1048576)} MB`, "Tamanho")}${stat("triangle-alert", fmtNum(r.crashes.by_version.reduce((a, x) => a + x.n, 0)), "Falhas da app (7 dias)")}${stat("list", fmtNum(r.list_failures.reduce((a, x) => a + x.n, 0)), "Listas com falha (7 dias)")}</div>
   <div class="split"><div class="panel"><header><h3>Falhas por versão</h3></header><div class="body">${r.crashes.by_version.map((x) => `<div class="row" style="justify-content:space-between"><span class="mono">${esc(x.version)}</span><span>${x.n}</span></div>`).join("") || "<span class='faint'>Sem falhas.</span>"}</div></div>
   <div class="panel"><header><h3>Falhas por modelo</h3></header><div class="body">${r.crashes.by_model.map((x) => `<div class="row" style="justify-content:space-between"><span>${esc(x.model)}</span><span>${x.n}</span></div>`).join("") || "<span class='faint'>Sem falhas.</span>"}</div></div></div>
   <div class="panel"><header><h3>Tarefas agendadas</h3></header>${r.jobs.length ? `<div class="table-wrap"><table class="t"><tbody>${r.jobs.map((j) => `<tr><td class="mono">${esc(j.job)}</td><td><span class="badge ${j.status === "ok" ? "ok" : "bad"}">${esc(j.status)}</span></td><td class="faint">${fmtDate(j.started_at, true)}</td><td class="faint">${esc(j.detail ? JSON.stringify(j.detail).slice(0, 80) : "")}</td></tr>`).join("")}</tbody></table></div>` : `<div class="body faint">Ainda sem execuções registadas.</div>`}</div>`;
};
// ───────── desempenho (monitorização temporária, só administradores) ─────────
// Tudo o que aparece aqui foi medido nas TVs que aceitaram; nada é estimado. Sem dados: "—".
const PERF_DUR = { 24: "24 horas", 48: "48 horas", 168: "7 dias", 720: "30 dias" };
const PERF_RAM = ["≤1 GB", "2 GB", "3–4 GB", "≥6 GB", "?"];
const ms = (v) => v == null || v === "" ? "—" : Number(v) >= 10000 ? `${(Number(v) / 1000).toFixed(1)} s` : `${fmtNum(Number(v))} ms`;
const pctOf = (a, b) => Number(b) > 0 ? `${(100 * Number(a) / Number(b)).toFixed(1)} %` : "—";
function lineChart(vals, label, unit = "") {
  const W = 600, H = 140, P = 8;
  if (vals.length < 2) return `<div class="faint" style="font-size:var(--t-sm)">Ainda sem pontos suficientes para o gráfico.</div>`;
  const max = Math.max(1, ...vals);
  const pts = vals.map((v, i) => [P + (i * (W - 2 * P)) / (vals.length - 1), H - P - (v / max) * (H - 2 * P)]);
  const line = pts.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}">
    ${[0.25, 0.5, 0.75].map((f) => `<line x1="0" x2="${W}" y1="${(H * f).toFixed(1)}" y2="${(H * f).toFixed(1)}" stroke="#1f2a38" stroke-width="1"/>`).join("")}
    <path d="${line}" fill="none" stroke="#4aa6ff" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>
    <div class="row faint" style="justify-content:space-between;font-size:var(--t-xs)"><span>máx. ${fmtNum(max)}${unit}</span><span>${fmtNum(vals[vals.length - 1])}${unit} (última hora)</span></div>`;
}
const share = (parts) => {
  const tot = parts.reduce((a, p) => a + Number(p[1] || 0), 0);
  if (!tot) return `<span class="faint">Sem dados.</span>`;
  const colors = ["#2a95ff", "#e9b464", "#5fd08a", "#e06c75"];
  return `<div style="display:flex;height:12px;border-radius:6px;overflow:hidden;background:#1f2a38">${parts.map((p, i) => `<span title="${esc(p[0])}" style="width:${(100 * Number(p[1]) / tot).toFixed(2)}%;background:${colors[i % 4]}"></span>`).join("")}</div>
    <div class="row" style="gap:14px;flex-wrap:wrap;margin-top:6px;font-size:var(--t-xs)">${parts.map((p, i) => `<span><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${colors[i % 4]};margin-right:5px"></span>${esc(p[0])}: <strong>${fmtNum(Number(p[1]))}</strong> (${pctOf(p[1], tot)})</span>`).join("")}</div>`;
};
// Exatos: sobre os valores enviados (até ao limite por lote). Todas: histograma completo (resolução de 5 %).
const pctRow = (label, p, h) => `<tr><td>${esc(label)}</td><td class="num">${fmtNum(Number(p?.n || 0))}</td><td class="num">${ms(p?.p50)}</td><td class="num">${ms(p?.p90)}</td><td class="num">${ms(p?.p99)}</td><td class="num" data-hide-sm>${ms(p?.max)}</td>
  <td class="num" data-hide-sm>${h && h.n ? `${fmtNum(h.n)} · ${ms(h.p50)} / ${ms(h.p90)} / ${ms(h.p99)}` : "—"}</td></tr>`;
const csvCell = (v) => { const x = v == null ? "" : String(v); return /[",;\n]/.test(x) ? `"${x.replaceAll('"', '""')}"` : x; };
const toCsv = (rows, cols) => [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
const download = (name, text) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
const RANK = { first: ["Primeira imagem mais lenta", (x) => Number(x.first_frame_p50 ?? -1)], jank: ["Mais quadros lentos", (x) => Number(x.ui_frames) > 0 ? Number(x.ui_janky) / Number(x.ui_frames) : -1],
  drop: ["Mais fotogramas perdidos", (x) => Number(x.play_s) > 0 ? Number(x.frames_dropped) / Number(x.play_s) : -1], fail: ["Mais falhas", (x) => Number(x.failures)],
  cpu: ["Mais CPU", (x) => Number(x.cpu_avg ?? -1)], ram: ["Mais RAM", (x) => Number(x.pss_max_mb ?? -1)] };

V.desempenho = async (arg) => {
  if (!isAdmin()) { $("#view").innerHTML = emptyState("lock", "Só administradores."); return; }
  const r = await api("perf_campaigns");
  const camps = r.campaigns;
  const active = camps.find((c) => c.active);
  const sel = camps.find((c) => c.id === arg) || active || camps[0];
  $("#phx").innerHTML = active ? `<button class="btn danger" id="pstop">${icon("circle-x", "sm")}Parar agora</button>`
    : `<button class="btn primary" id="pnew">${icon("plus", "sm")}Nova monitorização</button>`;
  const head = active
    ? `<div class="notice ok">${icon("activity")}<span class="grow">Monitorização ativa: <strong>${active.scope === "all" ? "todos os aparelhos que aceitarem" : `${fmtNum(active.chosen_devices)} aparelhos escolhidos`}</strong>, desde ${fmtDate(active.starts_at, true)}. Termina sozinha a ${fmtDate(active.ends_at, true)}. ${fmtNum(active.reporting_devices)} aparelhos já enviaram ${fmtNum(active.samples)} lotes.</span></div>`
    : `<div class="notice">${icon("info")}<span class="grow">Nenhuma monitorização ativa. As TVs não recolhem nada fora de uma monitorização, e cada cliente tem de aceitar no ecrã da TV.</span></div>`;
  if (!sel) {
    $("#view").innerHTML = `${head}${emptyState("cpu", "Ainda não houve nenhuma monitorização.")}`;
  } else {
    $("#view").innerHTML = `${head}
     <div class="toolbar">
       <select class="input" style="width:auto;flex:1 1 200px" id="pc" aria-label="Monitorização">${camps.map((c) => `<option value="${c.id}" ${c.id === sel.id ? "selected" : ""}>${esc(fmtDate(c.starts_at))} · ${c.scope === "all" ? "global" : `${c.chosen_devices} aparelhos`}${c.active ? " · ativa" : c.stopped_at ? " · parada" : " · terminada"}</option>`).join("")}</select>
       <select class="input" style="width:auto;flex:1 1 200px" id="fm" aria-label="Modelo"><option value="">Todos os modelos</option></select>
       <select class="input" style="width:auto;flex:1 1 200px" id="fa" aria-label="Versão do Android"><option value="">Todas as versões do Android</option></select>
       <select class="input" style="width:auto;flex:1 1 200px" id="fv" aria-label="Versão da app"><option value="">Todas as versões da app</option></select>
       <select class="input" style="width:auto;flex:1 1 200px" id="fr" aria-label="RAM"><option value="">Toda a RAM</option></select>
       <select class="input" style="width:auto;flex:1 1 200px" id="fp" aria-label="Período"><option value="">Todo o período</option><option value="24">Últimas 24 h</option><option value="72">Últimos 3 dias</option><option value="168">Últimos 7 dias</option><option value="720">Últimos 30 dias</option></select>
       <select class="input" style="width:auto;flex:1 1 200px" id="fco" aria-label="Codec"><option value="">Todos os codecs</option></select>
       <select class="input" style="width:auto;flex:1 1 200px" id="frs" aria-label="Resolução"><option value="">Todas as resoluções</option></select>
     </div><div id="pv" class="vgrid">${skeleton(6)}</div>`;
    let rk = "";
    const load = async () => {
      const ph = Number($("#fp").value || 0);
      const f = { campaign_id: $("#pc").value, model: $("#fm").value || null, android: $("#fa").value || null, version: $("#fv").value || null, ram: $("#fr").value || null, from: ph ? Date.now() - ph * 3600000 : null, to: null, codec: $("#fco").value || null, res: $("#frs").value || null };
      const s = await api("perf_stats", f);
      const fill = (id, vals, fmt = (x) => x) => { const el = $(id); const cur = el.value; el.innerHTML = el.options[0].outerHTML + vals.map((v) => `<option value="${esc(v)}" ${String(v) === cur ? "selected" : ""}>${esc(fmt(v))}</option>`).join(""); };
      fill("#fm", [...s.facets.models].sort()); fill("#fa", [...s.facets.androids].sort((a, b) => a - b), (v) => `Android API ${v}`);
      fill("#fv", [...s.facets.versions].sort()); fill("#fr", PERF_RAM.filter((x) => s.facets.rams.includes(x)));
      fill("#fco", [...(s.facets.codecs || [])].sort()); fill("#frs", [...(s.facets.resolutions || [])].sort());
      const m = s.summary; const H = s.hist_percentiles || {}; const rl = s.reliability || {};
      if (!m.samples) { $("#pv").innerHTML = emptyState("cpu", "Ainda não chegaram dados com estes filtros. As TVs enviam um lote a cada 15 minutos."); return; }
      const fails = Number(m.crashes) + Number(m.native_crashes) + Number(m.anrs);
      const dropMin = Number(m.play_s) > 0 ? (Number(m.frames_dropped) / (Number(m.play_s) / 60)).toFixed(2) : "—";
      // Comparação por versionCode (vc30/36/37): o versionName "2.0.0" é igual nas betas, por isso agrupar
      // por app_version misturava-as. Métricas em linhas, versões em colunas, com percentis e tamanhos de amostra.
      const verCmp = (() => {
        const vers = (s.by_version || []).slice().sort((a, b) => Number(b.version_code || 0) - Number(a.version_code || 0));
        if (!vers.length) return "";
        const vlabel = (x) => x.version_code == null ? "s/ vc" : `vc${x.version_code}`;
        const MIN_N = 30, MIN_PLAY_S = 120; // abaixo disto: amostra insuficiente -> "insuf.", nunca um número enganador
        const insuf = `<span class="faint">insuf.</span>`;
        const pp = (x, k) => { const h = x.pct && x.pct[k]; return (!h || !h.n || h.n < MIN_N) ? insuf : `${ms(h.p50)} / ${ms(h.p95)} / ${ms(h.p99)}`; };
        const rows = [
          ["Aparelhos · lotes", (x) => `${fmtNum(x.devices)} · ${fmtNum(x.samples)}`],
          ["Tempo reproduzido", (x) => `${fmtNum(Math.round(Number(x.play_s) / 60))} min`],
          ["CPU média / máx.", (x) => x.cpu_avg == null ? "—" : `${x.cpu_avg}% / ${x.cpu_max}%`],
          ["RAM média / máx.", (x) => x.pss_avg_mb == null ? "—" : `${x.pss_avg_mb} / ${x.pss_max_mb} MB`],
          [`Zapping p50/p95/p99`, (x) => `${pp(x, "zap_ms")} ${x.pct && x.pct.zap_ms && x.pct.zap_ms.n ? `<span class="faint">(n=${fmtNum(x.pct.zap_ms.n)})</span>` : ""}`],
          ["1.ª imagem p50/p95", (x) => { const h = x.pct && x.pct.first_frame_ms; return (!h || !h.n || h.n < MIN_N) ? insuf : `${ms(h.p50)} / ${ms(h.p95)}`; }],
          [`Quadro de navegação p50/p95/p99`, (x) => `${pp(x, "ui_nav_frame_ms")} ${x.pct && x.pct.ui_nav_frame_ms && x.pct.ui_nav_frame_ms.n ? `<span class="faint">(n=${fmtNum(x.pct.ui_nav_frame_ms.n)})</span>` : ""}`],
          [`Trabalho da app por quadro p50/p95/p99`, (x) => pp(x, "ui_nav_work_ms")],
          [`Atraso face ao prazo p50/p95/p99 <span class='faint'>(Android 12+)</span>`, (x) => pp(x, "ui_nav_overrun_ms")],
          [`Tecla → quadro p50/p95/p99 <span class='faint'>(Android 8+)</span>`, (x) => `${pp(x, "ui_input_frame_ms")} ${x.pct && x.pct.ui_input_frame_ms && x.pct.ui_input_frame_ms.n ? `<span class="faint">(n=${fmtNum(x.pct.ui_input_frame_ms.n)})</span>` : ""}`],
          [`Perfil de compilação <span class='faint'>(lotes)</span>`, (x) => Number(x.profile_n) ? `${fmtNum(x.profile_compiled)} compilado · ${fmtNum(x.profile_enqueued)} em fila · ${fmtNum(x.profile_n)} medidos` : `<span class="faint">n/d</span>`],
          ["Perdidos / min", (x) => Number(x.play_s) >= MIN_PLAY_S ? (Number(x.frames_dropped) / (Number(x.play_s) / 60)).toFixed(2) : insuf],
          ["Rebuffer (tempo/reprod.)", (x) => Number(x.play_s) >= MIN_PLAY_S ? `${(Number(x.rebuffer_ms) / (Number(x.play_s) * 1000) * 100).toFixed(2)}%` : insuf],
          [`Descodificação HW <span class='faint'>(eventos)</span>`, (x) => { const t = Number(x.decoder_hw) + Number(x.decoder_sw); return t >= MIN_N ? `${pctOf(x.decoder_hw, t)} <span class="faint">(${fmtNum(t)})</span>` : insuf; }],
          ["Jank navegação", (x) => Number(x.ui_frames_nav) >= MIN_N ? `${pctOf(x.ui_janky_nav, x.ui_frames_nav)} <span class="faint">(${fmtNum(Number(x.ui_frames_nav))})</span>` : insuf],
          ["Jank reprodução", (x) => Number(x.ui_frames_play) >= MIN_N ? `${pctOf(x.ui_janky_play, x.ui_frames_play)} <span class="faint">(${fmtNum(Number(x.ui_frames_play))})</span>` : insuf],
          ["Crashes / ANR", (x) => `${fmtNum(Number(x.crashes) + Number(x.native_crashes))} / ${x.full_measure ? fmtNum(x.anrs) : "n/d"}`],
          ["Sessões", (x) => Number(x.sessions) ? fmtNum(x.sessions) : "—"],
        ];
        const head = `<th>Métrica</th>` + vers.map((x) => `<th class="num">${vlabel(x)}<div class="faint" style="font-weight:400">${esc((Array.isArray(x.build_types) ? x.build_types.join("/") : "") || x.app_version || "")}</div></th>`).join("");
        const body = rows.map(([lab, fn]) => `<tr><td>${lab}</td>${vers.map((x) => `<td class="num">${fn(x)}</td>`).join("")}</tr>`).join("");
        return `<div class="panel"><header><h3>Comparação por versionCode</h3><span class="faint">vc30/36/37 separadas — o versionName "2.0.0" é igual nas betas</span></header>
         <div class="table-wrap"><table class="t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
         <p class="faint" style="font-size:var(--t-sm)">Percentis (p50/p95/p99) agregados dos histogramas completos (±5 %), nunca média de percentis. Perdidos/min e rebuffer normalizados pelo tempo de reprodução. Descodificação = % de <strong>eventos</strong> de inicialização HW/SW, não % de tempo reproduzido em HW (a telemetria atual não o mede). "n/d" = Android 6-10 não mede ANR (ausência ≠ zero). "insuf." = menos de ${MIN_N} medições. CPU é da janela toda, não só da reprodução.</p></div>`;
      })();
      $("#pv").innerHTML = `
       <div class="stats">${stat("monitor", fmtNum(m.devices), "Aparelhos com dados")}${stat("cpu", m.cpu_avg == null ? "—" : `${m.cpu_avg} % / ${m.cpu_max} %`, "CPU da app: média / máx. (% de 1 núcleo)")}
         ${stat("hard-drive", m.pss_avg_mb == null ? "—" : `${m.pss_avg_mb} / ${m.pss_max_mb} MB`, "RAM da app: média / máx.")}${stat("triangle-alert", fmtNum(fails), `Crashes ${fmtNum(Number(m.crashes) + Number(m.native_crashes))} · ANR ${fmtNum(m.anrs)}`)}</div>
       <div class="panel"><header><h3>Tempos medidos</h3><span class="faint">${fmtNum(m.samples)} lotes · ${fmtDate(m.first_at, true)} a ${fmtDate(m.last_at, true)}</span></header>
        <div class="table-wrap"><table class="t"><thead><tr><th></th><th class="num">Medições</th><th class="num">p50</th><th class="num">p90</th><th class="num">p99</th><th class="num" data-hide-sm>Máx.</th><th class="num" data-hide-sm>Todas as medições: n · p50 / p90 / p99 (±5 %)</th></tr></thead><tbody>
         ${pctRow("Arranque a frio", m.startup_ms, H.startup_ms)}${pctRow("Primeira imagem (abrir canal ou filme)", m.first_frame_ms, H.first_frame_ms)}${pctRow("Mudança de canal (▲▼)", m.zap_ms, H.zap_ms)}
         ${pctRow("Receção de listas (envio no site → TV)", m.list_receive_ms, H.list_receive_ms)}${pctRow("Importação de listas", m.list_import_ms, H.list_import_ms)}</tbody></table></div></div>
       <div class="panel"><header><h3>Fiabilidade</h3></header><div class="body">
         <p>Aparelhos com pelo menos um crash ou ANR: <strong>${pctOf(rl.devices_with_failures, rl.devices)}</strong> (${fmtNum(rl.devices_with_failures)} de ${fmtNum(rl.devices)}).</p>
         <p>Medição completa (crashes Java e nativos e ANR, Android 11+): ${fmtNum(rl.devices_full_measure)} aparelhos${Number(rl.devices_full_measure) ? `, dos quais <strong>${pctOf(rl.full_measure_with_failures, rl.devices_full_measure)}</strong> com falhas; sessões sem falhas: <strong>${Number(rl.sessions_full_measure) ? pctOf(Math.max(0, Number(rl.sessions_full_measure) - Number(rl.failures_full_measure)), rl.sessions_full_measure) : "—"}</strong> de ${fmtNum(rl.sessions_full_measure)} sessões` : ""}.</p>
         ${Number(rl.devices) > Number(rl.devices_full_measure) ? `<p class="faint" style="font-size:var(--t-sm)">Nos ${fmtNum(Number(rl.devices) - Number(rl.devices_full_measure))} aparelhos com Android 6 a 10 só os crashes Java são medidos: crashes nativos e ANR não são detetados, por isso ali "0" não quer dizer "sem falhas".</p>` : ""}</div></div>
       <div class="split">
        <div class="panel"><header><h3>CPU média da app por hora</h3></header><div class="body">${lineChart(s.series.map((x) => Number(x.cpu_avg || 0)), "CPU média por hora", " %")}</div></div>
        <div class="panel"><header><h3>RAM média da app por hora</h3></header><div class="body">${lineChart(s.series.map((x) => Number(x.pss_avg_mb || 0)), "RAM média por hora", " MB")}</div></div></div>
       <div class="split">
        <div class="panel"><header><h3>Fluidez da interface</h3><span class="faint">Android 7+</span></header><div class="body">
          <p>Quadros lentos na <strong>navegação</strong> (o que o utilizador sente): <strong>${pctOf(m.ui_janky_nav, m.ui_frames_nav)}</strong> em ${fmtNum(Number(m.ui_frames_nav))} quadros. Global, todos os estados juntos (inclui a reprodução, que quase não se vê): ${pctOf(m.ui_janky, m.ui_frames)} em ${fmtNum(Number(m.ui_frames))}. Amostras antigas não têm a divisão por estado.</p>
          ${lineChart(s.series.map((x) => Number(x.ui_frames) > 0 ? Math.round(1000 * Number(x.ui_janky) / Number(x.ui_frames)) / 10 : 0), "Quadros lentos por hora", " %")}</div></div>
        <div class="panel"><header><h3>Reprodução</h3></header><div class="body">
          <p>${fmtNum(Math.round(Number(m.play_s) / 60))} min reproduzidos · <strong>${fmtNum(Number(m.frames_dropped))}</strong> fotogramas perdidos (${dropMin} por minuto).</p>
          <p>Interrupções: <strong>${fmtNum(Number(m.rebuffers))}</strong> (${ms(Number(m.rebuffers) ? Math.round(Number(m.rebuffer_ms) / Number(m.rebuffers)) : null)} em média). Recuperações depois de erro: <strong>${fmtNum(Number(m.recover_ok))}</strong> com sucesso, <strong>${fmtNum(Number(m.recover_fail))}</strong> sem sucesso.</p>
          <div style="margin-top:8px">${share([["Hardware", m.decoder_hw], ["Software", m.decoder_sw]])}</div></div></div></div>
       <div class="split">
        <div class="panel"><header><h3>Resolução, codec e bitrate</h3></header>${s.video.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Resolução</th><th>Codec</th><th class="num">Vezes</th><th class="num">Bitrate médio</th></tr></thead><tbody>${s.video.map((v) => `<tr><td class="mono">${esc(v.res)}</td><td>${esc(v.codec)}</td><td class="num">${fmtNum(v.n)}</td><td class="num">${v.kbps_avg == null ? "—" : `${fmtNum(Number(v.kbps_avg))} kbit/s`}</td></tr>`).join("")}</tbody></table></div>` : `<div class="body faint">Sem reproduções.</div>`}</div>
        <div class="panel"><header><h3>Erros técnicos</h3></header>${s.errors.length ? `<div class="table-wrap"><table class="t"><tbody>${s.errors.map((e) => `<tr><td class="mono" style="font-size:var(--t-xs)">${esc(e.code)}</td><td class="num">${fmtNum(e.n)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="body faint">Sem erros.</div>`}</div></div>
       ${verCmp}
       <div class="panel"><header><h3>Por modelo</h3><select class="input" style="width:auto" id="rk" aria-label="Ordenar"><option value="">Mais aparelhos</option>${Object.entries(RANK).map(([k, [l]]) => `<option value="${k}">Piores: ${esc(l)}</option>`).join("")}</select></header><div class="table-wrap"><table class="t cards"><thead><tr><th>Modelo</th><th>Android</th><th>RAM</th><th class="num">Aparelhos</th><th class="num">1.ª imagem p50</th><th class="num">CPU média</th><th class="num">RAM máx.</th><th class="num">Lentos (nav.)</th><th class="num">Perdidos/min</th><th class="num">Falhas</th></tr></thead><tbody>
         ${(rk && RANK[rk] ? [...s.by_model].sort((a, b) => RANK[rk][1](b) - RANK[rk][1](a)) : s.by_model).map((x) => `<tr><td>${esc(x.model || "?")}</td><td>${esc(x.android ?? "?")}</td><td>${esc(x.ram_bucket)}</td><td class="num">${fmtNum(x.devices)}</td><td class="num">${ms(x.first_frame_p50)}</td><td class="num">${x.cpu_avg == null ? "—" : `${x.cpu_avg} %`}</td><td class="num">${x.pss_max_mb == null ? "—" : `${x.pss_max_mb} MB`}</td><td class="num">${pctOf(Number(x.ui_frames_nav) > 0 ? x.ui_janky_nav : x.ui_janky, Number(x.ui_frames_nav) > 0 ? x.ui_frames_nav : x.ui_frames)}</td><td class="num">${Number(x.play_s) > 0 ? (Number(x.frames_dropped) / (Number(x.play_s) / 60)).toFixed(2) : "—"}</td><td class="num">${fmtNum(x.failures)}</td></tr>`).join("")}</tbody></table></div></div>
       <div class="panel"><header><h3>Por aparelho</h3><span class="faint">Pseudónimo diferente em cada monitorização (não é o código do aparelho)</span></header><div class="table-wrap"><table class="t cards"><thead><tr><th>Aparelho</th><th>Modelo</th><th>Android</th><th>RAM</th><th>Versão</th><th class="num">CPU média / máx.</th><th class="num">RAM máx.</th><th class="num">Descodificação SW</th><th class="num">Falhas</th><th>Último lote</th></tr></thead><tbody>
         ${s.by_device.map((x) => `<tr><td class="mono">${esc(x.subject.slice(0, 8))}</td><td>${esc(x.model || "?")}</td><td>${esc(x.android ?? "?")}</td><td>${esc(x.ram_bucket)}</td><td class="mono">${esc(x.app_version || "?")}</td><td class="num">${x.cpu_avg == null ? "—" : `${x.cpu_avg} % / ${x.cpu_max} %`}</td><td class="num">${x.pss_max_mb == null ? "—" : `${x.pss_max_mb} MB`}</td><td class="num">${pctOf(x.decoder_sw, Number(x.decoder_sw) + Number(x.decoder_hw))}</td><td class="num">${fmtNum(x.failures)}</td><td class="faint">${fmtDate(x.last_at, true)}</td></tr>`).join("")}</tbody></table></div></div>
       <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" id="csv1">${icon("download", "sm")}CSV por aparelho</button><button class="btn" id="csv2">${icon("download", "sm")}CSV por modelo</button><button class="btn" id="csv3">${icon("download", "sm")}CSV por versão</button></div>
       <p class="faint" style="font-size:var(--t-sm)">Só dados técnicos agregados, medidos nas TVs que aceitaram. Nunca canais, listas, URLs, DNS ou credenciais. Retenção em Definições › perf_retention (máximo 30 dias).</p>`;
      $("#rk").value = rk; $("#rk").onchange = () => { rk = $("#rk").value; load().catch((e) => toast(errText(e), "bad")); };
      const tag = `${$("#pc").value.slice(0, 8)}`;
      $("#csv1").onclick = () => download(`desempenho-${tag}-aparelhos.csv`, toCsv(s.by_device, ["subject", "model", "android", "ram_bucket", "app_version", "samples", "cpu_avg", "cpu_max", "pss_max_mb", "frames_dropped", "play_s", "decoder_hw", "decoder_sw", "failures", "last_at"]));
      $("#csv2").onclick = () => download(`desempenho-${tag}-modelos.csv`, toCsv(s.by_model, ["model", "android", "ram_bucket", "devices", "samples", "first_frame_p50", "cpu_avg", "pss_max_mb", "ui_janky", "ui_frames", "ui_janky_nav", "ui_frames_nav", "frames_dropped", "play_s", "failures"]));
      $("#csv3").onclick = () => download(`desempenho-${tag}-versoes.csv`, toCsv((s.by_version || []).map((v) => ({ version_code: v.version_code, app_version: v.app_version, build_types: Array.isArray(v.build_types) ? v.build_types.join("|") : v.build_types, devices: v.devices, samples: v.samples, play_s: v.play_s, cpu_avg: v.cpu_avg, cpu_max: v.cpu_max, pss_avg_mb: v.pss_avg_mb, pss_max_mb: v.pss_max_mb, zap_p50: v.pct?.zap_ms?.p50, zap_p95: v.pct?.zap_ms?.p95, zap_p99: v.pct?.zap_ms?.p99, first_frame_p50: v.pct?.first_frame_ms?.p50, first_frame_p95: v.pct?.first_frame_ms?.p95, frames_dropped: v.frames_dropped, rebuffers: v.rebuffers, rebuffer_ms: v.rebuffer_ms, decoder_hw: v.decoder_hw, decoder_sw: v.decoder_sw, ui_janky_nav: v.ui_janky_nav, ui_frames_nav: v.ui_frames_nav, ui_janky_play: v.ui_janky_play, ui_frames_play: v.ui_frames_play, crashes: v.crashes, native_crashes: v.native_crashes, anrs: v.anrs, sessions: v.sessions })), ["version_code", "app_version", "build_types", "devices", "samples", "play_s", "cpu_avg", "cpu_max", "pss_avg_mb", "pss_max_mb", "zap_p50", "zap_p95", "zap_p99", "first_frame_p50", "first_frame_p95", "frames_dropped", "rebuffers", "rebuffer_ms", "decoder_hw", "decoder_sw", "ui_janky_nav", "ui_frames_nav", "ui_janky_play", "ui_frames_play", "crashes", "native_crashes", "anrs", "sessions"]));
    };
    ["#fm", "#fa", "#fv", "#fr", "#fp", "#fco", "#frs"].forEach((id) => $(id).addEventListener("change", () => load().catch((e) => toast(errText(e), "bad"))));
    $("#pc").addEventListener("change", () => { location.hash = `#/desempenho/${$("#pc").value}`; });
    await load();
  }
  $("#pstop")?.addEventListener("click", async () => {
    if (!await confirmDlg({ title: "Parar a monitorização", body: "Os lotes seguintes passam a ser recusados já, e as TVs deixam de recolher na verificação seguinte (no máximo 15 min).", ok: "Parar agora", danger: true })) return;
    run(() => api("perf_stop", { id: active.id }), "Monitorização parada.");
  });
  $("#pnew")?.addEventListener("click", async () => {
    const v = await dlgForm("Nova monitorização", `
      <div class="field"><label>Aparelhos</label><select class="input" name="scope"><option value="all">Todos os aparelhos ativos (só os que aceitarem na TV)</option><option value="devices">Só os aparelhos indicados</option></select></div>
      <div class="field"><label>Códigos dos aparelhos (só se escolheres aparelhos indicados; um por linha)</label><textarea class="input code" name="codes" rows="4" placeholder="AA:BB:CC:DD:EE:FF"></textarea></div>
      <div class="field"><label>Duração</label><select class="input" name="hours">${Object.entries(PERF_DUR).map(([h, l]) => `<option value="${h}">${l}</option>`).join("")}</select></div>
      <div class="field"><label>Nota (opcional)</label><input class="input" name="note" maxlength="200"></div>
      <p class="faint" style="font-size:var(--t-sm)">Termina sozinha no fim do período. Cada cliente vê uma vez o pedido de consentimento na TV.</p>`, "Começar");
    if (!v) return;
    const codes = v.scope === "devices" ? v.codes.split(/[\s,;]+/).map(normCode).filter(Boolean) : [];
    if (v.scope === "devices" && !codes.length) { toast("Indica pelo menos um código de aparelho.", "bad"); return; }
    try {
      const out = await api("perf_start", { scope: v.scope, hours: Number(v.hours), device_codes: codes, note: v.note || null });
      toast("Monitorização iniciada.", "ok");
      location.hash = `#/desempenho/${out.campaign.id}`;
    } catch (e) { toast(e?.code === "unknown_devices" ? "Há códigos de aparelho que não existem." : errText(e), "bad"); }
  });
};

V.auditoria = async () => {
  let cursor = null, q = "";
  $("#view").innerHTML = `<div class="toolbar"><input class="input grow" id="q" placeholder="Ação ou responsável"></div><div class="panel"><div id="l"></div><div class="body" id="m" hidden><button class="btn block" id="more3">Carregar mais</button></div></div>`;
  const load = async (reset) => {
    if (reset) { cursor = null; $("#l").innerHTML = skeleton(8); }
    const r = await api("audit", { q, cursor });
    const rows = r.audit.map((a) => `<tr><td class="faint">${fmtDate(a.at, true)}</td><td class="mono" style="font-size:var(--t-xs)">${esc(a.action)}</td><td style="font-size:var(--t-xs)">${esc(a.actor)}</td><td data-hide-sm class="faint mono" style="font-size:var(--t-xs)">${esc(a.target_type || "")} ${esc((a.target_id || "").slice(0, 12))}</td></tr>`).join("");
    if (reset) $("#l").innerHTML = r.audit.length ? `<div class="table-wrap"><table class="t cards"><thead><tr><th>Quando</th><th>Ação</th><th>Quem</th><th>Alvo</th></tr></thead><tbody>${rows}</tbody></table></div>` : emptyState("history", "Sem registos");
    else $("#l tbody").insertAdjacentHTML("beforeend", rows);
    cursor = r.next_cursor; $("#m").hidden = !cursor;
  };
  $("#q").oninput = debounce(() => { q = $("#q").value.trim(); load(true); }, 300);
  $("#more3").onclick = () => load(false);
  await load(true);
};
V.equipa = async () => {
  const { staff } = await api("staff");
  $("#view").innerHTML = `<div class="toolbar"><span class="grow muted">Cada pessoa tem a sua conta. Os 2 passos são obrigatórios.</span><button class="btn primary" id="inv">${icon("mail", "sm")}Convidar</button></div>
   <div class="panel"><div class="list-rows">${staff.map((s) => `<div class="list-row"><span class="grow"><strong>${esc(s.email)}</strong><div class="faint">${s.role === "admin" ? "Administrador" : "Suporte"} · desde ${fmtDate(s.created_at)}</div></span>
     ${s.active ? `<span class="badge ok">ativo</span><button class="btn sm ghost" data-role="${s.user_id}" data-to="${s.role === "admin" ? "support" : "admin"}">Mudar para ${s.role === "admin" ? "suporte" : "admin"}</button><button class="btn sm ghost danger" data-off="${s.user_id}">Desativar</button>` : `<span class="badge">desativado</span><button class="btn sm ghost" data-on="${s.user_id}">Reativar</button>`}</div>`).join("")}</div></div>`;
  $("#inv").onclick = async () => { const f = await dlgForm("Convidar para a equipa", `<div class="field"><label>Email</label><input class="input" type="email" name="email" required></div><div class="field"><label>Papel</label><select class="input" name="role"><option value="support">Suporte (só leitura)</option><option value="admin">Administrador</option></select></div>`, "Convidar"); if (f) run(() => api("staff_invite", f), "Convite enviado."); };
  $$("[data-role]").forEach((b) => b.onclick = () => run(() => api("staff_update", { user_id: b.dataset.role, role: b.dataset.to }), "Papel alterado."));
  $$("[data-off]").forEach((b) => b.onclick = async () => { if (await confirmDlg({ title: "Desativar conta", body: "Termina todas as sessões desta pessoa.", ok: "Desativar", danger: true })) run(() => api("staff_update", { user_id: b.dataset.off, active: false }), "Desativada."); });
  $$("[data-on]").forEach((b) => b.onclick = () => run(() => api("staff_update", { user_id: b.dataset.on, active: true }), "Reativada."));
};
V.conta = async () => {
  const [w, d] = await Promise.all([api("whoami"), api("trusted_devices")]);
  const dev = d.devices.map((x) => `<div class="list-row"><span class="grow"><strong>${esc(x.label || "Dispositivo")}</strong>${x.current ? ` <span class="badge ok">este</span>` : ""}
      <div class="faint">desde ${fmtDate(x.created_at)} · último uso ${x.last_used_at ? fmtDate(x.last_used_at) : "—"} · válido até ${fmtDate(x.expires_at)}</div></span>
      <button class="btn sm ghost danger" data-rev="${x.id}">Retirar</button></div>`).join("");
  $("#view").innerHTML = `<div class="vgrid" style="max-width:720px">
    <div class="panel"><div class="body grid"><h3>${esc(Auth.get()?.user?.email || "")}</h3>
      <p class="muted">${isAdmin() ? "Administrador (acesso total)" : "Suporte (só leitura)"} · verificação em 2 passos ativa · ${w.recovery_codes_left} códigos de recuperação por usar</p>
      <div class="row"><button class="btn" id="pw">${icon("key-round", "sm")}Mudar palavra-passe</button><button class="btn" id="rc">${icon("shield-check", "sm")}Novos códigos de recuperação</button><button class="btn ghost" id="out3">${icon("log-out", "sm")}Terminar sessão</button></div></div></div>
    <div class="panel"><div class="body grid"><div class="row" style="justify-content:space-between"><h3>Dispositivos de confiança</h3>${d.devices.length ? `<button class="btn sm ghost danger" id="revall">Retirar todos</button>` : ""}</div>
      <p class="muted">Nestes browsers entras só com email e palavra-passe durante 90 dias. As ações sensíveis pedem sempre o código.</p>
      <div class="list-rows">${dev || `<p class="faint">Nenhum. Marca "Confiar neste dispositivo" ao pôr o código.</p>`}</div></div></div></div>`;
  $("#pw").onclick = async () => { if (await stepUp()) renderChangePassword(false); };
  $("#rc").onclick = () => renderRecoveryCodes(false).catch((e) => toast(errText(e), "bad"));
  $("#out3").onclick = async () => { await Auth.logout(); renderLogin(); };
  $$("[data-rev]").forEach((b) => b.onclick = async () => { if (d.devices.find((x) => x.id === b.dataset.rev)?.current) setDevice(""); run(() => api("trusted_revoke", { id: b.dataset.rev }), "Retirado."); });
  const all = $("#revall"); if (all) all.onclick = async () => { if (await confirmDlg({ title: "Retirar todos os dispositivos", body: "Em todos os browsers volta a ser pedido o código de 2 passos.", ok: "Retirar todos", danger: true })) { setDevice(""); run(() => api("trusted_revoke", { all: true }), "Retirados."); } };
};

// Link de recuperação do email (#access_token=…&type=recovery) ou arranque normal.
i18nDom({ fr: { ...PARTNERS.fr, ...ADMIN.fr }, en: { ...PARTNERS.en, ...ADMIN.en } }, PATTERNS);
(() => {
  if (location.hash.includes("access_token=")) {
    const r = Auth.fromHash(location.hash);
    history.replaceState(null, "", location.pathname);
    if (r) return recoveryFromLink().catch(() => renderLogin());
  }
  boot().catch((e) => { Auth.clear(); renderLogin(e?.code ? errText(e) : ""); });
})();
