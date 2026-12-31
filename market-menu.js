// The public city endpoint is absent until the owner releases this market.
// Load the read-only sample on a hold, timeout, or unexpected response.
(async function () {
  "use strict";
  const {market, locality} = document.body.dataset;
  const heading = document.getElementById("m-head-title");
  const script = src => new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.onload = resolve;
    el.onerror = reject;
    el.src = "/" + src + ".js";
    document.body.appendChild(el);
  });
  const base = "https://havn-os-next-production.up.railway.app/api/public/cities/";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  let open = false;
  try {
    const r = await fetch(base + market, {cache:"no-store", signal:controller.signal});
    const info = r.ok ? await r.json() : null;
    open = info?.slug === market && info.newCustomers === "open" && info.smsNumber === "+18335651133";
  } catch {} finally { clearTimeout(timer); }
  if (open) {
    for (const src of ["intake","pricing","inactive-credit","dinner-offer","previous-menu","market-orders"]) await script(src);
    return;
  }
  window.HAVN_EXPANSION_HELD = true;
  Object.assign(window.HAVN_CONFIG, {
    CITY:locality, CITY_LABEL:locality, CITY_SHORT:locality,
    EXCLUDED_MENU_ITEM_IDS:["wellness_shots"], RETENTION_API_BASE_URL:""
  });
  for (const el of document.querySelectorAll("#m-pend,#m-pend-backdrop,.m-ribbon,#m-taste,#m-taste-backdrop,[data-open-tasting],[data-skip-direct]")) el.remove();
  const shield = e => {
    if (e.type === "submit" || e.target.closest('a[href^="sms:"],#m-send,#m-taste-send')) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };
  for (const event of ["click","pointerdown","submit"]) document.addEventListener(event, shield, true);
  for (const a of document.querySelectorAll('a[href^="sms:"],#m-send,#m-taste-send')) {
    a.removeAttribute("href");
    a.hidden = true;
    a.setAttribute("aria-disabled","true");
  }
  const badge = document.createElement("span");
  badge.className = "topbar-city";
  badge.textContent = locality;
  document.getElementById("topbar").appendChild(badge);
  const style = document.createElement("style");
  style.textContent = `
    #m-bar, .m-stepper, .m-detail-foot, .m-detail-custom, .m-detail-mods,
    #m-send, #m-taste-send, .m-endpad { display:none!important }
    body.active-menu .m-intro { padding-top:122px }
    .m-detail-body { padding-bottom:32px }
  `;
  document.head.appendChild(style);
  heading.textContent = locality;
  const em = document.createElement("em");
  em.textContent = "January 3 menu";
  heading.append(document.createElement("br"),em);
  await script("pricing");
  window.HAVN_MENU_MODE = "active";
  window.HAVN_MENU_VARIANT = "";
  window.HAVN_MENU_CITY = window.HAVN_CITY_SLUG = market;
  await script("held-jan03-menu");
  document.querySelector(".m-intro-label").textContent = "Sunday, January 3";
  const banner = document.getElementById("m-pend-banner");
  banner.textContent = "Online ordering unavailable · ";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Retry";
  retry.style.cssText = "color:inherit;font:inherit;text-decoration:underline;cursor:pointer;background:none;border:0;padding:4px";
  retry.addEventListener("click", () => location.reload());
  banner.appendChild(retry);
})().catch(() => {
  document.body.classList.remove("m-menu-checking");
  document.getElementById("m-head-title").textContent = "Menu unavailable. Please refresh.";
});
