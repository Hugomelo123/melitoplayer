// Portal do cliente e páginas de conta. Sem conta de cliente: a "sessão" é o código da TV + chave de 6 dígitos.
// As listas são cifradas aqui (libsodium sealed box com a chave pública da TV); o servidor nunca as vê.
import { $, $$, ApiError, Auth, busy, call, CFG, confirmDlg, errorState, errText, esc, fmtDate, fmtMoney, icon, normCode } from "/assets/core.js?v=067b56d19b";
import { publicInfo, t } from "/assets/site.js?v=4bf32b15ef";
import { sealForTv, sodium } from "/assets/vault.js?v=b245f8b60f";

const page = (document.body.classList[0] || "").replace(/^pg-/, "");
const qs = new URLSearchParams(location.search);
// O código da TV pode vir em ?code= ou em #code= (o # nunca chega ao servidor nem aos registos). Depois de lido,
// sai da barra de endereço: não fica no histórico, nos favoritos nem em ferramentas de análise.
{
  const h = new URLSearchParams(location.hash.slice(1));
  if (!qs.get("code") && h.get("code")) qs.set("code", h.get("code"));
  if (qs.has("code") && !h.get("access_token")) {
    const keep = new URLSearchParams(location.search); keep.delete("code");
    const q = keep.toString(); history.replaceState(null, "", location.pathname + (q ? `?${q}` : ""));
  }
}
const msg = (el, kind, text) => { el.innerHTML = `<div class="notice ${kind}">${icon(kind === "bad" ? "circle-alert" : kind === "ok" ? "circle-check" : "info")}<span>${esc(text)}</span></div>`; };
const err = (e) => errText(e);
const pairKey = (v) => String(v || "").replace(/\D/g, "");

// ───────── Ativar / renovar ─────────
async function lookup(code) {
  const r = await fetch(`${CFG.api}/device-lookup?code=${encodeURIComponent(code)}`);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(d.error || `http_${r.status}`, r.status);
  return d;
}
function licText(d) {
  if (d.status === "blocked") return t("blocked");
  if (!d.license) return t("lic_none");
  const k = { trial: t("lic_trial"), annual: t("lic_annual"), lifetime: t("lic_lifetime") }[d.license.kind];
  return d.license.ends_at ? `${k} ${t("until")} ${fmtDate(d.license.ends_at)}` : k;
}
if (page === "ativar" || page === "renovar") {
  const f = $("#lk"), out = $("#out");
  if (qs.get("code")) $("#code").value = qs.get("code");
  f.onsubmit = async (e) => {
    e.preventDefault();
    const code = normCode($("#code").value);
    if (!code) { $("#code").setAttribute("aria-invalid", "true"); msg(out, "bad", errText("invalid_device_code")); return; }
    $("#code").removeAttribute("aria-invalid"); busy($("#go"), true);
    try { show(await lookup(code)); } catch (er) { msg(out, "bad", err(er)); }
    busy($("#go"), false);
  };
  if (qs.get("code")) f.requestSubmit();

  async function show(d) {
    const info = await publicInfo().catch(() => null);
    const price = (k) => info ? fmtMoney(info.b2c[`${k}_cents`], info.b2c.currency) : "";
    const lifetime = d.license?.kind === "lifetime";
    const buy = d.status === "blocked" || lifetime ? "" : `
      <div class="field"><label for="em">${esc(t("email_opt"))}</label><input class="input" id="em" type="email" autocomplete="email"></div>
      <div class="buy"><button class="btn primary" data-plan="annual">${esc(d.license?.kind === "annual" ? t("renew_annual") : t("buy_annual"))}<small>${esc(price("annual"))} · ${esc(t("per_year"))}</small></button>
        <button class="btn" data-plan="lifetime">${esc(t("buy_lifetime"))}<small>${esc(price("lifetime"))} · ${esc(t("once"))}</small></button></div>`;
    const partner = d.partner ? `<div class="notice info" style="display:grid;gap:10px">${icon("users")}<div><strong>${esc(t("partner_title"))}: ${esc(d.partner.name)}</strong><p>${esc(t("partner_text"))}</p>
        <div class="row" style="margin-top:8px">${d.partner.whatsapp ? `<a class="btn sm" href="https://wa.me/${esc(d.partner.whatsapp.replace(/[^0-9]/g, ""))}" rel="noopener">${icon("message-circle", "sm")}${esc(t("partner_contact"))}</a>` : ""}
        ${d.partner.email ? `<a class="btn sm" href="mailto:${esc(d.partner.email)}">${icon("mail", "sm")}${esc(t("partner_email"))}</a>` : ""}${buy ? `<button class="btn sm ghost" id="direct">${esc(t("partner_direct"))}</button>` : ""}</div></div></div>` : "";
    out.innerHTML = `<div class="panel body lic"><span class="faint mono">${esc(d.device_code)}</span><span class="state">${esc(licText(d))}</span>
      ${partner}<div id="buybox" ${d.partner ? "hidden" : ""} class="grid">${buy}</div></div>`;
    let confirmed = false;
    $("#direct")?.addEventListener("click", () => { $("#buybox").hidden = false; $("#direct").hidden = true; });
    $$("[data-plan]").forEach((b) => b.onclick = async () => {
      if (d.partner && !confirmed) { if (!(await confirmDlg({ title: d.partner.name, body: t("partner_confirm"), ok: t("confirm"), cancel: t("cancel") }))) return; confirmed = true; }
      busy(b, true);
      try {
        const r = await call("checkout", { device_code: d.device_code, plan: b.dataset.plan, email: $("#em")?.value.trim() || undefined, confirm_partner_change: confirmed || undefined });
        location.href = r.url;
      } catch (er) { busy(b, false); msg($("#buybox"), "bad", err(er)); }
    });
  }
}
if (page === "ativar-sucesso") {
  const code = normCode(qs.get("code") || ""), out = $("#out");
  if (code) {
    msg(out, "info", t("checking"));
    let n = 0; const tick = async () => {
      try { const d = await lookup(code); if (d.license && d.license.kind !== "trial") { msg(out, "ok", `${d.device_code} · ${licText(d)}`); return; } } catch { /* tenta de novo */ }
      if (++n < 20) setTimeout(tick, 3000); else msg(out, "info", t("paid_ok"));
    }; tick();
  }
}

// ───────── Listas ─────────
if (page === "listas") {
  let S = null, type = "xtream", editing = null, poll = null;
  const STATUS = { sending: ["info", "st_sending"], received: ["info", "st_received"], on_tv: ["ok", "st_on_tv"], decrypt_failed: ["bad", "st_decrypt_failed"], config_failed: ["bad", "st_config_failed"], deleting: ["", "st_deleting"], expired: ["", "st_expired"] };
  if (qs.get("code")) $("#code").value = qs.get("code");
  $("#pair").onsubmit = async (e) => {
    e.preventDefault();
    const code = normCode($("#code").value), key = pairKey($("#key").value);
    if (!code) return msg($("#pair").appendChild(document.createElement("div")), "bad", errText("invalid_device_code"));
    busy($("#go"), true);
    try {
      S = await call("list-pair", { device_code: code, pair_key: key });
      sessionStorage.setItem("mp-tv", JSON.stringify({ code: S.device_code, token: S.upload_token, exp: S.expires_at }));
      $("#pair").hidden = true; $("#mgr").hidden = false; $("#dc").textContent = S.device_code;
      sodium().catch(() => { /* volta a tentar ao guardar; aí mostra o erro */ });
      render(S.lists);
    } catch (er) { busy($("#go"), false); const d = $("#pair .notice")?.parentElement || $("#pair").appendChild(document.createElement("div")); msg(d, "bad", err(er)); }
  };
  function render(lists) {
    $("#ls").innerHTML = lists.length ? lists.map((l) => {
      const [k, s] = STATUS[l.status] || ["", l.status];
      return `<div class="list-row"><span class="grow"><strong>${esc(l.name)}</strong> <span class="faint">${esc(l.source_type === "m3u" ? "M3U" : "Xtream")}</span></span><span class="badge ${k}">${esc(t(s))}</span>
        ${l.status !== "deleting" ? `<button class="btn sm ghost" data-ed="${l.id}" aria-label="${esc(t("edit"))}">${icon("pencil", "sm")}</button><button class="btn sm ghost danger" data-del="${l.id}" aria-label="${esc(t("delete"))}">${icon("trash-2", "sm")}</button>` : ""}</div>`;
    }).join("") : `<div class="body faint">${esc(t("no_lists"))}</div>`;
    $$("[data-del]").forEach((b) => b.onclick = async () => { if (!(await confirmDlg({ title: t("del_confirm"), ok: t("delete"), cancel: t("cancel"), danger: true }))) return; render((await upload({ action: "delete", list_id: b.dataset.del })).lists); });
    $$("[data-ed]").forEach((b) => b.onclick = () => { const l = lists.find((x) => x.id === b.dataset.ed); editing = l.id; setType(l.source_type); $("#ln").value = l.name; $("#lft").textContent = `${t("edit")}: ${l.name}`; $("#cx").hidden = false; $("#lf").scrollIntoView({ behavior: "smooth" }); });
    clearTimeout(poll);
    if (lists.some((l) => ["sending", "received", "deleting"].includes(l.status))) poll = setTimeout(async () => { try { render((await call("site-lists", {}, { token: S.upload_token, method: "GET" })).lists); } catch { /* sessão expirou */ } }, 4000);
  }
  const upload = (body) => call("list-upload", body, { token: S.upload_token }).catch((er) => { msg($("#lerr") || $("#lf").appendChild(Object.assign(document.createElement("div"), { id: "lerr" })), "bad", err(er)); throw er; });
  const setType = (v) => { type = v; $$("#ty button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.t === v))); $("#fx").hidden = v !== "xtream"; $("#fm").hidden = v !== "m3u"; };
  $("#ty").onclick = (e) => { const b = e.target.closest("button"); if (b) setType(b.dataset.t); };
  $("#cx").onclick = () => { editing = null; $("#lf").reset(); $("#cx").hidden = true; $("#lft").textContent = t("add"); setType("xtream"); };
  $("#lf").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("#ln").value.trim(); const epg = $("#epg").value.trim() || undefined;
    const okUrl = (u) => /^https?:\/\/\S+$/i.test(u);
    let content;
    if (type === "xtream") {
      const server = $("#srv").value.trim(), username = $("#usr").value, password = $("#pwd").value;
      if (!okUrl(server) || !username || !password) { $("#srv").setAttribute("aria-invalid", String(!okUrl(server))); return; }
      content = { type, server, username, password, epg_url: epg };
    } else {
      const url = $("#url").value.trim(); if (!okUrl(url)) { $("#url").setAttribute("aria-invalid", "true"); return; }
      content = { type, url, epg_url: epg };
    }
    if (!name) { $("#ln").setAttribute("aria-invalid", "true"); return; }
    busy($("#sv"), true);
    try {
      let ciphertext;
      try { ciphertext = await sealForTv(S.tv_public_key, content); }
      catch { throw new ApiError("network", 0); }
      const r = await upload(editing ? { action: "update", list_id: editing, name, ciphertext } : { action: "add", name, source_type: type, ciphertext });
      $("#lerr")?.replaceChildren(); $("#cx").click(); render(r.lists);
    } catch (er) {
      // Erros do servidor já foram mostrados por upload(); aqui só falta o caso sem ligação antes do envio.
      if (er?.code === "network" && er.status === 0) msg($("#lerr") || $("#lf").appendChild(Object.assign(document.createElement("div"), { id: "lerr" })), "bad", errText(er));
    }
    busy($("#sv"), false);
  };
}

// ───────── Transferir ─────────
if (page === "transferir") {
  $("#tf").onsubmit = async (e) => {
    e.preventDefault();
    const oc = normCode($("#oc").value), nc = normCode($("#nc").value);
    if (!oc || !nc) return msg($("#out"), "bad", errText("invalid_device_code"));
    busy($("#go"), true);
    try {
      const s = await call("list-pair", { device_code: oc, pair_key: pairKey($("#ok").value) });
      await call("license-transfer", { to_device_code: nc, to_pair_key: pairKey($("#nk").value) }, { token: s.upload_token });
      msg($("#out"), "ok", t("transfer_ok"));
    } catch (er) { msg($("#out"), "bad", err(er)); }
    busy($("#go"), false);
  };
}

// ───────── Registo de parceiro (conta Supabase Auth + pedido) ─────────
if (page === "parceiros-registo") {
  const out = $("#out"), KEY = "mp-apply";
  publicInfo().then((i) => {
    const pick = qs.get("pack");
    $("#tier").innerHTML = i.tiers.map((p) => `<option value="${esc(p.code)}" ${p.code === pick ? "selected" : ""} data-appr="${p.requires_approval}">${esc(p.name)}</option>`).join("");
    const sync = () => { $("#distn").hidden = $("#tier").selectedOptions[0]?.dataset.appr !== "true"; };
    $("#tier").onchange = sync; sync();
  }).catch(() => {   // sem a lista de packs não se pode escolher: diz porquê em vez de deixar o campo vazio
    out.innerHTML = errorState({ code: "network" }, "tiers-retry");
    $("#tiers-retry")?.addEventListener("click", () => location.reload());
  });
  const apply = async (token, data) => {
    const r = await call("partner-apply", data, { token });
    localStorage.removeItem(KEY);
    msg(out, "ok", r.status === "pending" ? t("apply_ok_pending") : t("apply_ok_active"));
    if (r.status === "active") out.insertAdjacentHTML("beforeend", `<a class="btn primary" href="/parceiros/painel/">${esc(t("start"))}</a>`);
  };
  // Volta do email de confirmação: #access_token=…&type=signup
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("access_token")) {
    history.replaceState(null, "", location.pathname);
    const data = JSON.parse(localStorage.getItem(KEY) || "null");
    if (data) apply(h.get("access_token"), data).catch((er) => msg(out, "bad", err(er)));
  }
  $("#rf").onsubmit = async (e) => {
    e.preventDefault();
    if (!$("#acc").checked) { $("#acc").focus(); return; }
    const data = { name: $("#biz").value.trim(), tier: $("#tier").value, contact_whatsapp: $("#wa").value.trim() || undefined, country: $("#ct").value.trim() || undefined, message: $("#msg").value.trim() || undefined, accept_terms: true };
    const email = $("#em").value.trim(), password = $("#pw").value;
    if (!data.name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 10) { msg(out, "bad", errText("invalid_input")); return; }
    busy($("#go"), true);
    try {
      localStorage.setItem(KEY, JSON.stringify(data));   // nunca a palavra-passe
      const r = await Auth.req(`/signup?redirect_to=${encodeURIComponent(location.origin + location.pathname)}`, { email, password });
      if (r.access_token) await apply(r.access_token, data); else msg(out, "info", t("check_email"));
      $("#rf").querySelectorAll("input,select,textarea,button").forEach((x) => x.disabled = true);
    } catch (er) { busy($("#go"), false); msg(out, "bad", er.status === 422 ? errText("weak_password") : err(er)); }
  };
}

// ───────── Conta: definir / recuperar palavra-passe ─────────
if (page === "conta-definir") {
  const h = new URLSearchParams(location.hash.slice(1)); const token = h.get("access_token");
  history.replaceState(null, "", location.pathname);
  if (!token) msg($("#out"), "bad", t("link_invalid"));
  $("#pf").onsubmit = async (e) => {
    e.preventDefault(); if (!token) return;
    busy($("#go"), true);
    try {
      const hdr = { "content-type": "application/json", authorization: `Bearer ${token}` }; if (CFG.anonKey) hdr.apikey = CFG.anonKey;
      const r = await fetch(`${CFG.auth}/user`, { method: "PUT", headers: hdr, body: JSON.stringify({ password: $("#pw").value }) });
      if (!r.ok) throw new ApiError(r.status === 422 ? "weak_password" : "link_invalid", r.status);
      msg($("#out"), "ok", t("pw_ok"));
      $("#out").insertAdjacentHTML("beforeend", `<div class="row"><a class="btn primary" href="/parceiros/painel/">Partners</a><a class="btn ghost" href="/admin/">Admin</a></div>`);
      $("#pf").querySelectorAll("input,button").forEach((x) => x.disabled = true);
    } catch (er) { busy($("#go"), false); msg($("#out"), "bad", er.code === "weak_password" ? errText("weak_password") : t("link_invalid")); }
  };
}
if (page === "conta-recuperar") {
  $("#rf").onsubmit = async (e) => {
    e.preventDefault(); busy($("#go"), true);
    try { await Auth.req(`/recover?redirect_to=${encodeURIComponent(location.origin + "/conta/definir/")}`, { email: $("#em").value.trim() }); } catch { /* resposta igual exista ou não */ }
    msg($("#out"), "ok", t("recover_sent"));
  };
}
