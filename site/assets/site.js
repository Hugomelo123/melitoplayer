// Site público: menu, valores comerciais vindos da base de dados, packs, capturas e estado dos serviços.
import { $, $$, CFG, call, errorState, esc, fmtMoney, fmtNum, icon } from "/assets/core.js?v=067b56d19b";

export const T = JSON.parse(document.getElementById("t")?.textContent || "{}");
export const t = (k) => T[k] ?? k;
try { localStorage.setItem("mp-lang", document.documentElement.lang); } catch { /* sem armazenamento */ }

const mb = $(".menu-btn");
if (mb) mb.onclick = () => { const m = $("#mnav"); m.hidden = !m.hidden; mb.setAttribute("aria-expanded", String(!m.hidden)); };

let infoP = null;
export function publicInfo() {
  infoP ??= fetch(`${CFG.api}/public-info`).then((r) => r.ok ? r.json() : Promise.reject(r.status));
  return infoP;
}

publicInfo().then((i) => {
  const cur = i.b2c?.currency || "EUR";
  const vals = {
    annual: fmtMoney(i.b2c?.annual_cents, cur), lifetime: fmtMoney(i.b2c?.lifetime_cents, cur), trial_days: fmtNum(i.trial_days),
    transfers: fmtNum(i.transfers_per_year), support_email: i.support?.email, support_whatsapp: i.support?.whatsapp,
  };
  $$("[data-v]").forEach((el) => { const v = vals[el.dataset.v]; if (v != null && v !== "") el.textContent = v; });
  const em = $("[data-support=email]"); if (em && i.support?.email) em.href = `mailto:${i.support.email}`;
  const wa = $("[data-support=whatsapp]"); if (wa && i.support?.whatsapp) wa.href = `https://wa.me/${i.support.whatsapp.replace(/[^0-9]/g, "")}`;
  renderPacks(i);
}).catch(() => {
  // Preços: fica o valor por omissão. Packs de parceiros: em vez de cartões vazios para sempre, diz o que se passa.
  const box = $("#packs");
  if (box) { box.innerHTML = errorState({ code: "network" }, "packs-retry"); $("#packs-retry")?.addEventListener("click", () => location.reload()); }
});

function renderPacks(i) {
  const box = $("#packs"); if (!box) return;
  const cur = i.b2c?.currency || "EUR";
  if (box.classList.contains("tiers")) {   // página inicial: cartões do protótipo aprovado (Master em destaque)
    box.innerHTML = i.tiers.map((p) => {
      const subs = p.max_subs == null ? t("subs_custom") : `${fmtNum(p.max_subs)} ${t("subs")}`;
      const master = p.code === "master";
      const href = p.requires_approval ? box.dataset.sales : `${box.dataset.register}?pack=${p.code}`;
      return `<article class="tier${master ? " master" : ""}${p.requires_approval ? " distributor" : ""}">${p.benefits?.white_label ? `<span class="tier-tag">${esc(t("b_white_label"))}</span>` : ""}<h3>${esc(p.name)}</h3>
        <div class="tier-price">${fmtMoney(p.pack_price_cents, cur)}</div><p>${fmtMoney(p.unit_price_cents, cur)} ${esc(t("per_credit"))}</p>
        <ul class="checks"><li>${fmtNum(p.pack_credits)} ${esc(t("credits"))}</li><li>${esc(subs)}</li><li>${esc(t("dns_upto").replace("{n}", fmtNum(p.dns_limit)))}</li></ul>
        <a class="btn ${master ? "primary" : "ghost"}" href="${esc(href)}">${esc(t(p.requires_approval ? "contact_team" : "start"))}</a></article>`;
    }).join("");
    return;
  }
  const compact = box.classList.contains("compact");
  // No telemóvel, cada nível mostra só o que acrescenta ao anterior (menos repetição, cartões mais curtos).
  const mobile = matchMedia("(max-width: 860px)");
  const ORDER = ["brand_preview", "white_label", "priority_support", "whatsapp_direct", "early_access", "network_reports", "custom_conditions"];
  const li = (txt, cls = "") => `<li${cls ? ` class="${cls}"` : ""}>${icon("check", "sm")}<span>${esc(txt)}</span></li>`;
  const draw = () => {
    let prev = null;
    box.innerHTML = i.tiers.map((p) => {
      const on = Object.entries(p.benefits || {}).filter(([, v]) => v).map(([k]) => k).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
      let ben = "";
      if (!compact) {
        const delta = mobile.matches && prev ? on.filter((k) => !prev.benefits?.[k]) : on;
        const inc = mobile.matches && prev && on.length ? `<li class="inc"><span>${esc(t("plus_of").replace("{x}", prev.name))}</span></li>` : "";
        ben = inc + delta.map((k) => li(t(`b_${k}`))).join("");
      }
      prev = p;
      const subs = p.max_subs == null ? t("subs_custom") : `${fmtNum(p.max_subs)} ${t("subs")}`;
      const cta = p.requires_approval
        ? `<a class="btn outline" href="${esc(box.dataset.sales)}">${esc(t("contact_sales"))}</a><span class="appr">${esc(t("approval"))}</span>`
        : `<a class="btn ${compact ? "outline" : "primary"}" href="${esc(box.dataset.register)}?pack=${esc(p.code)}">${esc(t("start"))}</a>`;
      return `<div class="pack ${p.requires_approval ? "dist" : ""}"><div class="ph"><h3>${esc(p.name)}</h3>${p.benefits?.white_label ? `<span class="wl">${esc(t("b_white_label"))}</span>` : ""}</div>
        <span class="pv">${fmtMoney(p.pack_price_cents, cur)}</span><span class="unit">${fmtMoney(p.unit_price_cents, cur)} ${esc(t("per_credit"))}</span>
        <ul>${li(`${fmtNum(p.pack_credits)} ${t("credits")}`)}${li(subs)}${li(`${fmtNum(p.dns_limit)} ${t("dns")}`)}${compact ? "" : li(`${t("min_topup")}: ${fmtNum(p.min_topup_credits)}`)}${ben}</ul>
        <div class="cta">${cta}</div></div>`;
    }).join("");
  };
  draw();
  if (!compact) mobile.addEventListener?.("change", draw);
}

// Capturas reais da app: listadas em /assets/captures/manifest.json ([{ "name": "home", "alt": {"pt": "…"} }]).
// Sem capturas autorizadas, a página fica só com texto (nunca imagens geradas ou de stock).
if ($(".capture-slot, [data-capture-tv]")) fetch("/assets/captures/manifest.json").then((r) => r.ok ? r.json() : []).then((list) => {
  for (const c of list) {
    const tv = $(`[data-capture-tv="${CSS.escape(c.name)}"]`);
    if (tv) { const img = new Image(); img.decoding = "async"; img.alt = c.alt?.[document.documentElement.lang] || c.alt?.en || c.alt?.pt || ""; img.src = `/assets/captures/${c.name}.webp`; img.onload = () => tv.replaceChildren(img); }
    const s = $(`.capture-slot[data-capture="${CSS.escape(c.name)}"]`); if (!s) continue;
    const img = new Image(); img.loading = "lazy"; img.decoding = "async";
    img.alt = c.alt?.[document.documentElement.lang] || c.alt?.en || c.alt?.pt || ""; img.src = `/assets/captures/${c.name}.webp`; s.append(img);
  }
}).catch(() => {});

// Estado dos serviços (verificado a partir do browser).
const st = $("#st");
if (st) {
  const set = (k, ok) => { const b = $(`[data-check=${k}]`); b.className = `badge ${ok ? "ok" : "bad"}`; b.textContent = ok ? t("ok") : t("down"); };
  set("site", true);
  publicInfo().then(() => set("api", true), () => set("api", false));
  fetch(`${CFG.api}/site-lists`, { method: "OPTIONS" }).then((r) => set("lists", r.ok), () => set("lists", false));
}
