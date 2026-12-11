// MelitoPlayer Partners — painel único para parceiros principais, subs e Distributor.
// Todas as permissões são validadas no servidor; aqui só se adapta a interface ao papel.
import { $, $$, ApiError, Auth, busy, call, confirmDlg, debounce, emptyState, errText, errorState, esc, i18nDom, langSwitch, totpBlock, fmtDate, fmtMoney, fmtNum, icon, normCode, rid, skeleton, toast } from "/assets/core.js?v=067b56d19b";
import { PARTNERS, PATTERNS, PATTERNS_MORE } from "/assets/i18n-panels.js?v=9fc104ac4e";
import * as V from "/assets/vault.js?v=b245f8b60f";

const root = $("#root");
let ME = null;           // resposta de "me"
let TOKEN = null;
const vaultState = { data: null, vk: null, entries: [], shared: null, sharedKey: null };

// ───────── API ─────────
async function api(action, body = {}) {
  try { return await call("partner-api", { action, ...body }, { token: TOKEN }); }
  catch (e) {
    if (e instanceof ApiError && [401].includes(e.status)) { Auth.clear(); location.hash = ""; renderLogin(errText(e)); }
    throw e;
  }
}

// ───────── entrada ─────────
function renderLogin(msg = "") {
  root.innerHTML = `<main class="login"><h1 class="sr-only">MelitoPlayer Partners</h1><div class="card">
    <a class="brand" href="/"><img src="/assets/img/simbolo-m-96.webp" alt="" width="37" height="32"><span>MelitoPlayer</span><span class="role">Partners</span></a>
    <form class="panel body grid" id="f-login" autocomplete="on">
      <h3>Entrar</h3>
      ${msg ? `<div class="notice bad">${icon("circle-alert")}<span>${esc(msg)}</span></div>` : ""}
      <div class="field"><label for="em">Email</label><div class="ifield">${icon("mail")}<input class="input" id="em" type="email" autocomplete="username" required></div></div>
      <div class="field"><label for="pw">Palavra-passe</label><div class="ifield">${icon("lock")}<input class="input" id="pw" type="password" autocomplete="current-password" required><button type="button" class="act" id="pweye" aria-label="Mostrar palavra-passe">${icon("eye")}</button></div></div>
      <label class="check"><input type="checkbox" id="rm"> Manter sessão neste dispositivo</label>
      <button class="btn primary block lg" id="go">Entrar</button>
      <div class="row" style="justify-content:space-between"><a class="tap" href="/conta/recuperar/">Esqueci-me da palavra-passe</a><button type="button" class="btn ghost sm" id="legacy">Tenho uma chave de acesso</button></div>
    </form>
    <p class="faint" style="text-align:center;font-size:var(--t-xs)">Ainda não és parceiro? <a class="tap" href="/parceiros/">Conhece o programa</a></p>
    ${langSwitch(["pt", "en", "fr", "es", "de", "it", "nl", "ar"])}
  </div></main>`;
  $("#pweye").onclick = () => { const i = $("#pw"); const v = i.type === "password"; i.type = v ? "text" : "password"; $("#pweye").innerHTML = icon(v ? "eye-off" : "eye"); };
  $("#f-login").onsubmit = async (e) => {
    e.preventDefault(); const b = $("#go"); busy(b, true);
    try {
      const s = await Auth.login($("#em").value.trim(), $("#pw").value, $("#rm").checked);
      const fs = (await Auth.factors(s.access).catch(() => [])).filter((f) => f.status === "verified");
      if (fs.length && Auth.aal(s.access) !== "aal2") return renderMfa(fs[0].id);
      await boot();
    } catch (err) { renderLogin(err.status === 400 ? "Email ou palavra-passe errados." : errText(err)); }
  };
  $("#legacy").onclick = () => {
    root.querySelector("#f-login").innerHTML = `<h3>Entrar com chave de acesso</h3>
      <p class="muted" style="font-size:var(--t-sm)">Usa a chave que recebeste quando a conta foi criada. Depois disso, pede ao suporte a ligação a um email.</p>
      <div class="field"><label for="key">Chave de acesso</label><input class="input mono" id="key" autocomplete="off" required></div>
      <button class="btn primary block lg" id="go2">Entrar</button>`;
    $("#f-login").onsubmit = async (e) => {
      e.preventDefault(); busy($("#go2"), true);
      Auth.save({ legacy: $("#key").value.trim() }, false);
      try { await boot(); } catch (err) { Auth.clear(); renderLogin(errText(err)); }
    };
  };
}
function renderMfa(factorId) {
  root.innerHTML = `<main class="login"><h1 class="sr-only">MelitoPlayer Partners</h1><div class="card"><form class="panel body grid" id="f-mfa">
    <h3>Verificação em 2 passos</h3><p class="muted">Escreve o código de 6 dígitos da tua aplicação de autenticação.</p>
    <div class="field"><label for="otp">Código</label><input class="input code" id="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div>
    <button class="btn primary block lg" id="go">Confirmar</button></form></div></main>`;
  $("#otp").focus();
  $("#f-mfa").onsubmit = async (e) => {
    e.preventDefault(); busy($("#go"), true);
    try { await Auth.verifyTotp(Auth.get().access, factorId, $("#otp").value.trim()); await boot(); }
    catch { toast("Código errado.", "bad"); busy($("#go"), false); }
  };
}

async function boot() {
  TOKEN = await Auth.token();
  if (!TOKEN) return renderLogin();
  try { ME = await api("me"); }
  catch (e) {
    // Conta sem parceiro (ex.: a conta do Admin no mesmo browser), pedido pendente ou suspenso: o servidor
    // recusa com 403 e o painel ficava em branco. Explica sem fechar a sessão (que pode ser a do Admin):
    // só sai se a pessoa escolher entrar com outra conta.
    if (e instanceof ApiError && e.status === 403) {
      root.innerHTML = `<main class="login"><h1 class="sr-only">MelitoPlayer Partners</h1><div class="card"><div class="panel body grid">
        <div class="notice bad">${icon("circle-alert")}<span>${esc(errText(e))}</span></div>
        <button class="btn primary block" id="other">Entrar com outra conta</button>
        <a class="btn block" href="/admin/">Ir para o Admin</a>
        <a class="btn block" href="/parceiros/registo/">Tornar-me parceiro</a></div></div></main>`;
      $("#other").addEventListener("click", () => { Auth.clear(); renderLogin(); });
      return;
    }
    root.innerHTML = errorState(e, "boot-retry");
    $("#boot-retry")?.addEventListener("click", () => location.reload());
    return;
  }
  shell();
  route();
  refreshBell();
}

// ───────── estrutura (Design Kit: barra lateral, barra superior, barra inferior no telemóvel) ─────────
const NAV = [
  ["", "house", "Visão geral"], ["express", "zap", "Ativação Express"], ["clientes", "tv", "Clientes"],
  ["dns", "server", "Servidores DNS"], ["creditos", "wallet", "Créditos"], ["subs", "users", "Sub-revendedores", "principal"],
  ["marca", "palette", "Marca branca"], ["mensagens", "megaphone", "Comunicações"], ["historico", "history", "Histórico"],
  ["suporte", "headset", "Suporte"], ["conta", "user-cog", "Minha conta"],
];
const SUB = {
  "": "Resumo da tua operação no MelitoPlayer.", express: "Ativa, renova ou configura um cliente em segundos.",
  clientes: "Os teus clientes, as licenças e o estado das listas.", dns: "Servidores guardados num cofre cifrado.",
  creditos: "Saldo, compras e tarifa.", subs: "Distribui créditos pela tua rede.", marca: "O teu nome e as tuas cores dentro da app nas TVs.",
  mensagens: "Avisos para as TVs dos teus clientes.", historico: "Todos os movimentos de créditos.", suporte: "Ajuda e contactos.",
  conta: "Dados da conta e segurança.", avisos: "Avisos sobre a tua conta e os teus clientes.",
};
const initials = (s) => String(s || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
function navItems() { return NAV.filter((n) => n[3] !== "principal" || ME.role !== "sub"); }
function shell() {
  const p = ME.partner;
  const tier = ME.role === "sub" ? "Sub-revendedor" : ME.tier ? ME.tier.name : "—";
  const links = navItems().map(([h, ic, l]) => `<a href="#/${h}" data-h="${h}">${icon(ic)}${esc(l)}</a>`).join("");
  const brand = `<img src="/assets/img/simbolo-m-96.webp" alt="" width="37" height="32"><span>MelitoPlayer</span><span class="role">Partners</span>`;
  root.innerHTML = `<div class="app">
    <aside class="side" aria-label="Menu">
      <a class="brand" href="#/">${brand}</a>
      <nav class="nav">${links}</nav>
      <div class="who"><span class="avatar">${esc(initials(p.name))}</span><div class="grow"><strong>${esc(p.name)}</strong><span class="faint">${esc(tier)}</span></div></div>
    </aside>
    <div class="main">
      <header class="top">
        <a class="brand tbrand" href="#/">${brand}</a>
        <form class="search ifield" id="qs" role="search">${icon("search")}<input class="input" id="qsi" type="search" placeholder="Pesquisar cliente pelo código ou referência" aria-label="Pesquisar cliente"></form>
        <span class="spacer"></span>
        <a class="credits" href="#/creditos" title="Saldo de créditos">${icon("wallet", "sm")}<span id="bal">${fmtNum(p.credits)}</span><span class="desk">créditos</span></a>
        <a class="ibtn" href="#/avisos" aria-label="Avisos">${icon("bell")}<span class="dot" id="bdot" hidden></span></a>
        <a class="ibtn desk" href="#/suporte" aria-label="Ajuda">${icon("circle-help")}</a>
        <button class="acct desk" id="acct" aria-haspopup="menu" aria-expanded="false" aria-label="Conta"><span class="avatar">${esc(initials(p.name))}</span>${icon("chevron-down", "sm")}</button>
        <div class="menu-pop" id="acctmenu" role="menu" hidden><div class="head"><strong>${esc(p.name)}</strong><div class="faint">${esc(p.login_email || p.code)}</div></div>
          <a href="#/conta" role="menuitem">${icon("user-cog", "sm")}Minha conta</a><a href="#/suporte" role="menuitem">${icon("headset", "sm")}Suporte</a>
          <button id="logout" role="menuitem">${icon("log-out", "sm")}Sair</button></div>
      </header>
      <main class="content"><div class="page-head"><div><h1 id="title"></h1><p id="sub"></p></div><div id="phx" class="row"></div></div><div id="view" class="vgrid"></div></main>
    </div>
    <nav class="bottomnav" aria-label="Atalhos">
      <a href="#/" data-h="">${icon("house")}Início</a><a href="#/express" data-h="express">${icon("zap")}Ativar</a>
      <a href="#/clientes" data-h="clientes">${icon("tv")}Clientes</a><a href="#/creditos" data-h="creditos">${icon("wallet")}Créditos</a>
      <a href="#" id="more" data-h="__more">${icon("menu")}Mais</a></nav>
    <div class="drawer" id="drawer" role="dialog" aria-label="Menu"><div class="shade"></div><div class="sheet"><div class="grab"></div>
      <div class="who" style="display:flex;gap:10px;align-items:center;padding:4px 8px 12px"><span class="avatar">${esc(initials(p.name))}</span><div><strong>${esc(p.name)}</strong><div class="faint" style="font-size:var(--t-xs)">${esc(tier)}</div></div></div>
      <nav class="nav">${links}<a href="#/avisos" data-h="avisos">${icon("bell")}Avisos</a><button class="btn ghost" id="logout2" style="justify-content:flex-start">${icon("log-out")}Sair</button></nav></div></div>
  </div>`;
  const out = async () => { await Auth.logout(); location.hash = ""; renderLogin(); };
  $("#logout").onclick = out; $("#logout2").onclick = out;
  $("#more").onclick = (e) => { e.preventDefault(); $("#drawer").classList.add("open"); };
  $("#drawer").onclick = (e) => { if (e.target.closest(".shade") || e.target.closest("a")) $("#drawer").classList.remove("open"); };
  const menu = $("#acctmenu");
  $("#acct").onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; $("#acct").setAttribute("aria-expanded", String(!menu.hidden)); };
  document.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest("#acctmenu")) { menu.hidden = true; $("#acct").setAttribute("aria-expanded", "false"); } });
  $("#qs").onsubmit = (e) => { e.preventDefault(); const q = $("#qsi").value.trim(); location.hash = `#/clientes?q=${encodeURIComponent(q)}`; };
}
const setBalance = (n) => { const b = $("#bal"); if (b) b.textContent = fmtNum(n); if (ME) ME.partner.credits = n; $$("[data-bal]").forEach((x) => (x.textContent = fmtNum(n))); };
async function refreshBell() {
  try { const n = await api("notifications"); const u = n.notifications.filter((x) => !x.read_at).length; const d = $("#bdot"); if (d) { d.hidden = !u; d.textContent = u > 9 ? "9+" : String(u); } } catch { /* sem avisos */ }
}

const VIEWS = {};
function route() {
  if (!ME) return;
  const [, page = "", arg = ""] = (location.hash || "#/").split("?")[0].split("/");
  const v = VIEWS[page] ? page : "";
  $$("[data-h]").forEach((a) => (a.dataset.h === v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const label = page === "cliente" ? "Cliente" : page === "avisos" ? "Avisos" : (NAV.find((n) => n[0] === v) || [, , "Visão geral"])[2];
  $("#title").textContent = label; $("#sub").textContent = SUB[page] ?? ""; $("#phx").innerHTML = "";
  document.title = `${label} · MelitoPlayer Partners`;
  $("#view").innerHTML = skeleton(4);
  (VIEWS[page] || VIEWS[""])(decodeURIComponent(arg)).catch((e) => { $("#view").innerHTML = errorState(e, "retry"); const r = $("#retry"); if (r) r.onclick = route; });
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// ───────── visão geral ─────────
const ALERT_TXT = {
  low_balance: (v) => `Saldo baixo: ${plural(v, "crédito", "créditos")}.`, clients_expiring: (v) => `${v === 1 ? "1 cliente acaba" : `${v} clientes acabam`} nos próximos 7 dias.`,
  notifications: (v) => `${plural(v, "aviso", "avisos")} por ler.`, orders_open: (v) => `${plural(v, "compra", "compras")} de créditos em curso.`,
};
const ALERT_GO = { low_balance: "creditos", clients_expiring: "clientes?f=exp7", notifications: "avisos", orders_open: "creditos" };
const noteText = (x) => {
  const p = x.payload || {};
  switch (x.kind) {
    case "clients_expiring": return `${p.count === 1 ? "1 cliente acaba" : `${p.count} clientes acabam`} ${p.days === 1 ? "amanhã" : `dentro de ${p.days} dias`}${p.device_codes?.length ? `: ${p.device_codes.slice(0, 3).join(", ")}${p.device_codes.length > 3 ? "…" : ""}` : ""}.`;
    case "low_balance": return `Saldo baixo: ${p.credits} créditos.`;
    case "tariff_ending": return `A tua tarifa protegida acaba a ${fmtDate(p.ends_at)}.`;
    case "client_bought_direct": return `O cliente ${p.device_code} comprou diretamente no site.`;
    default: return x.kind;
  }
};
const plural = (n, one, many) => `${fmtNum(n)} ${n === 1 ? one : many}`;
const KIND_TXT = { purchase: "Compra", promo: "Créditos experimentais", admin_grant: "Créditos atribuídos", admin_adjust: "Ajuste", transfer_in: "Recebidos do parceiro", transfer_out: "Enviados a sub", activation: "Ativação", retraction: "Anulação", refund: "Reembolso" };
const stat = (ic, v, l, go) => `<a class="stat" href="#/${go}">${`<span class="ic">${icon(ic)}</span>`}<span><span class="v">${esc(v)}</span><span class="l">${esc(l)}</span></span></a>`;
const qrow = (ic, l, v, go) => `<a class="list-row" href="#/${go}"><span class="grow" style="display:flex;gap:10px;align-items:center">${icon(ic)}${esc(l)}</span><strong class="num">${esc(v)}</strong></a>`;
function clientRow(c) {
  const dot = c.status === "blocked" ? "bad" : c.kind === "lifetime" || (c.kind === "annual" && c.days_left > 7) ? "ok" : c.kind === "annual" ? "warn" : c.kind === "trial" ? "info" : "";
  const kind = { trial: "Teste", annual: "Anual", lifetime: "Vitalícia" }[c.kind] || "Sem licença";
  const lists = c.lists_failed ? "lista com falha" : c.lists_pending ? "lista pendente" : c.lists_on_tv ? "configurada na TV" : "";
  return `<a class="list-row" href="#/cliente/${encodeURIComponent(c.device_code)}"><span class="sdot ${dot}"></span><span class="grow"><span class="mono">${esc(c.device_code)}</span>
    <span class="faint" style="display:block;font-size:var(--t-xs)">${esc(c.label ? `${c.label} · ` : "")}${esc(kind)}${lists ? ` · ${esc(lists)}` : ""}</span></span>${c.lists_on_tv && !c.lists_failed ? `<span class="badge ok plain" title="Lista configurada na TV">${icon("check", "sm")}</span>` : ""}${icon("chevron-right", "sm chev")}</a>`;
}
VIEWS[""] = async () => {
  const [d, recent] = await Promise.all([api("dashboard"), api("clients", { filter: "all", limit: 6 }).catch(() => ({ clients: [] }))]);
  setBalance(d.credits);
  const c = d.clients;
  $("#phx").innerHTML = `<a class="btn primary" href="#/express">${icon("zap", "sm")}Ativação Express</a>`;
  $("#view").innerHTML = `
    ${d.alerts.length ? `<div class="grid" style="gap:10px">${d.alerts.map((a) => `<a class="notice ${a.kind === "low_balance" ? "warn" : "info"}" href="#/${ALERT_GO[a.kind] || ""}" style="text-decoration:none">${icon(a.kind === "low_balance" ? "triangle-alert" : "bell")}<span class="grow">${esc(ALERT_TXT[a.kind]?.(a.value) ?? a.kind)}</span>${icon("chevron-right", "sm")}</a>`).join("")}</div>` : ""}
    <div class="stats">
      ${stat("wallet", fmtNum(d.credits), "Créditos disponíveis", "creditos")}${stat("users", fmtNum(c.active), "Clientes ativos", "clientes?f=active")}
      ${stat("flask-conical", fmtNum(c.trial), "Em teste", "clientes?f=trial")}${stat("calendar", fmtNum(c.expiring), "A expirar (7 dias)", "clientes?f=exp7")}
    </div>
    <div class="split">
      <div class="vgrid">
        <div class="panel"><header><h3>${icon("tv")}Clientes recentes</h3><a href="#/clientes" class="btn ghost sm">Ver todos</a></header>
          ${recent.clients.length ? `<div class="list-rows">${recent.clients.map(clientRow).join("")}</div>` : emptyState("tv", "Ainda sem clientes", "Ativa o primeiro cliente com a Ativação Express.")}</div>
        <div class="panel"><header><h3>${icon("history")}Últimos movimentos</h3><a href="#/historico" class="btn ghost sm">Ver tudo</a></header>
          ${d.recent.length ? `<div class="list-rows">${d.recent.map((r) => `<div class="list-row"><span class="grow">${esc(KIND_TXT[r.kind] || r.kind)}<span class="faint mono" style="display:block;font-size:var(--t-xs)">${esc(r.ref || "")}</span></span><span class="faint" style="font-size:var(--t-xs)">${fmtDate(r.created_at, true)}</span><strong class="num" style="min-width:44px;text-align:right">${r.delta > 0 ? "+" : ""}${r.delta}</strong></div>`).join("")}</div>`
            : emptyState("history", "Ainda sem movimentos", "As ativações e compras de créditos aparecem aqui.")}</div>
      </div>
      <div class="vgrid">
        ${balanceCard(d.credits)}
        <div class="panel"><header><h3>Resumo rápido</h3></header><div class="list-rows">
          ${qrow("infinity", "Vitalícios", fmtNum(c.lifetime), "clientes?f=lifetime")}${qrow("circle-x", "Expirados", fmtNum(c.expired), "clientes?f=expired")}
          ${qrow("zap", "Ativações (30 dias)", fmtNum(d.activations_30d), "historico")}${ME.role !== "sub" ? qrow("users-round", "Sub-revendedores ativos", fmtNum(d.active_subs), "subs") : ""}</div></div>
        <div class="panel"><header><h3>${icon("bell")}Avisos</h3><a class="btn ghost sm" href="#/avisos">Ver todos</a></header><div id="notes">${skeleton(2)}</div></div>
      </div>
    </div>`;
  api("notifications").then((n) => {
    const box = $("#notes"); if (!box) return;
    box.innerHTML = n.notifications.length ? `<div class="list-rows">${n.notifications.slice(0, 4).map((x) => `<div class="list-row"><span class="grow" ${x.read_at ? "" : "style='font-weight:600'"}>${esc(noteText(x))}</span><span class="faint" style="font-size:var(--t-xs)">${fmtDate(x.created_at)}</span></div>`).join("")}</div>` : `<div class="body faint" style="font-size:var(--t-sm)">Sem avisos.</div>`;
  }).catch(() => { const b = $("#notes"); if (b) b.innerHTML = ""; });
};
function balanceCard(credits) {
  return `<div class="panel balance-card"><div class="body"><span class="muted" style="font-size:var(--t-sm)">Saldo de créditos</span>
    <div class="big">${icon("layers")}<span data-bal>${fmtNum(credits)}</span></div>
    ${ME.role === "sub" ? `<p class="faint" style="font-size:var(--t-sm)">Os créditos vêm do parceiro principal${ME.partner.parent_name ? ` (${esc(ME.partner.parent_name)})` : ""}.</p>`
      : `<a class="btn primary block" href="#/creditos">${icon("credit-card", "sm")}Comprar créditos</a>`}</div></div>`;
}
VIEWS.avisos = async () => {
  const n = await api("notifications");
  if (n.notifications.some((x) => !x.read_at)) $("#phx").innerHTML = `<button class="btn" id="nread">${icon("check", "sm")}Marcar como lidos</button>`;
  $("#view").innerHTML = `<div class="panel">${n.notifications.length ? `<div class="list-rows">${n.notifications.map((x) => `<div class="list-row"><span class="sdot ${x.read_at ? "" : "info"}"></span><span class="grow" ${x.read_at ? "" : "style='font-weight:600'"}>${esc(noteText(x))}</span><span class="faint" style="font-size:var(--t-xs)">${fmtDate(x.created_at, true)}</span></div>`).join("")}</div>` : emptyState("bell", "Sem avisos")}</div>`;
  $("#nread")?.addEventListener("click", async () => { await api("notifications_read"); refreshBell(); route(); });
};

// ───────── Ativação Express ─────────
// Duas confirmações separadas: a financeira (licença, créditos) e a de configuração (lista na TV).
VIEWS.express = async (prefill) => {
  const costs = ME.credit_cost || { annual: 1, lifetime: 2 };
  const cr = (n) => `${n} crédito${n !== 1 ? "s" : ""}`;
  $("#view").innerHTML = `<div class="xgrid">
  <form class="panel" id="xf" novalidate><div class="body grid" style="gap:18px">
    <div class="seg tall wrap" id="xm" role="group" aria-label="Operação">
      <button type="button" data-m="lic" aria-pressed="true">${icon("badge-check")}Só licença</button><button type="button" data-m="xtream">${icon("server")}Licença + Xtream</button>
      <button type="button" data-m="m3u">${icon("link")}Licença + M3U</button><button type="button" data-m="list">${icon("list")}Só lista</button></div>
    <div class="field" id="xplan"><span class="label">Tipo de licença</span><div class="seg" id="xp" role="group" aria-label="Tipo de licença">
        <button type="button" data-p="annual" aria-pressed="true">${icon("calendar")}Anual · ${cr(costs.annual)}</button>
        <button type="button" data-p="lifetime">${icon("infinity")}Vitalícia · ${cr(costs.lifetime)}</button></div></div>
    <div class="xform">
      <div class="field"><label for="xc">MAC / código do aparelho</label><div class="ifield">${icon("tv")}<input class="input code" id="xc" placeholder="A4:7F:2C:91:E0:3B" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(prefill || "")}"></div>
        <div id="xdev" class="hint">Aparece na TV, em Definições.</div></div>
      <div class="field xl" hidden><label for="xk">Chave da TV (6 dígitos)</label><div class="ifield">${icon("key")}<input class="input code" id="xk" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="000000"></div>
        <div class="hint">Na TV: Adicionar lista. Muda depois de usada.</div></div>
      <div class="field span2 xt" hidden><label for="xdns">Servidor (DNS)</label><div class="ifield">${icon("cloud")}<select class="input" id="xdns"></select></div>
        <div class="ifield" id="xdnsmw" hidden>${icon("globe")}<input class="input" id="xdnsm" placeholder="http://servidor:porta" autocapitalize="none" spellcheck="false" inputmode="url"></div>
        <div class="hint" id="xdnsh"></div></div>
      <div class="field xt" hidden><label for="xu">Utilizador</label><div class="ifield">${icon("user")}<input class="input" id="xu" autocomplete="off" autocapitalize="none" spellcheck="false"></div></div>
      <div class="field xt" hidden><label for="xpw">Palavra-passe</label><div class="ifield">${icon("lock")}<input class="input" id="xpw" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" data-lpignore="true">
        <button type="button" class="act" id="xeye" aria-label="Mostrar palavra-passe" aria-pressed="false">${icon("eye")}</button></div></div>
      <div class="field span2 x3" hidden><label for="xurl">Endereço M3U</label><div class="ifield">${icon("link")}<input class="input" id="xurl" placeholder="http://…/get.php?…" autocapitalize="none" spellcheck="false" inputmode="url"></div></div>
      <div class="field span2 xl" hidden><label for="xn">Nome da lista</label><div class="ifield">${icon("layers")}<input class="input" id="xn" maxlength="40" value="Lista principal"></div></div>
    </div>
    <div id="xsum" class="costline"></div>
    <div class="xactions"><button type="button" class="btn" id="xclear">${icon("trash-2", "sm")}Limpar</button><button class="btn primary" id="xgo">${icon("zap", "sm")}<span id="xgol">Ativar licença</span></button></div>
  </div></form>
  <div class="xside">
    <section class="panel" id="xres" hidden aria-live="polite"></section>
    ${balanceCard(ME.partner.credits)}
    <div class="panel" id="xquick"><header><h3>Resumo rápido</h3></header><div class="list-rows">${skeleton(3)}</div></div>
  </div></div>`;
  api("dashboard").then((d) => {
    const q = $("#xquick .list-rows"); if (!q) return; const c = d.clients;
    q.innerHTML = qrow("users", "Clientes ativos", fmtNum(c.active), "clientes?f=active") + qrow("infinity", "Vitalícios", fmtNum(c.lifetime), "clientes?f=lifetime")
      + qrow("flask-conical", "Em teste", fmtNum(c.trial), "clientes?f=trial") + qrow("calendar", "A expirar (7 dias)", fmtNum(c.expiring), "clientes?f=exp7");
  }).catch(() => $("#xquick")?.remove());

  let mode = "lic", plan = "annual", dev = null;
  const sel = (grp, attr, val) => $$(`#${grp} button`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[attr] === val)));
  $("#xm").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; mode = b.dataset.m; sel("xm", "m", mode); paint(); };
  $("#xp").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; plan = b.dataset.p; sel("xp", "p", plan); paint(); };
  $("#xeye").onclick = () => { const i = $("#xpw"); const show = i.type === "password"; i.type = show ? "text" : "password"; $("#xeye").setAttribute("aria-pressed", String(show)); $("#xeye").setAttribute("aria-label", show ? "Ocultar palavra-passe" : "Mostrar palavra-passe"); $("#xeye").innerHTML = icon(show ? "eye-off" : "eye"); };
  // DNS do cofre (se estiver aberto neste dispositivo)
  const dns = await vaultEntriesForExpress();
  $("#xdns").innerHTML = dns.map((e, i) => `<option value="${i}" ${e.is_default ? "selected" : ""}>${esc(e.name)}${e.shared ? " · partilhado" : ""}</option>`).join("") + `<option value="manual">Outro endereço…</option>`;
  $("#xdnsh").innerHTML = dns.length ? "" : vaultState.data ? "Abre o cofre em Servidores DNS para usar os teus servidores." : `Guarda servidores em <a href="#/dns">Servidores DNS</a> para os escolheres aqui.`;
  const syncDns = () => { $("#xdnsmw").hidden = $("#xdns").value !== "manual"; };
  $("#xdns").onchange = syncDns; syncDns();

  function paint() {
    const withLic = mode !== "list", withList = mode !== "lic";
    $("#xplan").hidden = !withLic;
    $$(".xl").forEach((x) => (x.hidden = !withList));
    $("#xc").closest(".field").classList.toggle("span2", !withList);
    $$(".xt").forEach((x) => (x.hidden = !(mode === "xtream" || mode === "list")));
    $$(".x3").forEach((x) => (x.hidden = mode !== "m3u"));
    const cost = withLic ? costs[plan] : 0;
    const warn = dev?.ownership === "other_partner" || (dev?.license?.kind === "lifetime" && withLic) || (withLic && ME.partner.credits < cost);
    const cur = dev ? (dev.license?.kind ? `Licença atual: ${({ trial: "teste", annual: "anual", lifetime: "vitalícia" })[dev.license.kind]}${dev.license.ends_at ? ` até ${fmtDate(dev.license.ends_at)}` : ""}` : dev.ownership === "other_partner" ? "Cliente de outro parceiro" : "Sem licença ativa") : "";
    $("#xsum").className = `costline ${warn ? "warn" : ""}`;
    $("#xsum").innerHTML = withLic
      ? `<span>${icon(warn ? "triangle-alert" : "layers", "sm")} Custo: <strong>${cr(cost)}</strong></span><span>Saldo depois: <strong>${fmtNum(ME.partner.credits - cost)}</strong></span>${cur ? `<span class="full faint">${esc(cur)}</span>` : ""}`
      : `<span>${icon("info", "sm")} Configurar listas não gasta créditos.</span>${cur ? `<span class="full faint">${esc(cur)}</span>` : ""}`;
    $("#xgol").textContent = mode === "lic" ? "Ativar licença" : mode === "list" ? "Enviar lista" : "Ativar e enviar lista";
  }
  const check = debounce(async () => {
    const code = normCode($("#xc").value); dev = null;
    if (!code) { $("#xdev").textContent = "Aparece na TV, em Definições."; paint(); return; }
    $("#xdev").textContent = "A verificar…";
    try {
      dev = await api("device_check", { device_code: code });
      $("#xdev").innerHTML = `${dev.status === "blocked" ? "<span class='badge bad'>bloqueado</span>" : dev.ownership === "yours" ? "<span class='badge ok'>teu cliente</span>" : dev.ownership === "free" ? "<span class='badge info'>disponível</span>" : "<span class='badge warn'>de outro parceiro</span>"} ${dev.can_receive_lists ? "" : "<span class='faint'>· a TV ainda não pode receber listas (app antiga)</span>"}`;
    } catch (e) { $("#xdev").textContent = errText(e); }
    paint();
  }, 350);
  $("#xc").oninput = check; if (prefill) check();
  paint();
  $("#xclear").onclick = () => { $("#xf").reset(); $("#xn").value = "Lista principal"; dev = null; $("#xdev").textContent = "Aparece na TV, em Definições."; $("#xres").hidden = true; syncDns(); paint(); $("#xc").focus(); };

  // Estado da operação: licença e lista mostradas em separado.
  let R = null;
  const LIST_TXT = { sending: ["info", "À espera da TV"], received: ["info", "Recebida, a configurar"], on_tv: ["ok", "Configurada na TV"], decrypt_failed: ["bad", "Falha de decifragem"],
    config_failed: ["bad", "Falha de configuração"], expired: ["bad", "Expirou"], busy: ["info", "A enviar…"], error: ["bad", "Não enviada"] };
  function renderResult() {
    const box = $("#xres"); box.hidden = false;
    const L = R.lic, S = R.list;
    let kind, title, text;
    if (L.state === "busy" || (S && S.state === "busy")) { kind = "busy"; title = L.state === "busy" ? "A ativar…" : "A enviar a lista…"; text = "Um momento."; }
    else if (L.state === "skip" && S && ["sending", "received"].includes(S.state)) { kind = "busy"; title = "Lista enviada"; text = "À espera da TV: o estado atualiza sozinho."; }
    else if (L.state === "bad") { kind = "bad"; title = "A licença não foi ativada"; text = L.text; }
    else if (S && ["decrypt_failed", "config_failed", "expired", "error"].includes(S.state)) { kind = L.state === "ok" ? "warn" : "bad"; title = L.state === "ok" ? "Licença ativada; a lista falhou" : "A lista não foi configurada"; text = S.text; }
    else if (S && S.state === "on_tv") { kind = "ok"; title = "Operação concluída!"; text = L.state === "ok" ? "Licença ativada e lista configurada na TV." : "Lista configurada na TV."; }
    else if (S) { kind = "ok"; title = "Licença ativada"; text = "A lista está à espera da TV: o estado atualiza sozinho."; }
    else { kind = "ok"; title = L.duplicate ? "Já estava ativada" : "Licença ativada"; text = L.duplicate ? "Pedido repetido: não houve nova cobrança." : "O cliente já pode usar a app."; }
    const ring = { ok: "check", warn: "triangle-alert", bad: "x", busy: "loader" }[kind];
    const [lk, lt] = S ? LIST_TXT[S.state] || ["", S.state] : [];
    box.innerHTML = `<div class="result-head ${kind}"><span class="ring">${icon(ring)}</span><h3>${esc(title)}</h3><p>${esc(text || "")}</p></div>
      <div class="body rows" style="padding-top:6px;padding-bottom:6px">
        <div class="rrow"><span class="k">${icon("tv", "sm")}Aparelho</span><span class="v mono">${esc(R.code)}</span></div>
        ${L.state !== "skip" ? `<div class="rrow"><span class="k">${icon("badge-check", "sm")}Licença</span><span class="v">${L.state === "ok" ? (R.plan === "lifetime" ? "Vitalícia" : "Anual") : L.state === "busy" ? "…" : "<span class='badge bad'>não ativada</span>"}</span></div>
          <div class="rrow"><span class="k">${icon("layers", "sm")}Créditos consumidos</span><span class="v">${L.state === "ok" ? (L.duplicate ? "0 (repetido)" : cr(costs[R.plan])) : "0"}</span></div>
          ${L.state === "ok" ? `<div class="rrow"><span class="k">${icon("calendar", "sm")}Válida até</span><span class="v">${R.plan === "lifetime" ? "Sem fim" : fmtDate(L.ends_at)}</span></div>` : ""}` : ""}
        ${S ? `<div class="rrow"><span class="k">${icon("list", "sm")}Lista</span><span class="v">${esc(R.listName)}</span></div>
          <div class="rrow"><span class="k">${icon("send", "sm")}Estado da entrega</span><span class="v"><span class="badge ${lk}">${esc(lt)}</span></span></div>
          ${S.state !== "on_tv" && S.text && kind !== "busy" ? `<p class="faint" style="font-size:var(--t-xs);padding:8px 0">${esc(S.text)}</p>` : ""}` : ""}
      </div>
      <div class="body xactions" style="border-top:1px solid var(--line)">${kind === "busy" ? "" : `
        ${S && ["decrypt_failed", "config_failed", "expired", "error"].includes(S.state) ? `<button class="btn" id="xretry">${icon("refresh-cw", "sm")}Repetir só a lista</button>` : `<button class="btn" id="xagain">${icon("plus", "sm")}Ativar outro</button>`}
        <a class="btn" href="#/cliente/${encodeURIComponent(R.code)}">Ver cliente ${icon("external-link", "sm")}</a>`}</div>`;
    $("#xagain")?.addEventListener("click", () => { $("#xclear").click(); });
    $("#xretry")?.addEventListener("click", () => {
      mode = "list"; sel("xm", "m", mode); $("#xk").value = ""; paint();
      toast("Pede uma chave nova na TV (Adicionar lista) e envia de novo. Não é cobrado outra vez.");
      $("#xk").focus();
    });
  }

  $("#xf").onsubmit = async (e) => {
    e.preventDefault();
    const code = normCode($("#xc").value);
    if (!code) { $("#xc").setAttribute("aria-invalid", "true"); toast(errText("invalid_device_code"), "bad"); $("#xc").focus(); return; }
    $("#xc").removeAttribute("aria-invalid");
    const withLic = mode !== "list", withList = mode !== "lic";
    let listPayload = null;
    if (withList) {
      listPayload = buildList(mode, dns);
      if (!listPayload) return;
      if (!/^\d{6}$/.test($("#xk").value.trim())) { $("#xk").setAttribute("aria-invalid", "true"); toast("A chave da TV tem 6 dígitos.", "bad"); $("#xk").focus(); return; }
      $("#xk").removeAttribute("aria-invalid");
    }
    R = { code, plan, listName: listPayload?.name, lic: { state: withLic ? "busy" : "skip" }, list: withList ? { state: "busy" } : null };
    renderResult();
    if (matchMedia("(max-width: 1180px)").matches) $("#xres").scrollIntoView({ behavior: "smooth", block: "start" });
    const btn = $("#xgo"); busy(btn, true);
    if (withLic) {
      // O mesmo pedido repetido (falha de rede) reutiliza o request_id: nunca cobra duas vezes.
      const key = `xreq:${code}:${plan}`;
      const reqId = sessionStorage.getItem(key) || rid(); sessionStorage.setItem(key, reqId);
      try {
        const r = await api("activate", { device_code: code, plan, request_id: reqId });
        sessionStorage.removeItem(key); setBalance(r.credits);
        R.lic = { state: "ok", ends_at: r.ends_at, duplicate: r.duplicate };
      } catch (err) {
        if (err.code !== "network") sessionStorage.removeItem(key);
        R.lic = { state: "bad", text: errText(err) + (err.code === "network" ? " Podes repetir: não será cobrado duas vezes." : "") };
        if (R.list) R.list = null;
      }
      renderResult(); check();
    }
    if (withList && R.lic.state !== "bad") {
      await sendList(code, $("#xk").value.trim(), listPayload, (state, text) => { R.list = { state, text }; renderResult(); });
    }
    busy(btn, false);
  };
};
function buildList(mode, dns) {
  const name = $("#xn").value.trim() || "Lista principal";
  if (mode === "m3u") {
    const url = $("#xurl").value.trim();
    if (!/^https?:\/\/\S+$/i.test(url)) { $("#xurl").setAttribute("aria-invalid", "true"); toast("Endereço M3U inválido.", "bad"); return null; }
    return { name, source_type: "m3u", content: { type: "m3u", url } };
  }
  const server = $("#xdns").value === "manual" ? $("#xdnsm").value.trim() : dns[Number($("#xdns").value)]?.url;
  if (!server || !/^https?:\/\/\S+$/i.test(server)) { toast("Escolhe ou escreve o endereço do servidor (http://…).", "bad"); return null; }
  const username = $("#xu").value, password = $("#xpw").value;   // sem trim: não alterar credenciais legítimas
  if (!username || !password) { toast("Utilizador e palavra-passe são obrigatórios.", "bad"); return null; }
  return { name, source_type: "xtream", content: { type: "xtream", server, username, password } };
}
/** Envio da lista cifrada para a TV. Estados reais: pendente → recebida → configurada (ou falha). */
async function sendList(code, pairKey, payload, onState) {
  const MSG = { sending: "A TV recebe a lista na próxima verificação (com a app aberta, segundos).", received: "A TV recebeu a lista e está a configurá-la.",
    decrypt_failed: "A TV mudou de chave. Pede uma chave nova na TV e envia de novo.", config_failed: "A TV não conseguiu guardar a lista. Envia de novo.",
    expired: "A TV não foi buscar a lista em 7 dias." };
  try {
    onState("busy", "A ligar à TV…");
    const pair = await call("list-pair", { device_code: code, pair_key: pairKey });
    const ciphertext = await V.sealForTv(pair.tv_public_key, payload.content);   // cifrado aqui: o servidor não consegue ler
    const up = await call("list-upload", { action: "add", name: payload.name, source_type: payload.source_type, ciphertext }, { token: pair.upload_token });
    onState("sending", MSG.sending);
    const listId = (up.lists || []).filter((x) => x.name === payload.name).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0]?.id;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      const ls = await call("site-lists", {}, { token: pair.upload_token, method: "GET" }).catch(() => null);
      const l = ls?.lists?.find((x) => x.id === listId);
      if (!l) continue;
      onState(l.status, MSG[l.status] || "");
      if (["on_tv", "decrypt_failed", "config_failed", "expired"].includes(l.status)) break;
    }
  } catch (err) {
    onState("error", errText(err));
  }
}

// ───────── Clientes ─────────
const FILTERS = [["all", "Todos"], ["active", "Ativos"], ["lifetime", "Vitalícios"], ["trial", "Em teste"], ["exp7", "A expirar 7d"], ["exp3", "3d"], ["exp1", "1d"], ["expired", "Expirados"], ["nolicense", "Sem licença"], ["blocked", "Bloqueados"]];
VIEWS.clientes = async () => {
  const qs = new URLSearchParams((location.hash.split("?")[1]) || "");
  let filter = qs.get("f") || "all", q = qs.get("q") || "", scope = "own", cursor = null;
  $("#view").innerHTML = `<div class="toolbar"><div class="ifield grow">${icon("search")}<input class="input" id="cq" type="search" placeholder="Pesquisar por código ou referência" value="${esc(q)}"></div>
      ${ME.role !== "sub" ? `<div class="seg" id="cs"><button data-s="own" aria-pressed="true">Meus</button><button data-s="network">Rede</button></div>` : ""}
      <a class="btn primary" href="#/express">${icon("plus", "sm")}Ativar</a></div>
    <div class="chips" id="cf">${FILTERS.map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${k === filter}">${l}</button>`).join("")}</div>
    <div class="panel"><div id="cl">${skeleton(6)}</div><div class="body" id="cm" hidden><button class="btn block" id="cmore">Carregar mais</button></div></div>`;
  const load = async (reset) => {
    if (reset) { cursor = null; $("#cl").innerHTML = skeleton(6); }
    try {
      const r = await api("clients", { filter, q, scope, cursor, limit: 50 });
      const rows = r.clients.map((c) => `<tr class="click" data-c="${esc(c.device_code)}">
          <td><span class="mono">${esc(c.device_code)}</span>${c.label ? `<div class="faint">${esc(c.label)}</div>` : ""}</td>
          <td>${stateBadge(c)}</td>
          <td class="num">${c.days_left != null && c.kind !== "lifetime" ? `${c.days_left} d` : c.kind === "lifetime" ? "∞" : "—"}</td>
          <td data-hide-sm>${listBadge(c)}</td><td data-hide-sm class="faint">${esc(c.app_version || "—")}</td>
          <td data-hide-sm class="faint">${fmtDate(c.last_seen_at)}</td>${c.network ? `<td data-hide-sm><span class="badge plain">${esc(c.reseller_code)}</span></td>` : "<td data-hide-sm></td>"}</tr>`).join("");
      const head = `<thead><tr><th>Aparelho</th><th>Licença</th><th class="num">Dias</th><th>Listas</th><th>Versão</th><th>Última ligação</th><th></th></tr></thead>`;
      const mob = r.clients.map(clientRow).join("");
      if (reset) $("#cl").innerHTML = r.clients.length ? `<div class="table-wrap only-desk"><table class="t">${head}<tbody>${rows}</tbody></table></div><div class="list-rows only-mob">${mob}</div>` : emptyState("tv", "Sem clientes neste filtro", "Ativa o primeiro cliente com a Ativação Express.");
      else { $("#cl tbody").insertAdjacentHTML("beforeend", rows); $("#cl .only-mob").insertAdjacentHTML("beforeend", mob); }
      cursor = r.next_cursor; $("#cm").hidden = !cursor;
      $$("#cl tr.click").forEach((tr) => tr.onclick = () => (location.hash = `#/cliente/${encodeURIComponent(tr.dataset.c)}`));
    } catch (e) { $("#cl").innerHTML = `<div class="body">${errorState(e)}</div>`; }
  };
  $("#cf").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; filter = b.dataset.f; $$("#cf .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); load(true); };
  $("#cq").oninput = debounce(() => { q = $("#cq").value.trim(); load(true); }, 300);
  if ($("#cs")) $("#cs").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; scope = b.dataset.s; $$("#cs button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); load(true); };
  $("#cmore").onclick = () => load(false);
  await load(true);
};
function stateBadge(c) {
  if (c.status === "blocked") return `<span class="badge bad">Bloqueado</span>`;
  if (c.kind === "lifetime") return `<span class="badge ok">Vitalícia</span>`;
  if (c.kind === "annual") return c.days_left <= 7 ? `<span class="badge warn">Acaba em ${c.days_left} d</span>` : `<span class="badge ok">Anual</span>`;
  if (c.kind === "trial") return `<span class="badge info">Teste</span>`;
  return `<span class="badge">Expirada</span>`;
}
const listBadge = (c) => c.lists_failed ? `<span class="badge bad">${c.lists_failed} falhou</span>` : c.lists_pending ? `<span class="badge info">${c.lists_pending} pendente</span>` : c.lists_on_tv ? `<span class="badge ok">${c.lists_on_tv} na TV</span>` : `<span class="faint">—</span>`;

VIEWS.cliente = async (code) => {
  const r = await api("client", { device_code: code });
  const c = r.client;
  const LS = { sending: "Pendente", received: "Recebida", on_tv: "Configurada", decrypt_failed: "Falha de decifragem", config_failed: "Falha de configuração", deleting: "A remover", expired: "Expirada" };
  $("#view").innerHTML = `<div class="row"><a class="btn ghost sm" href="#/clientes">${icon("chevron-left", "sm")}Clientes</a></div>
  <div class="split">
   <div class="grid">
    <div class="panel"><header><h3 class="mono">${esc(c.device_code)}</h3>${stateBadge({ ...c, days_left: c.ends_at ? Math.ceil((new Date(c.ends_at) - Date.now()) / 864e5) : null })}</header>
     <div class="body"><dl class="kv">
      <dt>Licença</dt><dd>${esc({ trial: "Teste", annual: "Anual", lifetime: "Vitalícia" }[c.kind] || "Sem licença")}${c.ends_at ? ` · até ${fmtDate(c.ends_at)}` : ""}</dd>
      <dt>Versão da app</dt><dd>${esc(c.app_version || "—")}</dd><dt>Última ligação</dt><dd>${fmtDate(c.last_seen_at, true)}</dd>
      <dt>Relação</dt><dd>${c.relation === "own" ? "Teu cliente" : "Cliente da tua rede"}</dd></dl></div></div>
    <div class="panel"><header><h3>Listas enviadas</h3></header>
      ${r.lists.length ? `<div class="list-rows">${r.lists.map((l) => `<div class="list-row"><div class="grow">${esc(l.name)} <span class="faint">${esc(l.source_type)}</span></div><span class="badge ${l.status === "on_tv" ? "ok" : /failed/.test(l.status) ? "bad" : "info"}">${esc(LS[l.status] || l.status)}</span></div>`).join("")}</div>`
        : emptyState("list", "Sem listas", "O cliente gere as suas próprias listas. Podes configurar uma com a chave da TV.")}
      <div class="body"><a class="btn sm" href="#/express/${encodeURIComponent(c.device_code)}">${icon("send", "sm")}Configurar ou substituir lista</a></div></div>
    <div class="panel"><header><h3>Histórico</h3></header>
      ${r.history.length ? `<div class="table-wrap"><table class="t"><tbody>${r.history.map((h) => `<tr><td>${esc(KIND_TXT[h.kind] || h.kind)}${h.note ? `<div class="faint">${esc(h.note)}</div>` : ""}</td><td class="num">${h.delta > 0 ? "+" : ""}${h.delta}</td><td class="faint">${fmtDate(h.created_at, true)}</td>
        <td>${h.retractable ? `<button class="btn sm danger" data-rt="${h.id}">${icon("undo-2", "sm")}Anular</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : emptyState("history", "Sem histórico")}</div>
   </div>
   <div class="grid">
    <div class="panel"><header><h3>Ações</h3></header><div class="body grid">
      <a class="btn primary block" href="#/express/${encodeURIComponent(c.device_code)}">${icon("refresh-cw", "sm")}Renovar</a>
      <button class="btn block" id="msg1">${icon("send", "sm")}Mensagem para os meus clientes</button></div></div>
    <form class="panel" id="nf"><header><h3>Referência e notas</h3></header><div class="body grid">
      <div class="field"><label for="nl">Referência interna</label><input class="input" id="nl" maxlength="60" value="${esc(c.label || "")}" placeholder="ex.: Sr. Silva — sala"></div>
      <div class="field"><label for="nn">Notas</label><textarea class="input" id="nn" maxlength="1000">${esc(c.notes || "")}</textarea></div>
      <button class="btn">Guardar</button><p class="faint" style="font-size:var(--t-xs)">Só tu vês estas notas.</p></div></form>
   </div></div>`;
  $("#nf").onsubmit = async (e) => { e.preventDefault(); await api("client_note", { device_code: c.device_code, label: $("#nl").value, notes: $("#nn").value }); toast("Guardado.", "ok"); };
  $("#msg1").onclick = () => (location.hash = "#/mensagens");
  $$("[data-rt]").forEach((b) => b.onclick = async () => {
    const reason = await confirmDlg({ title: "Anular ativação", body: `Os créditos voltam ao teu saldo e a licença volta ao estado anterior. Limite: ${ME.retraction?.max_per_30_days ?? 5} anulações em 30 dias.`, ok: "Anular", danger: true, input: { label: "Motivo", required: true, placeholder: "ex.: código errado" } });
    if (!reason) return;
    try { const res = await api("retract", { ledger_id: Number(b.dataset.rt), reason, request_id: rid() }); setBalance(res.credits); toast("Ativação anulada.", "ok"); route(); }
    catch (err) { toast(errText(err), "bad"); }
  });
};

// ───────── Servidores DNS (cofre cifrado) ─────────
async function loadVault() {
  const dev = await V.deviceKeys(ME.partner.id);
  const g = await api("vault_get", { device_public_key: dev.publicB64 });
  vaultState.data = g.vault; vaultState.limit = g.limit; vaultState.raw = g.entries; vaultState.sharedRaw = g.shared; vaultState.trusted = !!g.device;
  if (g.vault && g.device && !vaultState.vk) {
    try { vaultState.vk = await V.openWithDevice(ME.partner.id, g.device.wrapped_vault_key); } catch { vaultState.vk = null; }
  }
  if (vaultState.vk) await decryptAll();
  return g;
}
async function decryptAll() {
  const vk = vaultState.vk; const out = [];
  let sharedKeyOwner = null;
  if (vaultState.data?.shared_key_enc) { try { sharedKeyOwner = await V.openSharedKeyOwner(vk, vaultState.data.shared_key_enc); } catch { /* sem chave */ } }
  vaultState.sharedKey = sharedKeyOwner;
  for (const e of vaultState.raw || []) {
    const key = e.collection === "shared" ? sharedKeyOwner : vk;
    try { out.push({ ...e, ...(await V.decryptEntry(key, e.ciphertext)), own: true }); } catch { out.push({ ...e, name: "(não foi possível decifrar)", url: "", broken: true }); }
  }
  if (vaultState.sharedRaw) {
    try {
      const sk = await V.openSharedKeySub(vk, vaultState.data, vaultState.sharedRaw.wrapped_key);
      for (const e of vaultState.sharedRaw.entries) out.push({ ...e, ...(await V.decryptEntry(sk, e.ciphertext)), shared: true, fromParent: true });
    } catch { /* partilha ainda não legível */ }
  }
  vaultState.entries = out;
}
async function vaultEntriesForExpress() {
  try { if (!vaultState.data) await loadVault(); } catch { return []; }
  return vaultState.vk ? vaultState.entries.filter((e) => !e.broken).sort((a, b) => (b.is_default ? 1 : 0) - (a.is_default ? 1 : 0)) : [];
}
VIEWS.dns = async () => {
  await loadVault();
  const v = $("#view");
  if (!vaultState.data) {
    v.innerHTML = `<div class="panel"><div class="body grid" style="max-width:640px">
      <h3>Guarda os teus servidores num cofre cifrado</h3>
      <p class="muted">Os servidores são cifrados neste browser antes de serem guardados. O MelitoPlayer não consegue lê-los. Funcionam em todos os teus dispositivos de confiança e aparecem já escolhidos na Ativação Express.</p>
      <div class="notice">${icon("key-round")}<span>Vais receber uma <strong>chave de recuperação</strong>. Guarda-a num gestor de palavras-passe ou em papel. Sem ela e sem nenhum dispositivo de confiança, perdes só esta lista de servidores — as licenças, os créditos e as listas já nas TVs não são afetados.</span></div>
      <button class="btn primary lg" id="vinit">${icon("lock")}Criar cofre neste dispositivo</button></div></div>`;
    $("#vinit").onclick = async () => {
      const b = $("#vinit"); busy(b, true);
      try {
        const res = await V.createVault(ME.partner.id);
        v.innerHTML = `<div class="panel"><div class="body grid" style="max-width:640px"><h3>A tua chave de recuperação</h3>
          <p class="muted">Aparece só esta vez. Copia-a para um sítio seguro.</p><div class="code-box" id="rc">${esc(res.recoveryCode)}</div>
          <div class="row"><button class="btn" id="rcopy">${icon("copy", "sm")}Copiar</button></div>
          <label class="check"><input type="checkbox" id="rok"> Guardei a chave de recuperação num sítio seguro.</label>
          <button class="btn primary" id="rgo" disabled>Concluir</button></div></div>`;
        $("#rcopy").onclick = async () => { await navigator.clipboard.writeText(res.recoveryCode); toast("Copiada.", "ok"); };
        $("#rok").onchange = () => ($("#rgo").disabled = !$("#rok").checked);
        $("#rgo").onclick = async () => {
          busy($("#rgo"), true);
          await api("vault_init", { ...res.payload, label: deviceLabel() });
          vaultState.vk = res.vk; vaultState.data = null; route();
        };
      } catch (e) { toast(errText(e), "bad"); busy(b, false); }
    };
    return;
  }
  if (!vaultState.trusted || !vaultState.vk) {
    const dev = await V.deviceKeys(ME.partner.id);
    const code = await V.pairingCode(dev.publicB64);
    v.innerHTML = `<div class="panel"><div class="body grid" style="max-width:640px"><h3>Abrir o cofre neste dispositivo</h3>
      <p class="muted">Este dispositivo ainda não é de confiança. Escolhe uma opção:</p>
      <div class="panel"><div class="body grid"><strong>${icon("smartphone")} Aprovar a partir de outro dispositivo</strong>
        <p class="muted" style="font-size:var(--t-sm)">No dispositivo onde já usas o cofre, abre Servidores DNS e aprova o pedido. Confirma que o código é igual nos dois ecrãs:</p>
        <div class="code-box" style="text-align:center;font-size:var(--t-2xl)">${esc(code)}</div><button class="btn" id="vreq">Pedir aprovação</button><div id="vreqs" class="hint"></div></div></div>
      <form class="panel" id="vrec"><div class="body grid"><strong>${icon("key-round")} Usar a chave de recuperação</strong>
        <input class="input mono" id="vrc" placeholder="XXXX-XXXX-XXXX-…" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn">Abrir</button></div></form>
    </div></div>`;
    $("#vreq").onclick = async () => {
      await api("vault_request", { device_public_key: dev.publicB64, label: deviceLabel() });
      $("#vreqs").textContent = "Pedido enviado. À espera de aprovação (15 minutos)…";
      for (let i = 0; i < 90; i++) {
        await new Promise((r) => setTimeout(r, 10000));
        const g = await api("vault_get", { device_public_key: dev.publicB64 }).catch(() => null);
        if (g?.device) { vaultState.vk = null; route(); return; }
      }
      $("#vreqs").textContent = "O pedido expirou. Tenta de novo.";
    };
    $("#vrec").onsubmit = async (e) => {
      e.preventDefault();
      try {
        const r = await V.openWithRecovery(ME.partner.id, vaultState.data, $("#vrc").value);
        await api("vault_recover_device", { ...r.device, label: deviceLabel() });
        vaultState.vk = r.vk; route();
      } catch { toast("Chave de recuperação errada.", "bad"); }
    };
    return;
  }
  const own = vaultState.entries.filter((e) => e.own);
  const fromParent = vaultState.entries.filter((e) => e.fromParent);
  const [reqs, devs] = await Promise.all([api("vault_requests"), api("vault_devices")]);
  v.innerHTML = `
   ${await Promise.all(reqs.requests.map(async (r) => `<div class="notice info">${icon("smartphone")}<span class="grow">Pedido de <strong>${esc(r.label)}</strong> para abrir o cofre. Código: <strong class="mono">${esc(await V.pairingCode(r.device_public_key))}</strong>. Só aproves se o código for igual no outro ecrã.</span>
      <button class="btn sm primary" data-ap="${r.id}" data-pk="${esc(r.device_public_key)}">Aprovar</button><button class="btn sm" data-dn="${r.id}">Recusar</button></div>`)).then((x) => x.join(""))}
   <div class="toolbar"><input class="input grow" id="dq" type="search" placeholder="Pesquisar servidores"><span class="faint">${own.length} / ${vaultState.limit}</span><button class="btn primary" id="dadd">${icon("plus", "sm")}Adicionar</button></div>
   <div class="panel"><div id="dl"></div></div>
   ${fromParent.length ? `<div class="panel"><header><h3>Partilhados pelo parceiro principal</h3></header><div class="list-rows">${fromParent.map((e) => `<div class="list-row"><div class="grow"><strong>${esc(e.name)}</strong><div class="faint mono">${esc(e.url)}</div></div>${e.is_default ? `<span class="badge info">predefinido</span>` : ""}</div>`).join("")}</div></div>` : ""}
   ${ME.role !== "sub" ? `<div class="panel"><header><h3>Partilha com sub-revendedores</h3><button class="btn sm" id="dshare">${icon("share-2", "sm")}Gerir partilha</button></header><div class="body faint" style="font-size:var(--t-sm)">Os servidores marcados como "partilhados" ficam visíveis para os subs que autorizares. Os privados nunca saem do teu cofre.</div></div>` : ""}
   <div class="panel"><header><h3>Dispositivos de confiança</h3></header><div class="list-rows">${devs.devices.map((d) => `<div class="list-row"><div class="grow">${icon(/iphone|android|telem/i.test(d.label) ? "smartphone" : "monitor", "sm")} <strong>${esc(d.label)}</strong><div class="faint">Adicionado ${fmtDate(d.created_at)} · visto ${fmtDate(d.last_seen_at)}</div></div>
      ${d.revoked_at ? `<span class="badge">revogado</span>` : `<button class="btn sm danger" data-rv="${d.id}">Revogar</button>`}</div>`).join("")}</div></div>`;
  const paintList = () => {
    const q = ($("#dq").value || "").toLowerCase();
    const rows = own.filter((e) => !q || `${e.name} ${e.url}`.toLowerCase().includes(q));
    $("#dl").innerHTML = rows.length ? `<div class="list-rows">${rows.map((e) => `<div class="list-row"><div class="grow"><strong>${esc(e.name)}</strong> ${e.collection === "shared" ? `<span class="badge plain">partilhado</span>` : ""}<div class="faint mono">${esc(e.url)}</div><div class="faint" style="font-size:var(--t-xs)">Alterado ${fmtDate(e.updated_at)}</div></div>
      ${e.is_default ? `<span class="badge info">predefinido</span>` : `<button class="btn sm ghost" data-df="${e.id}">Predefinir</button>`}<button class="btn sm ghost" data-ed="${e.id}" aria-label="Editar">${icon("pencil", "sm")}</button><button class="btn sm ghost danger" data-ar="${e.id}" aria-label="Arquivar">${icon("archive", "sm")}</button></div>`).join("")}</div>`
      : emptyState("server", "Sem servidores guardados", "Adiciona o primeiro: fica cifrado neste browser antes de ser guardado.");
    $$("[data-ed]").forEach((b) => b.onclick = () => editEntry(own.find((x) => x.id === b.dataset.ed)));
    $$("[data-df]").forEach((b) => b.onclick = async () => { const e = own.find((x) => x.id === b.dataset.df); await saveEntry({ ...e, is_default: true }); });
    $$("[data-ar]").forEach((b) => b.onclick = async () => { if (await confirmDlg({ title: "Arquivar servidor", body: "As listas já configuradas nas TVs não mudam.", ok: "Arquivar", danger: true })) { await api("vault_entry_archive", { entry_id: b.dataset.ar }); vaultState.vk && route(); } });
  };
  $("#dq").oninput = paintList; paintList();
  $("#dadd").onclick = () => editEntry(null);
  $$("[data-rv]").forEach((b) => b.onclick = async () => { if (await confirmDlg({ title: "Revogar dispositivo", body: "Esse dispositivo deixa de conseguir abrir o cofre.", ok: "Revogar", danger: true })) { await api("vault_device_revoke", { device_id: b.dataset.rv }); route(); } });
  $$("[data-ap]").forEach((b) => b.onclick = async () => { const w = await V.wrapForDevice(vaultState.vk, b.dataset.pk); await api("vault_request_decide", { request_id: b.dataset.ap, approve: true, wrapped_vault_key: w }); toast("Dispositivo aprovado.", "ok"); route(); });
  $$("[data-dn]").forEach((b) => b.onclick = async () => { await api("vault_request_decide", { request_id: b.dataset.dn, approve: false }); route(); });
  if ($("#dshare")) $("#dshare").onclick = manageShare;
};
const deviceLabel = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Computador"; };
async function saveEntry(e) {
  const shared = e.collection === "shared";
  let key = vaultState.vk, version = 1;
  if (shared) {
    if (!vaultState.sharedKey) { const n = await V.newSharedKey(vaultState.vk); vaultState.sharedKey = n.sk; await api("vault_share_keys", { key_version: 1, shared_key_enc: n.enc, wraps: [] }); }
    key = vaultState.sharedKey; version = vaultState.data?.shared_key_version || 1;
  }
  const ciphertext = await V.encryptEntry(key, { name: e.name, url: e.url });
  try { await api("vault_entry_put", { entry_id: e.id, ciphertext, collection: shared ? "shared" : "private", key_version: version, is_default: !!e.is_default }); vaultState.data = null; route(); }
  catch (err) { toast(errText(err), "bad"); }
}
async function editEntry(e) {
  const d = document.createElement("dialog"); d.className = "dlg";
  d.innerHTML = `<form method="dialog"><header><h3>${e ? "Editar servidor" : "Adicionar servidor"}</h3></header><div class="body">
    <div class="field"><label for="en">Nome interno</label><input class="input" id="en" maxlength="60" required value="${esc(e?.name || "")}"></div>
    <div class="field"><label for="eu">Endereço</label><input class="input mono" id="eu" required placeholder="http://servidor:8080" value="${esc(e?.url || "")}" autocapitalize="none" spellcheck="false">
      <div class="hint">Alterar aqui não muda as listas já configuradas nas TVs.</div></div>
    ${ME.role !== "sub" ? `<label class="check"><input type="checkbox" id="es" ${e?.collection === "shared" ? "checked" : ""}> Partilhar com os sub-revendedores autorizados</label>` : ""}
    <label class="check"><input type="checkbox" id="ed" ${e?.is_default ? "checked" : ""}> Usar como predefinido na Ativação Express</label></div>
    <footer><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Guardar</button></footer></form>`;
  document.body.append(d); d.showModal();
  d.addEventListener("close", async () => {
    if (d.returnValue === "ok") {
      const url = $("#eu", d).value.trim();
      if (!/^https?:\/\/\S+$/i.test(url)) { toast("O endereço tem de começar por http:// ou https://", "bad"); d.remove(); return; }
      await saveEntry({ id: e?.id, name: $("#en", d).value.trim(), url, collection: $("#es", d)?.checked ? "shared" : "private", is_default: $("#ed", d).checked });
    }
    d.remove();
  });
}
async function manageShare() {
  const s = await api("subs");
  const fps = await Promise.all(s.subs.map(async (x) => x.account_public_key ? await V.fingerprint(x.account_public_key) : null));
  const d = document.createElement("dialog"); d.className = "dlg";
  d.innerHTML = `<form method="dialog"><header><h3>Partilhar servidores com subs</h3></header><div class="body">
    <p class="muted" style="font-size:var(--t-sm)">Só aparecem os subs que já criaram o seu cofre. Retirar alguém roda a chave da partilha.</p>
    ${s.subs.map((x, i) => `<label class="check"><input type="checkbox" data-sub="${x.id}" ${x.dns_shared ? "checked" : ""} ${x.account_public_key ? "" : "disabled"}> ${esc(x.name)} <span class="faint mono">${fps[i] ? esc(fps[i]) : "sem cofre"}</span></label>`).join("") || "<p class='faint'>Ainda não tens sub-revendedores.</p>"}
    </div><footer><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Guardar</button></footer></form>`;
  document.body.append(d); d.showModal();
  d.addEventListener("close", async () => {
    if (d.returnValue === "ok") {
      const chosen = $$("[data-sub]", d).filter((x) => x.checked).map((x) => s.subs.find((y) => y.id === x.dataset.sub));
      const removed = s.subs.some((x) => x.dns_shared && !chosen.includes(x));
      let sk = vaultState.sharedKey, enc = vaultState.data.shared_key_enc, version = vaultState.data.shared_key_version || 1;
      if (!sk || removed) {
        const n = await V.newSharedKey(vaultState.vk); sk = n.sk; enc = n.enc; version = (vaultState.data.shared_key_version || 0) + 1;
        // recifrar as entradas partilhadas com a chave nova
        for (const e of vaultState.entries.filter((x) => x.own && x.collection === "shared")) {
          await api("vault_entry_put", { entry_id: e.id, ciphertext: await V.encryptEntry(sk, { name: e.name, url: e.url }), collection: "shared", key_version: version, is_default: e.is_default });
        }
      }
      const wraps = await Promise.all(chosen.map(async (x) => ({ sub_id: x.id, wrapped_key: await V.sealSharedForSub(sk, x.account_public_key) })));
      await api("vault_share_keys", { key_version: version, shared_key_enc: enc, wraps });
      toast("Partilha atualizada.", "ok"); vaultState.data = null; route();
    }
    d.remove();
  });
}

// ───────── Créditos ─────────
const OST = { pending: ["", "A preparar"], awaiting_payment: ["warn", "A aguardar pagamento"], validating: ["info", "Em validação"], completed: ["ok", "Concluída"], cancelled: ["", "Cancelada"], refunded: ["bad", "Reembolsada"] };
VIEWS.creditos = async () => {
  if (ME.role === "sub") {
    $("#view").innerHTML = `${balanceCard(ME.partner.credits)}
      <div class="notice info">${icon("info")}<span>Os teus créditos vêm do parceiro principal${ME.partner.parent_name ? ` (<strong>${esc(ME.partner.parent_name)}</strong>)` : ""}. Fala com ele para recarregar.</span></div>`;
    return;
  }
  const [pr, ord] = await Promise.all([api("pricing"), api("orders")]);
  $("#view").innerHTML = `<div class="split">
   <form class="panel" id="of"><header><h3>Comprar créditos</h3><span class="badge plain">${esc(ME.tier?.name || "")}</span></header><div class="body grid">
     <dl class="kv"><dt>Preço por crédito</dt><dd><strong>${fmtMoney(pr.unit_price_cents)}</strong> ${pr.source === "protected" ? `<span class="badge ok">tarifa protegida até ${fmtDate(pr.protected_until)}</span>` : ""}</dd>
       <dt>${pr.first_purchase ? "Pack inicial" : "Recarga mínima"}</dt><dd>${fmtNum(pr.min_credits)} créditos</dd></dl>
     <div class="field"><label for="oq">Quantidade</label><input class="input num" id="oq" type="number" min="${pr.min_credits}" step="1" value="${pr.min_credits}"></div>
     <div class="notice" id="ot"></div>
     <div class="seg" id="om"><button type="button" data-m="stripe" aria-pressed="true">${icon("credit-card", "sm")} Cartão (Stripe)</button><button type="button" data-m="manual">${icon("landmark", "sm")} Transferência</button></div>
     <button class="btn primary lg block" id="ogo">Continuar</button>
     <p class="faint" style="font-size:var(--t-xs)">1 crédito = licença anual · 2 créditos = vitalícia. Os créditos comprados não expiram.</p></div></form>
   <div class="panel"><header><h3>Compras</h3></header>
     ${ord.orders.length ? `<div class="table-wrap"><table class="t cards"><tbody>${ord.orders.map((o) => `<tr><td>${fmtNum(o.credits)} créditos<div class="faint">${fmtDate(o.created_at)}${o.reference ? ` · ${esc(o.reference)}` : ""}</div></td><td class="num">${fmtMoney(o.amount_cents, o.currency)}</td>
       <td><span class="badge ${OST[o.status][0]}">${OST[o.status][1]}</span></td><td>${o.method === "manual" && o.status === "awaiting_payment" ? `<button class="btn sm" data-paid="${o.id}">Já paguei</button>` : ""}${["pending", "awaiting_payment"].includes(o.status) ? `<button class="btn sm ghost" data-cancel="${o.id}">Cancelar</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
      : emptyState("receipt", "Ainda sem compras")}</div></div>`;
  let method = "stripe";
  const total = () => { const q = Number($("#oq").value) || 0; $("#ot").innerHTML = `${icon("receipt")}<span>Total: <strong>${fmtMoney(q * pr.unit_price_cents)}</strong>${q < pr.min_credits ? ` · mínimo ${pr.min_credits}` : ""}</span>`; };
  $("#oq").oninput = total; total();
  $("#om").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; method = b.dataset.m; $$("#om button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); };
  $("#of").onsubmit = async (e) => {
    e.preventDefault(); const b = $("#ogo"); busy(b, true);
    try {
      const r = await api("order_create", { credits: Number($("#oq").value), method, request_id: rid() });
      if (r.checkout_url) { location.href = r.checkout_url; return; }
      toast("Pedido criado. Faz a transferência e carrega em “Já paguei” com a referência.", "ok"); route();
    } catch (err) { toast(errText(err), "bad"); busy(b, false); }
  };
  $$("[data-paid]").forEach((b) => b.onclick = async () => { const ref = await confirmDlg({ title: "Indicar pagamento", body: "Escreve a referência da transferência. Os créditos entram quando o pagamento for validado.", ok: "Enviar", input: { label: "Referência", required: true } }); if (ref) { await api("order_mark_paid", { order_id: b.dataset.paid, reference: ref }); route(); } });
  $$("[data-cancel]").forEach((b) => b.onclick = async () => { if (await confirmDlg({ title: "Cancelar compra?", ok: "Cancelar compra", danger: true })) { await api("order_cancel", { order_id: b.dataset.cancel }); route(); } });
};

// ───────── Sub-revendedores ─────────
VIEWS.subs = async () => {
  const s = await api("subs");
  $("#view").innerHTML = `<div class="toolbar"><span class="muted">${s.subs.length} de ${s.max_subs ?? "—"} sub-revendedores</span><span class="grow"></span><button class="btn primary" id="snew" ${s.subs.length >= (s.max_subs ?? 0) ? "disabled" : ""}>${icon("plus", "sm")}Novo sub</button></div>
   <div class="panel">${s.subs.length ? `<div class="table-wrap"><table class="t cards"><thead><tr><th>Sub</th><th class="num">Créditos</th><th class="num">Clientes ativos</th><th>Estado</th><th></th></tr></thead><tbody>
     ${s.subs.map((x) => `<tr><td><strong>${esc(x.name)}</strong><div class="faint mono">${esc(x.code)}</div></td><td class="num">${fmtNum(x.credits)}</td><td class="num">${fmtNum(x.active_clients)}</td>
       <td>${x.status === "active" ? `<span class="badge ok">Ativo</span>` : `<span class="badge bad">Suspenso</span>`}</td>
       <td class="row" style="justify-content:flex-end"><button class="btn sm" data-tx="${x.id}" data-n="${esc(x.name)}">${icon("send", "sm")}Enviar créditos</button>
         <button class="btn sm ghost" data-st="${x.id}" data-to="${x.status === "active" ? "blocked" : "active"}">${x.status === "active" ? "Suspender" : "Reativar"}</button></td></tr>`).join("")}</tbody></table></div>`
     : emptyState("users", "Ainda sem sub-revendedores", "Cria subs para distribuir créditos. Um sub não pode criar outros subs.")}</div>`;
  $("#snew").onclick = async () => {
    const d = document.createElement("dialog"); d.className = "dlg";
    d.innerHTML = `<form method="dialog"><header><h3>Novo sub-revendedor</h3></header><div class="body">
      <div class="field"><label for="sn">Nome</label><input class="input" id="sn" maxlength="60" required></div>
      <div class="field"><label for="sc">Código (3–16 letras/números)</label><input class="input code" id="sc" maxlength="16" required></div></div>
      <footer><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Criar</button></footer></form>`;
    document.body.append(d); d.showModal();
    d.addEventListener("close", async () => {
      if (d.returnValue === "ok") {
        try {
          const r = await api("sub_create", { name: $("#sn", d).value, code: $("#sc", d).value });
          await confirmDlg({ title: "Chave de acesso do sub", body: `Envia esta chave ao sub. Aparece só agora: ${r.key}`, ok: "Copiei" });
          route();
        } catch (e) { toast(errText(e), "bad"); }
      }
      d.remove();
    });
  };
  $$("[data-tx]").forEach((b) => b.onclick = async () => {
    const v = await confirmDlg({ title: `Enviar créditos a ${b.dataset.n}`, body: `Saem do teu saldo (${ME.partner.credits}).`, ok: "Enviar", input: { label: "Quantidade", required: false } });
    const n = Number(v); if (!v || !Number.isInteger(n) || n < 1) return;
    try { const r = await api("sub_transfer", { sub_id: b.dataset.tx, amount: n, request_id: rid() }); setBalance(r.credits); toast(`${n} créditos enviados.`, "ok"); route(); }
    catch (e) { toast(errText(e), "bad"); }
  });
  $$("[data-st]").forEach((b) => b.onclick = async () => {
    const block = b.dataset.to === "blocked";
    const reason = block ? await confirmDlg({ title: "Suspender sub", body: "Deixa de conseguir ativar. As licenças pagas dos clientes continuam válidas e os créditos ficam.", ok: "Suspender", danger: true, input: { label: "Motivo", required: true } }) : true;
    if (!reason) return;
    await api("sub_status", { sub_id: b.dataset.st, status: b.dataset.to, reason: block ? reason : undefined }); route();
  });
};

// ───────── Marca branca ─────────
VIEWS.marca = async () => {
  const r = await api("brand"); const b = r.brand;
  const can = b.can_publish && ME.role !== "sub";
  $("#view").innerHTML = `<div class="split">
   <form class="panel" id="bf"><header><h3>Marca branca</h3>${b.brand_published && r.effective ? `<span class="badge ok">Publicada</span>` : `<span class="badge">Não publicada</span>`}</header><div class="body grid">
    ${ME.role === "sub" ? `<div class="notice info">${icon("info")}<span>Usas a marca do teu parceiro principal quando ele a autoriza.</span></div>` : ""}
    ${!b.can_publish && ME.role !== "sub" ? `<div class="notice">${icon("info")}<span>Podes preparar e pré-visualizar. Publicar está disponível a partir do pack Master.</span></div>` : ""}
    <div class="field"><label for="bn">Nome comercial</label><input class="input" id="bn" maxlength="40" value="${esc(b.brand_name || "")}"></div>
    <div class="grid two"><div class="field"><label for="bc">Cor principal</label><input class="input" id="bc" type="color" value="${esc(b.brand_color || "#4aa3ff")}"></div>
      <div class="field"><label for="bc2">Cor secundária</label><input class="input" id="bc2" type="color" value="${esc(b.brand_secondary_color || "#1a1e23")}"></div></div>
    <div class="grid two"><div class="field"><label for="bw">WhatsApp</label><input class="input" id="bw" maxlength="20" value="${esc(b.contact_whatsapp || "")}" placeholder="+352 …"></div>
      <div class="field"><label for="bs">Contacto de suporte</label><input class="input" id="bs" maxlength="120" value="${esc(b.support_contact || "")}"></div></div>
    <div class="field"><label for="bweb">Website</label><input class="input" id="bweb" maxlength="200" value="${esc(b.website || "")}" placeholder="https://"></div>
    ${ME.role !== "sub" ? `<label class="check"><input type="checkbox" id="bi" ${b.brand_inherit ? "checked" : ""}> Os meus sub-revendedores usam esta marca</label>` : ""}
    ${ME.role !== "sub" ? `<div class="row"><button class="btn">Guardar</button>${can ? `<button type="button" class="btn ${b.brand_published ? "" : "primary"}" id="bp">${b.brand_published ? "Despublicar" : "Publicar nas TVs"}</button>` : ""}</div>` : ""}
    <p class="faint" style="font-size:var(--t-xs)">A marca aparece dentro da app nas TVs que ativas. O nome e o ícone no menu do Android não mudam (um só APK para todos).</p></div></form>
   <div class="panel"><header><h3>Pré-visualização</h3></header><div class="body"><div id="bprev"></div></div></div></div>`;
  const prev = () => {
    const name = $("#bn").value || "MelitoPlayer", c = $("#bc").value, c2 = $("#bc2").value;
    $("#bprev").innerHTML = `<div style="aspect-ratio:16/9;border-radius:8px;background:${esc(c2)};border:1px solid var(--line);display:grid;grid-template-rows:auto 1fr;overflow:hidden">
      <div style="display:flex;align-items:center;gap:10px;padding:12px 16px"><span style="width:10px;height:10px;border-radius:50%;background:${esc(c)}"></span><strong>${esc(name)}</strong><span class="faint" style="margin-left:auto;font-size:12px">Definições</span></div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:16px">${["Direto", "Filmes", "Séries", "Favoritos"].map((t, i) => `<div style="border-radius:6px;padding:14px 10px;background:rgba(255,255,255,.04);${i === 0 ? `outline:2px solid ${esc(c)}` : ""};font-size:13px">${t}</div>`).join("")}</div></div>`;
  };
  ["bn", "bc", "bc2"].forEach((id) => $(`#${id}`).oninput = prev); prev();
  if (ME.role === "sub") return;
  $("#bf").onsubmit = async (e) => {
    e.preventDefault();
    try { await api("brand_update", { brand_name: $("#bn").value, brand_color: $("#bc").value, brand_secondary_color: $("#bc2").value, contact_whatsapp: $("#bw").value, support_contact: $("#bs").value, website: $("#bweb").value, brand_inherit: $("#bi").checked }); toast("Guardado.", "ok"); route(); }
    catch (err) { toast(errText(err), "bad"); }
  };
  if ($("#bp")) $("#bp").onclick = async () => { try { await api("brand_publish", { publish: !b.brand_published }); toast(b.brand_published ? "Marca retirada das TVs." : "Marca publicada. As TVs atualizam na próxima verificação.", "ok"); route(); } catch (err) { toast(errText(err), "bad"); } };
};

// ───────── Comunicações ─────────
VIEWS.mensagens = async () => {
  const m = await api("messages");
  $("#view").innerHTML = `<div class="split">
   <form class="panel" id="mf"><header><h3>Nova mensagem para os teus clientes</h3></header><div class="body grid">
    <div class="field"><label for="mt">Título</label><input class="input" id="mt" maxlength="60" required></div>
    <div class="field"><label for="mb">Texto</label><textarea class="input" id="mb" maxlength="280" required></textarea></div>
    <div class="field"><span class="label">Formato</span><div class="seg" id="ms"><button type="button" data-s="banner" aria-pressed="true">Faixa</button><button type="button" data-s="dialog">Janela</button></div></div>
    <div class="grid two"><div class="field"><label for="m1">Início</label><input class="input" id="m1" type="datetime-local"></div><div class="field"><label for="m2">Fim (opcional)</label><input class="input" id="m2" type="datetime-local"></div></div>
    <div class="field"><label for="mq">Link para QR (opcional)</label><input class="input" id="mq" placeholder="https://"></div>
    ${ME.role !== "sub" ? `<label class="check"><input type="checkbox" id="mn"> Incluir os clientes dos meus sub-revendedores</label>` : ""}
    <button class="btn primary">Enviar</button>
    <p class="faint" style="font-size:var(--t-xs)">Só chega aos teus clientes. Não é possível bloquear a app nem enviar mensagens globais.</p></div></form>
   <div class="panel"><header><h3>Enviadas</h3></header>${m.messages.length ? `<div class="list-rows">${m.messages.map((x) => `<div class="list-row"><div class="grow"><strong>${esc(x.title)}</strong><div class="faint">${esc(x.body)}</div><div class="faint" style="font-size:var(--t-xs)">${fmtDate(x.created_at, true)} · entregue ${x.delivered} · vista ${x.seen} · fechada ${x.dismissed}</div></div>
     ${x.active ? `<button class="btn sm ghost danger" data-mc="${x.id}">Cancelar</button>` : `<span class="badge">cancelada</span>`}</div>`).join("")}</div>` : emptyState("megaphone", "Ainda sem mensagens")}</div></div>`;
  let style = "banner";
  $("#ms").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; style = b.dataset.s; $$("#ms button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); };
  $("#mf").onsubmit = async (e) => {
    e.preventDefault();
    try { await api("message_send", { title: $("#mt").value, body: $("#mb").value, style, qr_url: $("#mq").value || undefined, starts_at: $("#m1").value ? new Date($("#m1").value).toISOString() : undefined, ends_at: $("#m2").value ? new Date($("#m2").value).toISOString() : undefined, include_network: !!$("#mn")?.checked }); toast("Mensagem enviada.", "ok"); route(); }
    catch (err) { toast(errText(err), "bad"); }
  };
  $$("[data-mc]").forEach((b) => b.onclick = async () => { await api("message_cancel", { message_id: b.dataset.mc }); toast("Cancelada. Sai das TVs na próxima verificação.", "ok"); route(); });
};

// ───────── Histórico ─────────
VIEWS.historico = async () => {
  let kind = null, cursor = null;
  $("#view").innerHTML = `<div class="toolbar"><div class="chips" id="hk">${[["", "Tudo"], ["activation", "Ativações"], ["retraction", "Anulações"], ["purchase", "Compras"], ["transfer_out", "Enviados a subs"], ["transfer_in", "Recebidos"], ["promo", "Experimentais"]].map(([k, l]) => `<button class="chip" data-k="${k}" aria-pressed="${!k}">${l}</button>`).join("")}</div>
     <span class="grow"></span><button class="btn" id="hx">${icon("download", "sm")}Exportar CSV</button></div>
   <div class="panel"><div id="hl">${skeleton(6)}</div><div class="body" id="hm" hidden><button class="btn block" id="hmore">Carregar mais</button></div></div>`;
  const load = async (reset) => {
    if (reset) { cursor = null; $("#hl").innerHTML = skeleton(6); }
    const r = await api("ledger", { kind, cursor, limit: 50 });
    const rows = r.ledger.map((l) => `<tr><td>${fmtDate(l.created_at, true)}</td><td>${esc(KIND_TXT[l.kind] || l.kind)}${l.note ? `<div class="faint">${esc(l.note)}</div>` : ""}</td><td class="mono" data-hide-sm>${esc(l.ref || "")}</td>
      <td class="num">${l.delta > 0 ? "+" : ""}${l.delta}</td><td class="num faint" data-hide-sm>${l.balance_before ?? "—"} → ${l.balance_after ?? "—"}</td></tr>`).join("");
    if (reset) $("#hl").innerHTML = r.ledger.length ? `<div class="table-wrap"><table class="t cards"><thead><tr><th>Data</th><th>Tipo</th><th>Referência</th><th class="num">Créditos</th><th class="num">Saldo</th></tr></thead><tbody>${rows}</tbody></table></div>` : emptyState("history", "Sem movimentos");
    else $("#hl tbody").insertAdjacentHTML("beforeend", rows);
    cursor = r.next_cursor; $("#hm").hidden = !cursor;
  };
  $("#hk").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; kind = b.dataset.k || null; $$("#hk .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); load(true); };
  $("#hmore").onclick = () => load(false);
  $("#hx").onclick = async () => {
    const res = await call("partner-api", { action: "ledger_export" }, { token: TOKEN, raw: true });
    const blob = await res.blob(); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `extrato-${ME.partner.code}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  await load(true);
};

// ───────── Suporte e conta ─────────
VIEWS.suporte = async () => {
  const pri = ME.tier?.benefits?.priority_support, wa = ME.tier?.benefits?.whatsapp_direct;
  $("#view").innerHTML = `<div class="grid two">
    <div class="panel"><div class="body grid"><h3>Suporte ${pri ? `<span class="badge info">prioritário</span>` : ""}</h3>
      <p class="muted">Escreve com o código do aparelho e o que aconteceu. Nunca envies palavras-passe de listas.</p>
      <a class="btn" href="mailto:suporte@melitoplayer.com?subject=Parceiro%20${encodeURIComponent(ME.partner.code)}">${icon("mail", "sm")}suporte@melitoplayer.com</a>
      ${wa ? `<a class="btn" href="https://wa.me/352691200705" rel="noopener">${icon("message-circle", "sm")}WhatsApp direto</a>` : ""}</div></div>
    <div class="panel"><div class="body grid"><h3>Perguntas rápidas</h3>
      <details><summary>A lista não chega à TV</summary><p class="muted">Confirma que a app está aberta e com internet. Se aparecer “falha de decifragem”, a TV mudou de chave: pede uma chave nova na TV e envia de novo.</p></details>
      <details><summary>Enganei-me no código</summary><p class="muted">Nas primeiras 24 horas podes anular a ativação na ficha do cliente. Os créditos voltam ao saldo.</p></details>
      <details><summary>O cliente mudou de TV</summary><p class="muted">O cliente tem 2 transferências gratuitas por ano no site. Se a TV avariou, fala connosco.</p></details></div></div></div>`;
};
VIEWS.conta = async () => {
  const p = ME.partner;
  $("#view").innerHTML = `<div class="grid two">
   <div class="panel"><header><h3>Conta</h3></header><div class="body"><dl class="kv"><dt>Nome</dt><dd>${esc(p.name)}</dd><dt>Código</dt><dd class="mono">${esc(p.code)}</dd>
     <dt>Pack</dt><dd>${esc(ME.role === "sub" ? "Sub-revendedor" : ME.tier?.name || "—")}</dd><dt>Desde</dt><dd>${fmtDate(p.created_at)}</dd>
     <dt>Entrada</dt><dd>${ME.auth.via === "account" ? esc(p.login_email || "conta") : "chave de acesso (antiga)"}</dd>
     <dt>Limites</dt><dd>${ME.role !== "sub" ? `${fmtNum(ME.limits.subs)} subs · ` : ""}${fmtNum(ME.limits.dns)} servidores</dd></dl></div></div>
   <div class="panel"><header><h3>Segurança</h3></header><div class="body grid">
     ${ME.auth.via === "account" ? `<button class="btn" id="mfa">${icon("shield-check", "sm")}Ativar verificação em 2 passos</button>` : `<div class="notice warn">${icon("triangle-alert")}<span>Estás a entrar com a chave antiga. Pede ao suporte para ligares a conta a um email: passas a ter palavra-passe própria e verificação em 2 passos.</span></div>`}
     <button class="btn" id="out">${icon("log-out", "sm")}Terminar sessão</button>
     <a class="btn ghost" href="/privacidade/">Privacidade e eliminação de conta</a></div></div></div>`;
  $("#out").onclick = async () => { await Auth.logout(); location.hash = ""; renderLogin(); };
  if ($("#mfa")) $("#mfa").onclick = async () => {
    try {
      const f = await Auth.enrollTotp(Auth.get().access);
      const d = document.createElement("dialog"); d.className = "dlg";
      d.innerHTML = `<form method="dialog"><header><h3>Verificação em 2 passos</h3></header><div class="body"><p class="muted">Lê o código com a tua aplicação de autenticação e escreve o código de 6 dígitos.</p>
        <div class="grid" style="gap:10px;justify-items:center">${totpBlock(f, ME?.account?.email || "")}</div>
        <input class="input code" id="otp" maxlength="6" inputmode="numeric" autocomplete="one-time-code"></div><footer><button class="btn ghost" value="cancel">Cancelar</button><button class="btn primary" value="ok">Confirmar</button></footer></form>`;
      document.body.append(d); d.showModal();
      d.addEventListener("close", async () => { if (d.returnValue === "ok") { try { await Auth.verifyTotp(Auth.get().access, f.id, $("#otp", d).value); toast("Verificação em 2 passos ativa.", "ok"); } catch { toast("Código errado.", "bad"); } } d.remove(); });
    } catch (e) { toast(errText(e), "bad"); }
  };
};

i18nDom({ fr: PARTNERS.fr, en: PARTNERS.en, es: PARTNERS.es, de: PARTNERS.de, it: PARTNERS.it, nl: PARTNERS.nl, ar: PARTNERS.ar }, PATTERNS, PATTERNS_MORE);
boot().catch((e) => { Auth.clear(); renderLogin(e?.code ? errText(e) : ""); });
