"use strict";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const h = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const money = (value) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(value || 0));
const dateTime = (value) => value ? new Date(value).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }) : "—";
const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);
const DEFAULT_BRANDING = {
  shopName: "Your Business",
  logoUrl: "/assets/business-placeholder.svg",
  primaryColor: "#0B2A1E",
  secondaryColor: "#0E3B2A",
  accentColor: "#B8F35A",
};
const state = {
  token: sessionStorage.getItem("hos_token"), user: null, branches: [], products: [],
  settings: null, alerts: [], cart: [], orderDraft: {}, page: "overview",
  orderStatus: "PENDING_PAYMENT", reportPeriod: "daily", reportDate: today(), lastReport: null,
};
const titles = { overview: "Overview", checkout: "New sale", orders: "Orders", products: "Products",
  inventory: "Inventory", activity: "Activity log", alerts: "Stock alerts", reports: "Sales reports", branches: "Shop locations", staff: "Staff", settings: "Business settings" };

async function api(path, options = {}) {
  const response = await fetch("/api/v1" + path, { ...options, headers: {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(state.token ? { Authorization: "Bearer " + state.token } : {}),
    ...(options.headers || {}),
  } });
  const raw = await response.text();
  let result = {};
  try { result = raw ? JSON.parse(raw) : {}; } catch (_) { result = { message: raw }; }
  if (!response.ok) {
    if (response.status === 402 && !path.startsWith("/admin/licensing/")) {
      try {
        const licenseResponse = await fetch("/api/v1/admin/licensing/status");
        const licenseStatus = await licenseResponse.json();
        if (licenseStatus.enforcementEnabled) showLicenseGate(licenseStatus);
      } catch (_) { /* The next application start will retry the local license check. */ }
    }
    const error = new Error(Array.isArray(result.message) ? result.message.join("; ") : result.message || "Request failed (" + response.status + ")");
    error.status = response.status;
    throw error;
  }
  return result;
}
const json = (value) => JSON.stringify(value);
function normalizeBrandColor(value, fallback) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}
function contrastText(hex) {
  const value = normalizeBrandColor(hex, "#0B2A1E").slice(1);
  const channels = [0, 2, 4].map(offset => parseInt(value.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkContrast = (luminance + 0.05) / 0.05;
  return whiteContrast >= darkContrast ? "#FFFFFF" : "#0B1A13";
}
function safeBusinessLogo(value) {
  if (typeof value === "string" && /^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(value)) return value;
  if (typeof value === "string" && /^\/assets\/[a-zA-Z0-9._-]+\.svg$/.test(value)) return value;
  return DEFAULT_BRANDING.logoUrl;
}
function applyBranding(branding) {
  const source = branding || {};
  const shopName = String(source.shopName || DEFAULT_BRANDING.shopName).trim() || DEFAULT_BRANDING.shopName;
  const logoUrl = safeBusinessLogo(source.logoUrl);
  const primary = normalizeBrandColor(source.primaryColor, DEFAULT_BRANDING.primaryColor);
  const secondary = normalizeBrandColor(source.secondaryColor, DEFAULT_BRANDING.secondaryColor);
  const accent = normalizeBrandColor(source.accentColor, DEFAULT_BRANDING.accentColor);
  const root = document.documentElement;
  root.style.setProperty("--forest", primary);
  root.style.setProperty("--pine", secondary);
  root.style.setProperty("--lime", accent);
  root.style.setProperty("--on-forest", contrastText(primary));
  root.style.setProperty("--on-pine", contrastText(secondary));
  root.style.setProperty("--on-lime", contrastText(accent));
  document.title = shopName + " · Inventory";
  const theme = document.querySelector('meta[name="theme-color"]');
  if (theme) theme.content = primary;
  const favicon = $("#business-favicon");
  if (favicon) {
    favicon.href = logoUrl;
    const imageType = /^data:image\/(png|jpeg|webp);/.exec(logoUrl);
    favicon.type = imageType ? "image/" + imageType[1] : "image/svg+xml";
  }
  $$("[data-business-logo]").forEach(image => {
    image.src = logoUrl;
    image.alt = shopName + " logo";
  });
  $$("[data-business-name]").forEach(element => { element.textContent = shopName; });
  const crumb = $("#business-crumb");
  if (crumb) crumb.textContent = shopName.toUpperCase() + " /";
}
async function loadPublicBranding() {
  try {
    const branding = await api("/public/branding");
    state.settings = { ...(state.settings || {}), ...branding };
    applyBranding(state.settings);
  } catch (_) {
    applyBranding(DEFAULT_BRANDING);
  }
}
function showLicenseGate(status) {
  $("#login-screen").classList.add("hidden");
  $("#app").classList.add("hidden");
  $("#license-screen").classList.remove("hidden");
  $("#license-message").textContent = status.message || "This installation needs a valid license.";
  $("#installation-id").value = status.installationId || "Unavailable";
  $("#license-expiry").textContent = status.expiresAt
    ? "License expiry: " + dateTime(status.expiresAt) + (status.graceUntil ? " · Final grace date: " + dateTime(status.graceUntil) : "")
    : "";
}

async function initializeApplication() {
  try {
    await loadPublicBranding();
    const license = await api("/admin/licensing/status");
    if (license.enforcementEnabled && !["ACTIVE", "GRACE_PERIOD"].includes(license.status)) {
      showLicenseGate(license);
      return;
    }
    $("#license-screen").classList.add("hidden");
    $("#login-screen").classList.remove("hidden");
    if (state.token) await boot();
    if (license.status === "GRACE_PERIOD") toast(license.message);
  } catch (_) {
    showLicenseGate({
      status: "CHECK_FAILED",
      message: "This installation could not check its local license status. Check that the shop server is running, then refresh.",
    });
  }
}

$("#copy-installation-id").onclick = async () => {
  const field = $("#installation-id");
  field.select();
  try {
    await navigator.clipboard.writeText(field.value);
    toast("Installation ID copied.");
  } catch (_) {
    toast("Installation ID selected. Copy it and send it to House of Scent support.");
  }
};

$("#license-form").onsubmit = async (event) => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    await api("/admin/licensing/activate", {
      method: "POST",
      body: json({ licenseKey: $("#license-key").value.trim() }),
    });
    $("#license-key").value = "";
    toast("License activated successfully.");
    await initializeApplication();
  } catch (error) {
    toast(error.message);
  } finally {
    submit.disabled = false;
  }
};

let toastTimer;
function toast(message) {
  $("#toast").textContent = String(message);
  $("#toast").classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.add("hidden"), 4200);
}
function logout() {
  sessionStorage.removeItem("hos_token");
  state.token = null; state.user = null; state.cart = [];
  $("#app").classList.add("hidden"); $("#login-screen").classList.remove("hidden");
}
function allowedEdit() { return ["OWNER", "ADMIN", "MANAGER"].includes(state.user?.role); }
function globalAdmin() { return ["OWNER", "ADMIN"].includes(state.user?.role); }
function isOwner() { return state.user?.role === "OWNER"; }
function applyRoleNavigation() {
  const checkout = $('[data-page="checkout"]');
  const reports = $('[data-page="reports"]');
  const staff = $('[data-page="staff"]');
  const settings = $('[data-page="settings"]');
  if (checkout) checkout.hidden = isOwner();
  if (reports) reports.hidden = !isOwner();
  if (staff) staff.hidden = !allowedEdit();
  if (settings) settings.hidden = !allowedEdit();
}
function pageHeader(title, description, actions = "") {
  const businessName = state.settings?.shopName || DEFAULT_BRANDING.shopName;
  return '<header class="page-header"><div><span class="eyebrow" data-business-name>' + h(businessName) + '</span><h1>' + h(title) +
    '</h1><p>' + h(description) + '</p></div><div class="actions">' + actions + '</div></header>';
}
function empty(message, columns = 1) { return '<tr><td class="empty" colspan="' + columns + '">' + h(message) + '</td></tr>'; }
function statusBadge(status) {
  const bad = ["CANCELLED", "FAILED"].includes(status);
  const warn = ["PENDING_PAYMENT", "LOW"].includes(status);
  return '<span class="badge ' + (bad ? "bad" : warn ? "warn" : "") + '">' + h(String(status).replaceAll("_", " ")) + '</span>';
}
function field(name, label, type = "text", value = "", attrs = "") {
  return '<label class="field">' + h(label) + '<input name="' + h(name) + '" type="' + h(type) +
    '" value="' + h(value) + '" ' + attrs + '></label>';
}
function selectField(name, label, options, selected = "", attrs = "") {
  return '<label class="field">' + h(label) + '<select name="' + h(name) + '" ' + attrs + '>' +
    options.map(o => '<option value="' + h(o.value) + '"' + (String(o.value) === String(selected) ? " selected" : "") + '>' + h(o.label) + '</option>').join("") + '</select></label>';
}
function button(action, label, variant = "outline", attrs = "") {
  return '<button type="button" class="btn ' + variant + ' small-btn" data-action="' + h(action) + '" ' + attrs + '>' + h(label) + '</button>';
}
function showDialog(title, description, formHtml, onSubmit, label = "Save") {
  const dialog = $("#modal");
  $("#modal-inner").innerHTML = '<div class="dialog-pad"><h2>' + h(title) + '</h2><p class="desc">' + h(description) +
    '</p><form id="dialog-form"><div class="form-grid">' + formHtml +
    '</div><div class="form-actions"><button class="btn outline" type="button" id="dialog-cancel">Cancel</button>' +
    '<button type="submit" class="btn primary">' + h(label) + '</button></div></form></div>';
  $("#dialog-cancel").onclick = () => dialog.close();
  $("#dialog-form").onsubmit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const saveButton = form.querySelector('[type="submit"]');
    saveButton.disabled = true;
    try {
      await onSubmit(Object.fromEntries(new FormData(form).entries()), form);
      dialog.close();
    } catch (error) { toast(error.message); }
    finally { saveButton.disabled = false; }
  };
  dialog.showModal();
}
async function allProducts() {
  const products = [];
  for (let page = 1; page <= 100; page++) {
    const response = await api("/admin/products?isActive=true&limit=100&page=" + page);
    products.push(...response.data);
    if (page >= response.pagination.pages) break;
  }
  state.products = products;
  return products;
}
async function syncAlerts() {
  if (!state.token || !state.user) return;
  try {
    state.alerts = await api("/admin/alerts");
    const count = state.alerts.length;
    $("#alert-badge").textContent = count || "";
    $("#top-alert-count").textContent = count;
  } catch (_) { /* Keep the last successful count if a temporary API error occurs. */ }
}
async function boot() {
  try {
    state.user = await api("/admin/auth/me");
    applyRoleNavigation();
    const settingsRequest = allowedEdit()
      ? api("/admin/settings")
      : api("/admin/settings/receipt-branding");
    const [branches, settings] = await Promise.all([api("/admin/branches"), settingsRequest]);
    state.branches = branches.filter(b => b.isActive);
    state.settings = settings;
    applyBranding(settings);
    $("#login-screen").classList.add("hidden");
    $("#app").classList.remove("hidden");
    $("#user-name").textContent = state.user.name;
    $("#user-role").textContent = state.user.role;
    await syncAlerts();
    await render();
  } catch (error) {
    if (error.status === 402) return;
    logout();
    toast("Sign-in failed: " + error.message);
  }
}
$("#login-form").onsubmit = async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    const logged = await api("/admin/auth/login", { method: "POST", body: json({
      email: String(form.get("email")).trim(), password: String(form.get("password")),
    }) });
    state.token = logged.accessToken;
    sessionStorage.setItem("hos_token", state.token);
    await boot();
  } catch (error) { toast(error.message); }
};
$("#logout").onclick = logout;
$("#alert-trigger").onclick = () => navigate("alerts");
$$("[data-page]").forEach(btn => btn.onclick = () => navigate(btn.dataset.page));
async function navigate(page) {
  if (page === "checkout" && isOwner()) {
    toast("Owner accounts are read-only for sales.");
    page = "overview";
  }
  if (page === "reports" && !isOwner()) {
    toast("Sales reports are restricted to the owner.");
    page = "overview";
  }
  if ((page === "staff" || page === "settings") && !allowedEdit()) {
    toast("This section is available to management only.");
    page = "overview";
  }
  state.page = page;
  $("#crumb").textContent = titles[page] || page;
  $$("[data-page]").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  await render();
}
async function render() {
  if (!state.user) return;
  const main = $("#main");
  main.innerHTML = '<div class="loading">Loading…</div>';
  try {
    switch (state.page) {
      case "checkout": if (isOwner()) await renderOverview(); else await renderCheckout(); break;
      case "orders": await renderOrders(); break;
      case "products": await renderProducts(); break;
      case "inventory": await renderInventory(); break;
      case "activity": await renderActivity(); break;
      case "alerts": await renderAlerts(); break;
      case "reports": if (isOwner()) await renderReports(); else await renderOverview(); break;
      case "staff": if (allowedEdit()) await renderStaff(); else await renderOverview(); break;
      case "branches": await renderBranches(); break;
      case "settings": if (allowedEdit()) await renderSettings(); else await renderOverview(); break;
      default: await renderOverview();
    }
  } catch (error) {
    main.innerHTML = pageHeader("Unable to load", error.message,
      button("retry", "Try again", "primary"));
    $("#main [data-action=retry]").onclick = render;
    toast(error.message);
  }
}

async function renderOverview() {
  if (state.user?.role === "OWNER") {
    await renderOwnerOverview();
    return;
  }
  await renderDefaultOverview();
}

async function renderDefaultOverview() {
  const [dashboard, personalDaily] = await Promise.all([
    api("/admin/dashboard/summary"),
    state.user.role === "STAFF" ? api("/admin/reports/my-daily-sales") : Promise.resolve(null),
  ]);
  $("#pending-badge").textContent = dashboard.orders.pendingPayment || "";
  const low = state.alerts.slice(0, 6);
  const operationsPanel = personalDaily
    ? '<section class="panel pad"><div class="section-title"><h2>My sales today</h2><span class="badge">Resets at midnight WAT</span></div>' +
      '<div class="cashier-daily-total"><small>Confirmed sales · ' + h(personalDaily.date) + '</small><strong>' +
      money(personalDaily.totals.netSales) + '</strong></div>' +
      '<div class="cashier-daily-grid">' +
        '<div><small>Paid orders</small><strong>' + h(personalDaily.totals.paidOrders) + '</strong></div>' +
        '<div><small>Units sold</small><strong>' + h(personalDaily.totals.unitsSold) + '</strong></div>' +
        '<div><small>Discounts</small><strong>' + money(personalDaily.totals.discounts) + '</strong></div>' +
        '<div><small>Outstanding pending orders</small><strong>' + h(personalDaily.totals.pendingOrders) + '</strong></div>' +
      '</div><p class="hint">Sales are counted when payment is confirmed. Previous days remain in your order history.</p>' +
      button("view-orders", "View my orders", "outline") + '</section>'
    : '<section class="panel pad"><h2>Orders awaiting payment</h2>' +
      '<div class="total-row"><span>Pending customer payments</span><strong>' + h(dashboard.orders.pendingPayment) + '</strong></div>' +
      '<p class="hint">Review orders awaiting payment at your assigned shop.</p></section>';

  $("#main").innerHTML = pageHeader(
    "Good day, " + state.user.name.split(" ")[0] + ".",
    state.user.role === "STAFF"
      ? "Your shop at a glance, including your personal sales for today."
      : "Your shop at a glance. Stock and pending payments update here.",
    button("new-sale", "New sale", "primary")
  ) +
    '<div class="stats-grid">' +
      stat("Available product types", dashboard.products.active) +
      stat("Units on hand", dashboard.inventory.stockUnits) +
      stat("Low stock", dashboard.inventory.lowStockItems) +
      stat("Stock valuation", money(dashboard.inventory.stockValueAtCost)) +
    '</div><div class="two-col"><section class="panel pad"><div class="section-title"><h2>Low-stock watchlist</h2><button class="btn ghost small-btn" data-action="show-alerts">All alerts →</button></div>' +
    (low.length ? low.map(a => '<div class="alert-item"><div><strong>' + h(a.product.name) + '</strong><small>' + h(a.branch.name) + ' · ' + h(a.product.sku) +
    '</small></div><strong>' + h(a.quantityAvailable) + ' left</strong></div>').join("") :
    '<div class="placeholder-message">All tracked inventory is above its reorder threshold.</div>') +
    '</section>' + operationsPanel + '</div>';

  $("#main [data-action=new-sale]").onclick = () => navigate("checkout");
  $("#main [data-action=show-alerts]").onclick = () => navigate("alerts");
  const viewOrders = $("#main [data-action=view-orders]");
  if (viewOrders) viewOrders.onclick = () => navigate("orders");
}

async function renderOwnerOverview() {
  const date = today();
  const [dashboard, daily, weekly, monthly] = await Promise.all([
    api("/admin/dashboard/summary"),
    api("/admin/reports/sales?period=daily&date=" + encodeURIComponent(date)),
    api("/admin/reports/sales?period=weekly&date=" + encodeURIComponent(date)),
    api("/admin/reports/sales?period=monthly&date=" + encodeURIComponent(date)),
  ]);

  $("#pending-badge").textContent = dashboard.orders.pendingPayment || "";
  const cashiers = monthly.byCashier.slice(0, 5);
  const products = monthly.topProducts.slice(0, 5);
  const lowStock = dashboard.lowStock.slice(0, 6);
  const recentOrders = dashboard.recentOrders.slice(0, 8);
  const maxCashierSales = Math.max(1, ...cashiers.map(item => Number(item.revenue)));
  const maxProductUnits = Math.max(1, ...products.map(item => Number(item.units)));

  const metric = (label, value, meta) =>
    '<div class="panel stat"><small>' + h(label) + '</small><strong>' + h(value) +
    '</strong><span class="meta">' + h(meta) + '</span></div>';

  const periodCard = (label, report) =>
    '<section class="panel pad owner-period-card"><div class="owner-period-main">' +
    '<span class="eyebrow">' + h(label) + '</span><div class="owner-period-value">' +
    money(report.totals.netSales) + '</div><span class="owner-period-meta">Net sales · confirmed payments · Lagos time' +
    '</span></div><div class="owner-period-stats"><div><span>Paid orders</span><strong>' +
    h(report.totals.paidOrders) + '</strong></div><div><span>Units sold</span><strong>' +
    h(report.totals.unitsSold) + '</strong></div><div><span>Discounts</span><strong>' +
    money(report.totals.discounts) + '</strong></div></div></section>';

  const cashierRows = cashiers.length ? cashiers.map(item => {
    const width = Math.min(100, Math.max(0, Math.round(Number(item.revenue) / maxCashierSales * 100)));
    return '<div class="owner-rank-row"><div><span class="owner-rank-name">' + h(item.name) +
      '</span><span class="owner-rank-sub">' + h(item.orders) + ' paid orders · ' +
      money(item.discounts) + ' discounts</span><div class="owner-bar"><span style="width:' +
      width + '%"></span></div></div><strong>' + money(item.revenue) + '</strong></div>';
  }).join("") : '<div class="owner-empty">No confirmed cashier sales this month yet.</div>';

  const productRows = products.length ? products.map(item => {
    const width = Math.min(100, Math.max(0, Math.round(Number(item.units) / maxProductUnits * 100)));
    return '<div class="owner-rank-row"><div><span class="owner-rank-name">' + h(item.name) +
      '</span><span class="owner-rank-sub">' + h(item.sku) +
      '</span><div class="owner-bar"><span style="width:' + width + '%"></span></div></div>' +
      '<strong>' + h(item.units) + ' units</strong></div>';
  }).join("") : '<div class="owner-empty">No product sales recorded this month yet.</div>';

  const lowRows = lowStock.length ? lowStock.map(item =>
    '<div class="alert-item"><div><strong>' + h(item.name) + '</strong><small>' +
    h(item.branch) + ' · ' + h(item.sku) + '</small></div><div class="owner-stock-meta">' +
    '<strong>' + h(item.available) + ' left</strong><small>Reorder at ' +
    h(item.reorderLevel) + '</small></div></div>'
  ).join("") : '<div class="placeholder-message">All tracked products are above their reorder levels.</div>';

  const orderRows = recentOrders.length ? recentOrders.map(order =>
    '<tr><td><strong>' + h(order.orderNumber) + '</strong><small>' +
    dateTime(order.createdAt) + '</small></td><td>' + h(order.branch?.name || "—") +
    '</td><td>' + h(order.createdBy?.name || "—") + '</td><td>' +
    statusBadge(order.status) + '</td><td><strong>' + money(order.total) + '</strong></td></tr>'
  ).join("") : empty("No orders have been recorded yet.", 5);

  $("#main").innerHTML =
    '<div class="owner-overview">' +
      pageHeader("Owner overview", "Business performance across all " + (state.settings?.shopName || "business") + " locations.") +
      '<div class="stats-grid">' +
        metric("Today’s sales", money(daily.totals.netSales), daily.totals.paidOrders + " paid orders · Lagos time") +
        metric("Paid orders today", daily.totals.paidOrders, daily.totals.unitsSold + " units sold") +
        metric("Stock valuation", money(dashboard.inventory.stockValueAtCost), "Based on recorded cost prices") +
        metric("Low-stock items", dashboard.inventory.lowStockItems, "At or below reorder level") +
      '</div>' +
      '<div class="owner-period-grid">' +
        periodCard("This week", weekly) + periodCard("This month", monthly) +
      '</div>' +
      '<div class="owner-content-grid">' +
        '<section class="panel pad"><div class="section-title"><h2>Cashier performance</h2><span class="badge">This month</span></div>' +
          cashierRows + '</section>' +
        '<section class="panel pad"><div class="section-title"><h2>Best-selling products</h2><span class="badge">This month</span></div>' +
          productRows + '</section>' +
      '</div>' +
      '<div class="owner-content-grid">' +
        '<section class="panel pad"><div class="section-title"><h2>Inventory health</h2><button class="btn ghost small-btn" data-action="show-alerts">All alerts →</button></div>' +
          '<div class="owner-inventory-summary">' +
            '<div><small>Units on hand</small><strong>' + h(dashboard.inventory.stockUnits) + '</strong></div>' +
            '<div><small>Active products</small><strong>' + h(dashboard.products.active) + '</strong></div>' +
            '<div><small>Categories</small><strong>' + h(dashboard.products.categories) + '</strong></div>' +
          '</div>' + lowRows + '</section>' +
        '<section class="panel pad"><div class="section-title"><h2>Recent orders</h2><button class="btn ghost small-btn" data-action="show-orders">All orders →</button></div>' +
          '<div class="scroll owner-table owner-recent-orders-scroll"><table><thead><tr><th>Order</th><th>Branch</th><th>Cashier</th><th>Status</th><th>Total</th></tr></thead><tbody>' +
          orderRows + '</tbody></table></div></section>' +
      '</div>' +
    '</div>';

  $("#main [data-action=show-alerts]").onclick = () => navigate("alerts");
  $("#main [data-action=show-orders]").onclick = () => navigate("orders");
}

function stat(label, value) {
  return '<div class="panel stat"><small>' + h(label) + '</small><strong>' + h(value) + '</strong><span class="meta">Shop inventory</span></div>';
}
function branchOptions() { return state.branches.map(b => ({value:b.id,label:b.name + " (" + b.code + ")"})); }
function productOptions() { return state.products.map(p => ({value:p.id,label:p.name + " · " + p.sku + " · " + money(p.sellingPrice)})); }
function saveDraft() {
  const main = $("#main");
  if (!main.querySelector("#checkout-form")) return;
  state.orderDraft = {
    branchId: main.querySelector("#sale-branch").value,
    customerName: main.querySelector("#client-name").value,
    customerPhone: main.querySelector("#client-phone").value,
    discount: main.querySelector("#order-discount").value,
    discountReason: main.querySelector("#discount-reason").value,
  };
}
function priceFor(item) {
  const product = state.products.find(p => p.id === item.productId);
  return Number(item.unitPrice ?? product?.sellingPrice ?? 0);
}
function cartTotals() {
  let base = 0, lineDiscount = 0, adjusted = 0;
  for (const item of state.cart) {
    const product = state.products.find(p => p.id === item.productId);
    const regular = Number(product?.sellingPrice ?? 0);
    base += item.quantity * regular;
    adjusted += item.quantity * priceFor(item);
    lineDiscount += item.quantity * Math.max(0, regular - priceFor(item));
  }
  const extraDiscount = Math.max(0, Number(state.orderDraft.discount || 0));
  return {base, lineDiscount, adjusted, extraDiscount, total:adjusted - extraDiscount};
}
async function renderCheckout() {
  if (isOwner()) { toast("Owner accounts cannot create sales."); await renderOverview(); return; }
  if (!state.branches.length) {
    $("#main").innerHTML = pageHeader("New sale", "Create your first shop branch before taking orders.") +
      '<section class="panel pad"><p>No active shop branch is available. Ask the owner to create one.</p></section>';
    if (globalAdmin()) {
      const action=document.createElement("button");action.className="btn primary";action.textContent="Create shop location";
      action.onclick=()=>navigate("branches");$("#main section").appendChild(action);
    }
    return;
  }
  if (!state.products.length) await allProducts();
  const draft = state.orderDraft;
  const rows = state.cart.map((item,i) => {
    const product = state.products.find(p => p.id === item.productId);
    const actual = priceFor(item);
    return '<div class="cart-row"><div><strong>' + h(product?.name || "Product") + '</strong><small>' +
      h(item.quantity) + ' × ' + money(actual) + (item.reason ? ' · ' + h(item.reason) : '') +
      '</small></div><span class="item-amount">' + money(actual * item.quantity) +
      '</span><button class="mini-link" type="button" data-remove="' + i + '">Remove</button></div>';
  }).join("");
  $("#main").innerHTML = pageHeader("New sale", "Flexible cashier pricing, quantities and stock reservations. Discounts affect this sale only.") +
    '<div class="checkout-grid"><div class="panel pad"><h2>Add products</h2>' +
    (state.products.length ? '<form id="add-line"><div class="form-grid">' +
    selectField("productId", "Product", productOptions(), state.products[0]?.id, 'id="sale-product" class="wide"') +
    field("quantity", "Quantity (bottles)", "number", 1, 'id="sale-quantity" min="1" step="1" required') +
    field("unitPrice", "Special unit price (optional)", "number", "", 'id="sale-price" min=".01" step=".01" placeholder="Leave empty for normal price"') +
    '<div class="wide"><div class="quick-qty"><span class="small muted">Quick quantity</span>' +
    [1,12,24,30,40].map(q => '<button type="button" data-quick="' + q + '">' + (q===12 ? "Dozen" : q) + '</button>').join("") +
    '</div></div>' + field("priceAdjustmentReason", "Reason for special price (required if changed)", "text", "") +
    '</div><div class="form-actions"><button class="btn primary">Add to order</button></div></form>' :
    '<p class="muted">Create products in the Products section before taking a sale.</p>') +
    '<div class="section-title" style="margin-top:24px"><h2>Order items (' + state.cart.length + ')</h2></div>' +
    (rows || '<div class="placeholder-message">Choose products and quantities to get started.</div>') +
    '</div><div class="panel pad"><h2>Order details</h2><form id="checkout-form"><div class="form-grid">' +
    selectField("branchId", "Shop branch", branchOptions(), draft.branchId || state.branches[0].id, 'id="sale-branch" class="wide"') +
    field("customerName", "Customer name (optional)", "text", draft.customerName || "", 'id="client-name"') +
    field("customerPhone", "Customer phone (optional)", "tel", draft.customerPhone || "", 'id="client-phone" autocomplete="tel"') +
    '<div class="wide small muted" id="customer-lookup-status" aria-live="polite">Enter a phone number to check this shop’s saved customer records offline.</div>' +
    field("discount", "Additional fixed discount (₦)", "number", draft.discount || "0", 'id="order-discount" min="0" step=".01"') +
    field("discountReason", "Reason for additional discount", "text", draft.discountReason || "", 'id="discount-reason"') +
    '</div><div class="order-total">' +
    '<div class="total-row"><span>Catalogue subtotal</span><span id="cart-base">—</span></div>' +
    '<div class="total-row"><span>Special price savings</span><span id="cart-line-disc">—</span></div>' +
    '<div class="total-row"><span>Additional discount</span><span id="cart-disc">—</span></div>' +
    '<div class="total-row big"><span>Total due</span><span id="cart-total">—</span></div></div>' +
    '<p class="hint">Saving creates a PENDING order and reserves its stock. A receipt prints only after payment is confirmed.</p>' +
    '<button type="submit" class="btn primary full" ' + (!state.cart.length ? "disabled" : "") + '>Save pending order →</button></form></div></div>';
  const totals = () => {
    saveDraft();
    const t = cartTotals();
    $("#cart-base").textContent = money(t.base);
    $("#cart-line-disc").textContent = "−" + money(t.lineDiscount);
    $("#cart-disc").textContent = "−" + money(t.extraDiscount);
    $("#cart-total").textContent = money(t.total);
  };
  if ($("#add-line")) {
    $("#add-line").onsubmit = (e) => {
      e.preventDefault(); saveDraft();
      const data = Object.fromEntries(new FormData(e.target));
      const p = state.products.find(p => p.id === data.productId);
      if (!p) return toast("Choose a valid product");
      const q = Number(data.quantity);
      const price = data.unitPrice === "" ? Number(p.sellingPrice) : Number(data.unitPrice);
      if (!Number.isInteger(q) || q < 1 || price <= 0 || price > Number(p.sellingPrice)) return toast("Check the quantity and selling price");
      if (price !== Number(p.sellingPrice) && !String(data.priceAdjustmentReason || "").trim()) return toast("Enter a reason for this special price");
      const existing = state.cart.find(x => x.productId === p.id);
      if (existing) {
        if (existing.unitPrice !== price || existing.reason !== String(data.priceAdjustmentReason||"").trim()) return toast("Remove the existing item before changing its price");
        existing.quantity += q;
      } else state.cart.push({ productId:p.id,quantity:q,unitPrice:price,reason:String(data.priceAdjustmentReason||"").trim() });
      renderCheckout();
    };
    $$("[data-quick]").forEach(b => b.onclick = () => $("#sale-quantity").value = b.dataset.quick);
  }
  $$("[data-remove]").forEach(b => b.onclick = () => { saveDraft();state.cart.splice(Number(b.dataset.remove),1);renderCheckout(); });
  $("#order-discount").oninput = totals;
  ["#client-name","#client-phone","#sale-branch","#discount-reason"].forEach(s => $(s).onchange = saveDraft);
  $("#client-name").oninput = saveDraft;
  let customerLookupTimer = null;
  let customerLookupSequence = 0;
  let autoFilledCustomerName = null;
  $("#client-phone").addEventListener("input", () => {
    if (autoFilledCustomerName && $("#client-name").value.trim() === autoFilledCustomerName) {
      $("#client-name").value = "";
      state.orderDraft.customerName = "";
      autoFilledCustomerName = null;
    }
    saveDraft();
    clearTimeout(customerLookupTimer);
    const sequence = ++customerLookupSequence;
    const phone = $("#client-phone").value.trim();
    const status = $("#customer-lookup-status");
    if (!phone) {
      status.textContent = "Enter a phone number to check this shop’s saved customer records offline.";
      return;
    }
    if (phone.replace(/[^0-9]/g, "").length < 7) {
      status.textContent = "Enter a few more digits to search saved customers.";
      return;
    }
    status.textContent = "Checking saved customer records…";
    customerLookupTimer = setTimeout(async () => {
      try {
        const result = await api("/admin/customers/lookup?phone=" + encodeURIComponent(phone));
        if (sequence !== customerLookupSequence || $("#client-phone").value.trim() !== phone) return;
        if (result.found && result.customer) {
          $("#client-name").value = result.customer.fullName;
          state.orderDraft.customerName = result.customer.fullName;
          autoFilledCustomerName = result.customer.fullName;
          status.textContent = "Existing customer found: " + result.customer.fullName;
        } else {
          status.textContent = "New customer. Enter their name and it will be saved with this sale.";
        }
        saveDraft();
      } catch (error) {
        if (sequence === customerLookupSequence) status.textContent = error.message;
      }
    }, 350);
  });
  $("#checkout-form").onsubmit = async (event) => {
    event.preventDefault(); totals();
    const t = cartTotals();
    if (!state.cart.length || t.total < .01) return toast("Enter at least one product with a positive total");
    if (t.extraDiscount > 0 && !state.orderDraft.discountReason?.trim()) return toast("Enter a reason for the additional discount");
    const save = event.submitter;save.disabled = true;
    try {
      await api("/admin/orders", { method:"POST", body:json({
        branchId:state.orderDraft.branchId,
        customerName:state.orderDraft.customerName?.trim() || undefined,
        customerPhone:state.orderDraft.customerPhone?.trim() || undefined,
        discount:t.extraDiscount,discountReason:state.orderDraft.discountReason?.trim() || undefined,
        items:state.cart.map(row => ({
          productId:row.productId,quantity:row.quantity,unitPrice:row.unitPrice,
          priceAdjustmentReason:row.reason || undefined,
        })),
      }) });
      state.cart=[];state.orderDraft={};toast("Order saved. Awaiting customer payment.");
      await syncAlerts();await navigate("orders");
    } catch(error){toast(error.message);}
    finally {save.disabled = false;}
  };
  totals();
}
async function renderOrders() {
  const owner = isOwner();
  const response = await api("/admin/orders?limit=100&status=" + encodeURIComponent(state.orderStatus));
  const orders = response.data;
  $("#pending-badge").textContent = state.orderStatus === "PENDING_PAYMENT" ? response.pagination.total || "" : $("#pending-badge").textContent;
  const branchHeader = owner ? "<th>Branch</th>" : "";
  const rows = orders.length ? orders.map(o => {
    const branchCell = owner ? '<td>' + h(o.branch?.name || "—") + '</td>' : "";
    const actions = owner
      ? (o.receiptNumber ? button("print", "Print receipt", "outline", 'data-id="' + h(o.id) + '"') : "") +
        button("details", "Details", "outline", 'data-id="' + h(o.id) + '"')
      : (o.status === "PENDING_PAYMENT"
          ? button("pay", "Mark paid", "primary", 'data-id="' + h(o.id) + '"') +
            button("cancel-order", "Cancel", "outline", 'data-id="' + h(o.id) + '"')
          : (o.receiptNumber ? button("print", "Print receipt", "outline", 'data-id="' + h(o.id) + '"') : "")) +
        button("details", "Details", "outline", 'data-id="' + h(o.id) + '"');
    return '<tr><td><strong>' + h(o.orderNumber) + '</strong><small>' + dateTime(o.createdAt) + '</small></td>' +
      branchCell + '<td>' + h(o.customer?.fullName || "Walk-in") + '</td><td>' +
      h(o.items.reduce((s, i) => s + i.quantity, 0)) + ' units</td><td><strong>' +
      money(o.total) + '</strong><small>' + (Number(o.discount) > 0 ? "Discount " + money(o.discount) : "Regular pricing") +
      '</small></td><td>' + h(o.createdBy?.name || "Unknown") + '</td><td>' + statusBadge(o.status) +
      '</td><td><div class="table-actions">' + actions + '</div></td></tr>';
  }).join("") : empty("No " + state.orderStatus.toLowerCase().replaceAll("_", " ") + " orders yet.", owner ? 8 : 7);

  $("#main").innerHTML = '<div class="bounded-list-page">' + pageHeader(
    "Orders",
    owner ? "Review orders across all branches, including outstanding payments and the cashier responsible." :
      "Track your orders and customer payments.",
    owner ? "" : button("new-order", "New sale", "primary")
  ) +
    '<div class="panel bounded-list-panel"><div class="toolbar"><button type="button" class="btn ' +
    (state.orderStatus === "PENDING_PAYMENT" ? "primary" : "outline") +
    '" data-status="PENDING_PAYMENT">Pending payment</button><button type="button" class="btn ' +
    (state.orderStatus === "PAID" ? "primary" : "outline") +
    '" data-status="PAID">Paid</button><button type="button" class="btn ' +
    (state.orderStatus === "CANCELLED" ? "primary" : "outline") +
    '" data-status="CANCELLED">Cancelled</button><span class="muted small">' +
    response.pagination.total + ' orders</span></div><div class="scroll bounded-list-scroll orders-scroll"><table><thead><tr><th>Order</th>' +
    branchHeader + '<th>Customer</th><th>Items</th><th>Total</th><th>Cashier</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
    rows + '</tbody></table></div></div></div>';

  $$("[data-status]").forEach(b => b.onclick = () => { state.orderStatus = b.dataset.status; renderOrders(); });
  const newOrder = $("#main [data-action=new-order]");
  if (newOrder) newOrder.onclick = () => navigate("checkout");
  $$("[data-action=pay]").forEach(b => b.onclick = () => payOrder(b.dataset.id));
  $$("[data-action=cancel-order]").forEach(b => b.onclick = () => cancelOrder(b.dataset.id));
  $$("[data-action=print]").forEach(b => b.onclick = () => printOrder(b.dataset.id));
  $$("[data-action=details]").forEach(b => b.onclick = () => showOrderDetails(b.dataset.id));
}

function payOrder(id) {
  showDialog("Confirm customer payment",
    "Only confirm after receiving the full payment. This deducts reserved stock and produces a unique receipt.",
    selectField("method","Payment method",["CASH","BANK_TRANSFER","CARD","OTHER"].map(x=>({value:x,label:x.replaceAll("_"," ")}))) +
    field("reference","Transfer / POS reference (optional)") +
    '<label class="field wide"><span><input type="checkbox" name="verified" required style="min-height:0;margin-right:8px"> I have received and verified the customer payment.</span></label>',
    async (values) => {
      const popup = window.open("", "_blank");
      try {
        const paid = await api("/admin/orders/" + encodeURIComponent(id) + "/mark-paid", { method:"POST",
          body:json({method:values.method,reference:values.reference?.trim()||undefined}) });
        state.orderStatus = "PAID";
        toast("Payment recorded. Receipt generated.");
        await syncAlerts();
        if (popup) writeReceiptWindow(popup, paid);
        else toast("Payment recorded. Open Paid orders to print the receipt.");
        await renderOrders();
      } catch(e) { if (popup) popup.close(); throw e; }
    }, "Confirm paid & print");
}
async function cancelOrder(id) {
  const reason = window.prompt("Reason for cancelling this unpaid order:");
  if (!reason || reason.trim().length < 3) return;
  if (!window.confirm("Cancel order and release its reserved stock?")) return;
  try {
    await api("/admin/orders/" + encodeURIComponent(id) + "/cancel", {method:"POST",body:json({reason:reason.trim()})});
    toast("Order cancelled and stock reservation released.");
    await syncAlerts();await renderOrders();
  } catch(e){toast(e.message);}
}
async function showOrderDetails(id) {
  try {
    const o = await api("/admin/orders/" + encodeURIComponent(id));
    const rows = o.items.map(i => '<tr><td>' + h(i.productName) + '<small>' + h(i.sku) + '</small></td><td>' + i.quantity +
      '</td><td>' + money(i.listedUnitPrice) + '</td><td>' + money(i.unitPrice) +
      '<small>' + h(i.priceAdjustmentReason||"") + '</small></td><td>' + money(i.lineTotal) + '</td></tr>').join("");
    showDialog("Order details · " + o.orderNumber, "Created " + dateTime(o.createdAt) + " by " + (o.createdBy?.name||"staff"),
      '<div class="wide scroll"><table><thead><tr><th>Product</th><th>Qty</th><th>Regular</th><th>Sold at</th><th>Line total</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' +
      '<p class="wide"><strong>Subtotal:</strong> ' + money(o.subtotal) +
      ' · <strong>Discounts:</strong> ' + money(o.discount) +
      ' · <strong>Amount due:</strong> ' + money(o.total) + '</p>' +
      '<p class="wide muted">Reason for additional discount: ' + h(o.discountReason||"None") + '</p>',
      async()=>{}, "Close");
  } catch(e){toast(e.message);}
}
async function printOrder(id) {
  const popup = window.open("", "_blank");
  try {
    const receipt = await api("/admin/orders/" + encodeURIComponent(id) + "/receipt");
    if (popup) writeReceiptWindow(popup,receipt);
    else toast("Please allow receipt pop-ups to print.");
  } catch(e){if(popup)popup.close();toast(e.message);}
}
function writeReceiptWindow(popup, receipt) {
  const s = receipt.receiptBrand || state.settings || {};
  const businessName = s.shopName || DEFAULT_BRANDING.shopName;
  let logo = safeBusinessLogo(s.logoUrl);
  if (logo.startsWith("/assets/")) logo = location.origin + logo;
  if (!logo.startsWith("data:image/") && !logo.startsWith(location.origin + "/assets/")) logo = location.origin + "/assets/business-placeholder.svg";

  const businessAddress = [s.address, s.city].filter(Boolean).join(", ");
  const businessPhones = String(s.phone || "").split(/[,;\n]+/).map(value => value.trim()).filter(Boolean);
  const phoneMarkup = businessPhones.map(value => '<div>' + h(value) + '</div>').join("");
  const customerName = receipt.customer?.fullName || "Walk-in customer";
  const customerPhone = receipt.customer?.phone || "—";
  const lineDiscountTotal = receipt.items.reduce((sum, item) => sum + Number(item.discountAmount || 0), 0);
  const additionalDiscount = Math.max(0, Number(receipt.discount || 0) - lineDiscountTotal);

  const products = receipt.items.map(item => {
    const listedRate = Number(item.listedUnitPrice || 0);
    const rate = listedRate > 0 ? listedRate : Number(item.unitPrice || 0);
    return '<tr>' +
      '<td class="code">' + h(item.sku) + '</td>' +
      '<td class="description">' + h(item.productName) + '</td>' +
      '<td class="quantity">' + h(item.quantity) + '</td>' +
      '<td class="number">' + money(rate) + '</td>' +
      '<td class="number">' + money(item.discountAmount || 0) + '</td>' +
      '<td class="number">' + money(item.lineTotal) + '</td>' +
      '</tr>';
  }).join("");

  const method = receipt.payments?.find(payment => payment.status === "CONFIRMED")?.method || "—";
  const markup = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Receipt ' + h(receipt.receiptNumber) +
    '</title><style>' +
    '@page{size:A5 portrait;margin:8mm}' +
    '*{box-sizing:border-box}' +
    'html,body{margin:0;padding:0;color:#111;font-family:Arial,Helvetica,sans-serif}' +
    'body{width:132mm;margin:0 auto;font-size:8.5pt;line-height:1.35}' +
    '.header{display:grid;grid-template-columns:42% 58%;gap:5mm;align-items:center;border-bottom:1.5px solid #222;padding-bottom:4mm;margin-bottom:4mm}' +
    '.brand-logo{max-width:100%;max-height:24mm;object-fit:contain;object-position:left center}' +
    '.contact{text-align:right;overflow-wrap:anywhere;font-size:8pt}' +
    '.contact strong{display:block;font-size:10pt;margin-bottom:2mm}' +
    '.contact div{margin:1px 0}' +
    '.document-title{font-size:13pt;font-weight:800;letter-spacing:1.1px;margin:2mm 0 3mm}' +
    '.meta{display:grid;grid-template-columns:1fr 1fr;gap:2mm 6mm;margin-bottom:3mm}' +
    '.meta div{display:flex;justify-content:space-between;gap:3mm;border-bottom:1px dotted #aaa;padding:1mm 0}' +
    '.meta span{color:#444}.meta strong{text-align:right;overflow-wrap:anywhere}' +
    '.customer{display:grid;grid-template-columns:1fr 1fr;gap:4mm;background:#f4f4f4;border:1px solid #aaa;padding:2.5mm;margin:3mm 0 4mm}' +
    '.customer span{display:block;color:#555;font-size:7.5pt}.customer strong{display:block;font-size:9pt;overflow-wrap:anywhere}' +
    'table{width:100%;border-collapse:collapse;table-layout:fixed;margin:2mm 0 4mm}' +
    'thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}' +
    'th,td{border:1px solid #333;padding:2mm 1.3mm;vertical-align:top;font-size:7.3pt;overflow-wrap:anywhere}' +
    'th{background:#eee;text-align:center;font-weight:800}' +
    'td.code{width:17%;font-size:6.8pt}td.description{width:25%}td.quantity{width:10%;text-align:center}td.number{width:16%;text-align:right;white-space:nowrap;font-size:7pt}' +
    '.summary{width:56%;margin-left:auto;border-collapse:collapse}' +
    '.summary td{border:0;border-bottom:1px solid #bbb;padding:1.5mm 1mm;font-size:8pt}' +
    '.summary td:last-child{text-align:right;white-space:nowrap;font-weight:700}' +
    '.summary .grand td{border-top:1.5px solid #111;border-bottom:1.5px solid #111;font-size:10pt;font-weight:800}' +
    '.paid{display:inline-block;border:1.5px solid #222;padding:1.5mm 8mm;font-size:11pt;font-weight:900;letter-spacing:2px;transform:rotate(-3deg);margin:3mm 0}' +
    '.payment{margin-top:2mm;font-size:8pt}.footer{border-top:1px solid #aaa;margin-top:5mm;padding-top:3mm;text-align:center;font-size:7.5pt}' +
    '.signatures{display:grid;grid-template-columns:1fr 1fr;gap:12mm;margin-top:9mm;font-size:7.5pt}' +
    '.signatures div{border-top:1px solid #333;padding-top:1.5mm;text-align:center}' +
    '@media screen{body{background:#fff;padding:8mm;box-shadow:0 0 12px #ccc;margin:20px auto;width:148mm;min-height:210mm}}' +
    '@media print{body{width:auto;margin:0;padding:0;box-shadow:none}}' +
    '</style></head><body>' +
    '<header class="header">' +
      '<div><img class="brand-logo" src="' + h(logo) + '" alt="' + h(businessName) + ' logo"></div>' +
      '<div class="contact"><strong>' + h(businessName) + '</strong>' +
        (businessAddress ? '<div>' + h(businessAddress) + '</div>' : '') + phoneMarkup +
      '</div>' +
    '</header>' +
    '<div class="document-title">SALES RECEIPT</div>' +
    '<section class="meta">' +
      '<div><span>Receipt No.</span><strong>' + h(receipt.receiptNumber) + '</strong></div>' +
      '<div><span>Invoice date</span><strong>' + h(dateTime(receipt.paidAt)) + '</strong></div>' +
      '<div><span>Order No.</span><strong>' + h(receipt.orderNumber) + '</strong></div>' +
      '<div><span>Sales rep.</span><strong>' + h(receipt.createdBy?.name || "Staff") + '</strong></div>' +
    '</section>' +
    '<section class="customer">' +
      '<div><span>Customer</span><strong>' + h(customerName) + '</strong></div>' +
      '<div><span>Phone number</span><strong>' + h(customerPhone) + '</strong></div>' +
    '</section>' +
    '<table><thead><tr><th style="width:17%">Product</th><th style="width:25%">Description</th><th style="width:10%">Quantity</th><th style="width:16%">Rate</th><th style="width:16%">Discount</th><th style="width:16%">Amount</th></tr></thead>' +
      '<tbody>' + products + '</tbody></table>' +
    '<table class="summary"><tbody>' +
      '<tr><td>Subtotal</td><td>' + money(receipt.subtotal) + '</td></tr>' +
      '<tr><td>Item discounts</td><td>−' + money(lineDiscountTotal) + '</td></tr>' +
      '<tr><td>Additional discount</td><td>−' + money(additionalDiscount) + '</td></tr>' +
      '<tr class="grand"><td>TOTAL PAID</td><td>' + money(receipt.total) + '</td></tr>' +
      '<tr><td>Amount due</td><td>' + money(0) + '</td></tr>' +
    '</tbody></table>' +
    '<div class="payment">Payment method: <strong>' + h(method.replaceAll("_", " ")) + '</strong></div>' +
    '<div class="paid">PAID</div>' +
    '<div class="footer">' + h(s.footerText || "Thank you for your purchase.") + '</div>' +
    '<div class="signatures"><div>Customer signature</div><div>Authorised by</div></div>' +
    '<script>window.onload=function(){setTimeout(function(){window.focus();window.print()},500)};</script></body></html>';
  popup.document.open();
  popup.document.write(markup);
  popup.document.close();
}


async function renderProducts() {
  const [products, categories] = await Promise.all([allProducts(), api("/admin/categories")]);
  const items = products.map(p => '<tr><td><strong>' + h(p.name) + '</strong><small>' + h(p.brand || "") + ' · ' +
    h(p.sizeMl ? p.sizeMl + "ml" : p.type) + '</small></td><td>' + h(p.sku) + '</td><td>' +
    h(p.category?.name || "Uncategorised") + '</td><td>' + money(p.costPrice) + '</td><td>' +
    money(p.sellingPrice) + '</td><td>' + statusBadge(p.isActive ? "ACTIVE" : "ARCHIVED") +
    '</td><td>' + (allowedEdit() ? button("edit-product", "Edit", "outline", 'data-id="'+h(p.id)+'"') : "") +
    '</td></tr>').join("");
  $("#main").innerHTML = '<div class="bounded-list-page">' + pageHeader("Products", "Central catalogue for fragrances and shop inventory.",
    allowedEdit() ? button("add-category", "New category") + button("add-product", "Add product", "primary") : "") +
    '<div class="panel bounded-list-panel"><div class="toolbar"><input id="product-search" type="search" placeholder="Filter name or SKU…" aria-label="Filter products">' +
    '<span class="muted small">' + products.length + ' active products · ' + categories.length + ' categories</span></div>' +
    '<div class="scroll bounded-list-scroll products-scroll"><table><thead><tr><th>Product</th><th>SKU</th><th>Category</th><th>Cost</th><th>Selling price</th><th>Status</th><th>Action</th></tr></thead>' +
    '<tbody id="product-list">' + (items || empty("No products added yet.",7)) + '</tbody></table></div></div></div>';
  $("#product-search").oninput = () => {
    const q = $("#product-search").value.trim().toLowerCase();
    $$("#product-list tr").forEach(tr => tr.style.display = tr.textContent.toLowerCase().includes(q) ? "" : "none");
  };
  if (allowedEdit()) {
    $("#main [data-action=add-product]").onclick = () => productDialog(null, categories);
    $("#main [data-action=add-category]").onclick = () => {
      showDialog("New product category", "Organise your perfumes, sprays, diffusers and more.",
        field("name", "Category name", "text", "", 'required') +
        field("description", "Description (optional)"),
        async d => {
          await api("/admin/categories", {method:"POST",body:json(d)});
          toast("Category created");await renderProducts();
        });
    };
    $$("[data-action=edit-product]").forEach(b => b.onclick =
      () => productDialog(products.find(p => p.id === b.dataset.id), categories));
  }
}
function productDialog(product, categories) {
  const p = product || {};
  showDialog(product ? "Edit product" : "Add product",
    "Each size or variant should have its own SKU and stock quantity.",
    field("name", "Product name", "text", p.name || "", "required") +
    (product ? field("sku", "SKU (automatically assigned)", "text", p.sku || "", "readonly") :
      '<div class="field wide"><span>SKU</span><p class="hint">Generated automatically when you save this product. No code to enter.</p></div>') +
    selectField("type", "Product type", ["PERFUME","DIFFUSER","BODY_SPRAY","HOME_FRAGRANCE","OTHER"].map(x=>({value:x,label:x.replaceAll("_"," ")})),p.type || "PERFUME") +
    selectField("categoryId","Category",[{value:"",label:"No category"},...categories.filter(c=>c.isActive).map(c=>({value:c.id,label:c.name}))],p.categoryId||"") +
    field("brand","Brand","text",p.brand||"") +
    field("sizeMl","Size in ml (optional)","number",p.sizeMl||"", 'min="1" step="1"') +
    field("barcode","Barcode (optional)","text",p.barcode||"") +
    field("sellingPrice","Selling price (₦)","number",p.sellingPrice||"", 'min=".01" step=".01" required') +
    field("costPrice","Cost price (₦)","number",p.costPrice??"", 'min="0" step=".01"') +
    '<label class="field wide">Description<textarea name="description" maxlength="2000">' + h(p.description||"") + '</textarea></label>',
    async data => {
      const dto={
        name:data.name.trim(),type:data.type,
        categoryId:data.categoryId||undefined,
        brand:data.brand?.trim()||undefined,sizeMl:data.sizeMl?Number(data.sizeMl):undefined,
        barcode:data.barcode?.trim()||undefined,
        costPrice:data.costPrice===""?undefined:Number(data.costPrice),
        sellingPrice:Number(data.sellingPrice),
        description:data.description?.trim()||undefined,
      };
      const saved=await api(product?"/admin/products/"+encodeURIComponent(product.id):"/admin/products",{
        method:product?"PATCH":"POST",body:json(dto),
      });
      toast(product?"Product updated":"Product created · SKU "+saved.sku);
      await allProducts();await renderProducts();
    },product?"Update product":"Create product");
}
async function loadInventory() {
  const rows=[];
  for(let page=1;page<=100;page++){
    const r=await api("/admin/inventory?limit=100&page="+page);
    rows.push(...r.data);
    if(page>=r.pagination.pages)break;
  }
  return rows;
}
async function renderInventory() {
  const rows=await loadInventory();
  $("#main").innerHTML = '<div class="bounded-list-page">' + pageHeader("Inventory", "Track bottles by branch, record deliveries and adjust quantities.",
    button("stock-in", "Stock in", "primary") + button("stock-out","Stock out") +
    (allowedEdit()?button("adjust", "Adjustment"):"")) +
    '<div class="panel bounded-list-panel"><div class="toolbar"><input id="inventory-search" type="search" placeholder="Filter product or branch…">' +
    '<span class="muted small">Available = on hand − reserved</span></div><div class="scroll bounded-list-scroll inventory-scroll"><table><thead><tr>' +
    '<th>Product</th><th>Branch</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Reorder at</th><th>Status</th><th>Action</th></tr></thead><tbody id="inventory-list">' +
    (rows.length ? rows.map(r => '<tr><td><strong>' + h(r.product.name) + '</strong><small>' + h(r.product.sku) +
    '</small></td><td>' + h(r.branch.name) + '</td><td>' + h(r.quantityOnHand) + '</td><td>' + h(r.quantityReserved) +
    '</td><td><strong>' + h(r.quantityAvailable) + '</strong></td><td>' + h(r.reorderLevel) +
    '</td><td>' + statusBadge(r.quantityAvailable<=r.reorderLevel?"LOW":"HEALTHY") + '</td><td>' +
    (allowedEdit()?button("threshold","Set threshold","outline",'data-product="'+h(r.productId)+'" data-branch="'+h(r.branchId)+'" data-reorder="'+h(r.reorderLevel)+'"'):"") +
    '</td></tr>').join("") : empty("No stock recorded yet. Add a product and receive its first delivery.",8)) +
    '</tbody></table></div></div></div>';
  $("#main [data-action=stock-in]").onclick = () => stockDialog("stock-in");
  $("#main [data-action=stock-out]").onclick = () => stockDialog("stock-out");
  if (allowedEdit()) $("#main [data-action=adjust]").onclick = () => stockDialog("adjustments");
  $("#inventory-search").oninput = () => {
    const q=$("#inventory-search").value.toLowerCase();
    $$("#inventory-list tr").forEach(tr=>tr.style.display=tr.textContent.toLowerCase().includes(q)?"":"none");
  };
  $$("[data-action=threshold]").forEach(b => b.onclick = () => {
    showDialog("Reorder alert threshold", "All shop users will see an alert once the available quantity reaches this number.",
      field("reorderLevel","Notify at this quantity","number",b.dataset.reorder,'min="0" step="1" required'),
      async d=>{
        await api("/admin/inventory/reorder-level",{method:"POST",body:json({
          productId:b.dataset.product,branchId:b.dataset.branch,reorderLevel:Number(d.reorderLevel),
        })});
        toast("Reorder threshold updated");await syncAlerts();await renderInventory();
      });
  });
}
async function stockDialog(kind) {
  if(!state.products.length)await allProducts();
  if(!state.products.length || !state.branches.length) return toast("Create a product and a shop branch first.");
  const isAdjustment=kind==="adjustments";
  showDialog(isAdjustment?"Stock adjustment":kind==="stock-in"?"Stock delivery":"Stock-out",
    isAdjustment?"Positive adds stock; negative removes stock. A reason is required.":"Every stock movement is recorded with your staff identity.",
    selectField("productId","Product",productOptions()) +
    selectField("branchId","Branch",branchOptions(),state.user.branchId||state.branches[0].id) +
    field(isAdjustment?"quantityChange":"quantity",isAdjustment?"Quantity change (e.g. -2)":"Number of bottles","number",isAdjustment?"-1":"1",
      isAdjustment?'required step="1"':'required min="1" step="1"') +
    field("note",isAdjustment?"Reason for adjustment":"Note (optional)","text","",isAdjustment?'required minlength="3"':""),
    async d=>{
      const payload={productId:d.productId,branchId:d.branchId,note:d.note?.trim()||undefined,
        ...(isAdjustment?{quantityChange:Number(d.quantityChange)}:{quantity:Number(d.quantity)})};
      await api("/admin/inventory/"+kind,{method:"POST",body:json(payload)});
      toast("Stock movement saved and logged.");await syncAlerts();await renderInventory();
    },"Save stock movement");
}
async function renderAlerts() {
  const history=await api("/admin/alerts?history=true");
  const active=state.alerts;
  $("#main").innerHTML=pageHeader("Stock alerts","Every cashier and owner sees low-stock warnings on the shop network.",
    button("refresh-alerts","Refresh","outline")) +
    '<div class="panel pad"><div class="section-title"><h2>Currently low (' + active.length + ')</h2><span class="badge warn">Available ≤ reorder level</span></div>' +
    (active.length ? active.map(a => '<div class="alert-item"><div><strong>' + h(a.product.name) + '</strong><small>' + h(a.product.sku) +
      ' · ' + h(a.branch.name) + ' · Alert created ' + dateTime(a.createdAt) + '</small></div><div style="text-align:right"><strong>' +
      h(a.quantityAvailable) + ' left</strong><small>Threshold ' + h(a.reorderLevel) + '</small></div></div>').join("") :
      '<p class="placeholder-message">No active low-stock alerts.</p>') +
    '</div><div class="panel pad" style="margin-top:18px"><h2>Alert history</h2><div class="scroll"><table><thead><tr><th>Product</th><th>Shop</th><th>Raised</th><th>Resolved</th><th>Status</th></tr></thead><tbody>' +
    (history.length ? history.map(a => '<tr><td>' + h(a.product.name) + '<small>' + h(a.product.sku) +
      '</small></td><td>' + h(a.branch.name) + '</td><td>' + dateTime(a.createdAt) +
      '</td><td>' + dateTime(a.resolvedAt) + '</td><td>' + statusBadge(a.isActive?"LOW":"RESOLVED") + '</td></tr>').join("") :
      empty("No alert history yet.",5)) + '</tbody></table></div></div>';
  $("#main [data-action=refresh-alerts]").onclick=async()=>{await syncAlerts();renderAlerts();};
}
async function renderReports() {
  if (!isOwner()) { toast("Sales reports are restricted to the owner."); await renderOverview(); return; }
  const period=state.reportPeriod, date=state.reportDate;
  const report=await api("/admin/reports/sales?period="+encodeURIComponent(period)+"&date="+encodeURIComponent(date));
  state.lastReport=report;
  const t=report.totals;
  $("#main").innerHTML=pageHeader("Sales reports","Local sales insights, cashier performance and discounts. Dates use Lagos time.",
    button("export-report","Export CSV")+button("print-report","Print report","primary")) +
    '<div class="panel pad" style="margin-bottom:18px"><div class="toolbar-sm">' +
    '<label class="field">Period<select id="report-period"><option value="daily"' + (period==="daily"?" selected":"") + '>Daily</option><option value="weekly"' +
    (period==="weekly"?" selected":"") + '>Weekly</option><option value="monthly"' + (period==="monthly"?" selected":"") + '>Monthly</option></select></label>' +
    '<label class="field">Choose date<input id="report-date" type="date" value="' + h(date) + '"></label>' +
    '<span class="muted small">Reporting range: ' + h(report.fromDate) + ' to ' + h(report.toDateExclusive) + ' (exclusive)</span></div></div>' +
    '<div class="report-grid">' + stat("Net sales",money(t.netSales)) + stat("Paid orders",t.paidOrders) +
    stat("Units sold",t.unitsSold) + stat("Discounts granted",money(t.discounts)) + '</div>' +
    '<div class="two-col" style="margin-top:18px"><section class="panel pad"><h2>Cashier sales</h2><div class="scroll"><table><thead><tr><th>Cashier</th><th>Orders</th><th>Sales</th><th>Discounts</th></tr></thead><tbody>' +
    (report.byCashier.length ? report.byCashier.map(c => '<tr><td>' + h(c.name) + '</td><td>' + c.orders +
      '</td><td>' + money(c.revenue) + '</td><td>' + money(c.discounts) + '</td></tr>').join("") : empty("No paid orders in this period.",4)) +
    '</tbody></table></div></section><section class="panel pad"><h2>Payment methods</h2><div class="scroll"><table><thead><tr><th>Method</th><th>Paid total</th></tr></thead><tbody>' +
    (report.byPaymentMethod.length ? report.byPaymentMethod.map(p => '<tr><td>' + h(p.method.replaceAll("_"," ")) +
      '</td><td>' + money(p.amount) + '</td></tr>').join("") : empty("No payments in this period.",2)) +
    '</tbody></table></div><p class="hint">Gross sales: ' + money(t.grossSales) + ' · Pending orders created this period: ' + h(t.pendingOrders) +
    ' · Average order: ' + money(t.averageOrderValue) + '</p></section></div>' +
    '<section class="panel pad" style="margin-top:18px"><h2>Best-selling products</h2><div class="scroll"><table><thead><tr><th>Product</th><th>Units</th><th>Revenue before order-wide discounts</th></tr></thead><tbody>' +
    (report.topProducts.length ? report.topProducts.map(p => '<tr><td>' + h(p.name) + '<small>' + h(p.sku) + '</small></td><td>' +
      p.units + '</td><td>' + money(p.revenue) + '</td></tr>').join("") : empty("No products sold in this period.",3)) +
    '</tbody></table></div></section>';
  $("#report-period").onchange=()=>{state.reportPeriod=$("#report-period").value;renderReports();};
  $("#report-date").onchange=()=>{state.reportDate=$("#report-date").value||today();renderReports();};
  $("#main [data-action=print-report]").onclick=()=>window.print();
  $("#main [data-action=export-report]").onclick=exportReport;
}
function exportReport(){
  const r=state.lastReport;if(!r)return;
  const rows=[
    [(state.settings?.shopName || "Business") + " — " + r.period + " sales report"],
    ["Range",r.fromDate,r.toDateExclusive],
    ["Gross sales",r.totals.grossSales],
    ["Discounts",r.totals.discounts],
    ["Net sales",r.totals.netSales],
    ["Paid orders",r.totals.paidOrders],
    ["Units sold",r.totals.unitsSold],
    [],
    ["Cashier","Orders","Revenue","Discounts"],
    ...r.byCashier.map(x=>[x.name,x.orders,x.revenue,x.discounts]),
    [],
    ["Product","SKU","Units","Revenue"],
    ...r.topProducts.map(x=>[x.name,x.sku,x.units,x.revenue]),
  ];
  const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\r\n");
  const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});const link=document.createElement("a");
  const url=URL.createObjectURL(blob);link.href=url;link.download="house-of-scent-sales-"+r.period+"-"+r.fromDate+".csv";
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),500);
}
async function renderStaff() {
  if (!allowedEdit()) { await renderOverview(); return; }
  const users=await api("/admin/users");
  $("#main").innerHTML=pageHeader("Staff","Manage individual accounts. Every stock movement and sale is attributed to a user.",
    globalAdmin()?button("add-staff","Add staff","primary"):"") +
    '<div class="panel"><div class="scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Branch</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
    (users.length?users.map(u=>'<tr><td><strong>'+h(u.name)+'</strong></td><td>'+h(u.email)+'</td><td>'+
    statusBadge(u.role)+'</td><td>'+h(state.branches.find(b=>b.id===u.branchId)?.name||"All branches")+'</td><td>'+
    statusBadge(u.isActive?"ACTIVE":"INACTIVE")+'</td><td>' + (globalAdmin() && u.role!=="OWNER" && !(state.user.role==="ADMIN"&&u.role==="ADMIN") ? button("edit-staff","Manage","outline",'data-id="'+h(u.id)+'"') : "") + '</td></tr>').join(""):empty("No staff accounts found.",6))+'</tbody></table></div></div>';
  if(globalAdmin())$$("[data-action=edit-staff]").forEach(b=>b.onclick=()=>{
    const u=users.find(x=>x.id===b.dataset.id); if(!u)return;
    const roles=state.user.role==="OWNER"?["ADMIN","MANAGER","STAFF"]:["MANAGER","STAFF"];
    showDialog("Manage staff · "+u.name,"Change access, disable an account or reset a temporary password.",
      field("name","Full name","text",u.name,"required")+
      selectField("role","Role",roles.map(x=>({value:x,label:x})),u.role)+
      selectField("branchId","Assigned branch",[{value:"",label:"Keep existing / no branch"},...branchOptions()],u.branchId||"")+
      selectField("isActive","Account status",[{value:"true",label:"Active"},{value:"false",label:"Disabled"}],String(u.isActive))+
      field("password","New password (leave blank to keep current)","password","","minlength='12'"),
      async d=>{
        await api("/admin/users/"+encodeURIComponent(u.id),{method:"PATCH",body:json({
          name:d.name.trim(),role:d.role,isActive:d.isActive==="true",
          ...(d.branchId?{branchId:d.branchId}:{}),
          ...(d.password?{password:d.password}:{}),
        })});
        toast("Staff permissions updated.");await renderStaff();
      },"Save staff changes");
  });
  if(globalAdmin())$("#main [data-action=add-staff]").onclick=()=>{
    const roles=state.user.role==="OWNER"?["ADMIN","MANAGER","STAFF"]:["MANAGER","STAFF"];
    showDialog("Add staff account","Staff must have their own account. Managers and cashiers need a branch.",
      field("name","Full name","text","","required") +
      field("email","Email","email","","required") +
      field("password","Temporary password (min 10 characters)","password","","required minlength='10'") +
      selectField("role","Role",roles.map(x=>({value:x,label:x}))) +
      selectField("branchId","Assigned branch",[{value:"",label:"All branches (admin only)"},...branchOptions()]),
      async d=>{
        await api("/admin/users",{method:"POST",body:json({
          name:d.name,email:d.email,password:d.password,role:d.role,branchId:d.branchId||undefined,
        })});
        toast("Staff account created.");await renderStaff();
      },"Create staff account");
  };
}
function colorSettingField(name, label, value, description) {
  return '<label class="field color-setting"><span>' + h(label) + '</span><div class="color-input-row">' +
    '<input class="color-picker" type="color" name="' + h(name) + '" value="' + h(value) + '" aria-label="' + h(label) + '">' +
    '<input class="color-hex" type="text" data-color-hex="' + h(name) + '" value="' + h(value) +
    '" maxlength="7" pattern="#[0-9A-Fa-f]{6}" aria-label="' + h(label) + ' HEX value" required></div>' +
    '<small>' + h(description) + '</small></label>';
}
async function renderSettings() {
  if (!allowedEdit()) { await renderOverview(); return; }
  const s = state.settings = await api("/admin/settings");
  applyBranding(s);
  const canEdit = globalAdmin();
  const logo = safeBusinessLogo(s.logoUrl);
  const primary = normalizeBrandColor(s.primaryColor, DEFAULT_BRANDING.primaryColor);
  const secondary = normalizeBrandColor(s.secondaryColor, DEFAULT_BRANDING.secondaryColor);
  const accent = normalizeBrandColor(s.accentColor, DEFAULT_BRANDING.accentColor);
  const businessName = s.shopName || DEFAULT_BRANDING.shopName;
  $("#main").innerHTML = pageHeader("Business settings",
    "Make this installation your own. Your business identity, logo and colours update the whole application and future receipts.") +
    '<form id="settings-form" class="branding-settings">' +
      '<div class="branding-settings-grid">' +
        '<section class="panel pad"><div class="section-title"><h2>Business identity & receipts</h2><span class="badge">Business profile</span></div>' +
          '<p class="muted small">These details appear across the application and on receipts created after you save.</p>' +
          '<div class="form-grid">' +
            field("shopName", "Business / website name", "text", businessName, 'required minlength="2" maxlength="120"') +
            field("phone", "Business telephone", "text", s.phone || "", 'maxlength="120" placeholder="Separate numbers with commas"') +
            field("address", "Full business address", "text", s.address || "", 'maxlength="300"') +
            field("city", "Location / city", "text", s.city || "", 'maxlength="80"') +
            field("footerText", "Receipt footer message", "text", s.footerText || "", 'maxlength="240"') +
            '<label class="field wide">Business logo (PNG, JPEG or WebP, maximum 500 KB)' +
              '<input id="logo-file" type="file" accept="image/png,image/jpeg,image/webp" ' + (canEdit ? "" : "disabled") + '>' +
              '<small>Use a transparent PNG for the cleanest result. The same logo is used in the sidebar, sign-in screen, browser icon and receipts.</small></label>' +
          '</div>' +
          '<div class="logo-actions"><img id="settings-logo-preview" class="logo-preview" src="' + h(logo) + '" alt="' + h(businessName) + ' logo">' +
            '<button class="btn outline small-btn" id="reset-logo" type="button" ' + (canEdit ? "" : "disabled") + '>Use generic logo</button></div>' +
        '</section>' +
        '<section class="panel pad"><div class="section-title"><h2>Website appearance</h2><span class="badge">Live preview</span></div>' +
          '<p class="muted small">Choose your brand colours. The sidebar, buttons, active navigation and highlights will use these colours. Text contrast is adjusted automatically.</p>' +
          '<div class="form-grid">' +
            colorSettingField("primaryColor", "Primary colour", primary, "Main navigation and brand surfaces.") +
            colorSettingField("secondaryColor", "Secondary colour", secondary, "Buttons and supporting actions.") +
            colorSettingField("accentColor", "Accent colour", accent, "Active navigation and important highlights.") +
          '</div>' +
          '<div class="branding-preview-wrap"><div class="section-title"><h3>Application preview</h3><span class="muted small" id="preview-browser-title">' + h(businessName) + ' · Inventory</span></div>' +
            '<div class="branding-preview" id="branding-preview" style="--preview-primary:' + h(primary) + ';--preview-secondary:' + h(secondary) + ';--preview-accent:' + h(accent) +
              ';--preview-on-primary:' + contrastText(primary) + ';--preview-on-secondary:' + contrastText(secondary) +
              ';--preview-on-accent:' + contrastText(accent) + '">' +
              '<aside class="branding-preview-sidebar"><img id="preview-logo" src="' + h(logo) + '" alt=""><strong id="preview-business-name">' + h(businessName) + '</strong>' +
                '<span class="preview-nav-active">Overview</span><span>Inventory</span><span>Products</span></aside>' +
              '<div class="branding-preview-main"><div class="branding-preview-top"><span id="preview-top-name">' + h(businessName) + '</span><span>Staff</span></div>' +
                '<div class="branding-preview-content"><small>OVERVIEW</small><strong>Welcome back</strong><p>Your business at a glance</p>' +
                  '<button type="button" class="preview-primary-button">New sale</button><span class="preview-accent-dot"></span></div></div>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>' +
      '<section class="panel pad receipt-brand-preview-panel"><div class="section-title"><h2>Receipt preview</h2><span class="muted small">Updates as you edit</span></div>' +
        '<div class="receipt-brand-preview" id="receipt-brand-preview"><img id="receipt-logo-preview" src="' + h(logo) + '" alt="">' +
          '<strong id="receipt-name-preview">' + h(businessName) + '</strong>' +
          '<span id="receipt-address-preview">' + h([s.address, s.city, s.phone].filter(Boolean).join(" · ")) + '</span>' +
          '<table class="receipt-preview-table"><thead><tr><th>Product</th><th>Description</th><th>Qty</th><th>Rate</th><th>Discount</th><th>Amount</th></tr></thead><tbody><tr><td>SKU</td><td>Product name</td><td>1</td><td>₦0</td><td>₦0</td><td>₦0</td></tr></tbody></table>' +
          '<span id="receipt-footer-preview">' + h(s.footerText || "Thank you for your purchase.") + '</span></div>' +
      '</section>' +
      (canEdit ? '<div class="form-actions"><button class="btn outline" id="reset-brand-colors" type="button">Restore default colours</button><button class="btn primary" type="submit">Save business settings</button></div>' :
        '<p class="hint">Only the owner or an administrator can change business identity and appearance. You can preview the current branding here.</p>') +
    '</form>';
  const form = $("#settings-form");
  if (!canEdit) {
    form.querySelectorAll("input,textarea,select,button").forEach(control => { control.disabled = true; });
    return;
  }

  let logoOverride;
  const preview = $("#branding-preview");
  const updateLogoPreview = value => {
    const safe = safeBusinessLogo(value);
    $("#settings-logo-preview").src = safe;
    $("#preview-logo").src = safe;
    $("#receipt-logo-preview").src = safe;
  };
  const updateReceiptPreview = () => {
    const name = form.elements.shopName.value.trim() || DEFAULT_BRANDING.shopName;
    const address = [form.elements.address.value.trim(), form.elements.city.value.trim(), form.elements.phone.value.trim()].filter(Boolean).join(" · ");
    $("#receipt-name-preview").textContent = name;
    $("#receipt-address-preview").textContent = address;
    $("#receipt-footer-preview").textContent = form.elements.footerText.value.trim() || "Thank you for your purchase.";
    $("#preview-business-name").textContent = name;
    $("#preview-top-name").textContent = name;
    $("#preview-browser-title").textContent = name + " · Inventory";
  };
  ["shopName", "address", "city", "phone", "footerText"].forEach(name => {
    form.elements[name].addEventListener("input", updateReceiptPreview);
  });
  ["primaryColor", "secondaryColor", "accentColor"].forEach(name => {
    const picker = form.elements[name];
    const hex = form.querySelector('[data-color-hex="' + name + '"]');
    picker.addEventListener("input", () => {
      hex.value = picker.value.toUpperCase();
      const previewName = name.replace("Color", "");
      preview.style.setProperty("--preview-" + previewName, picker.value);
      preview.style.setProperty("--preview-on-" + previewName, contrastText(picker.value));
    });
    hex.addEventListener("input", () => {
      if (/^#[0-9a-f]{6}$/i.test(hex.value)) {
        picker.value = hex.value;
        const previewName = name.replace("Color", "");
        preview.style.setProperty("--preview-" + previewName, hex.value);
        preview.style.setProperty("--preview-on-" + previewName, contrastText(hex.value));
      }
    });
  });
  $("#logo-file").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 500000) {
      event.target.value = "";
      return toast("Use a PNG, JPEG or WebP logo smaller than 500 KB.");
    }
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(Error("Could not load logo"));
        reader.readAsDataURL(file);
      });
      logoOverride = dataUrl;
      updateLogoPreview(dataUrl);
    } catch (error) { toast(error.message); }
  });
  $("#reset-logo").onclick = () => {
    logoOverride = DEFAULT_BRANDING.logoUrl;
    $("#logo-file").value = "";
    updateLogoPreview(DEFAULT_BRANDING.logoUrl);
  };
  $("#reset-brand-colors").onclick = () => {
    form.elements.primaryColor.value = DEFAULT_BRANDING.primaryColor;
    form.elements.secondaryColor.value = DEFAULT_BRANDING.secondaryColor;
    form.elements.accentColor.value = DEFAULT_BRANDING.accentColor;
    form.querySelectorAll("[data-color-hex]").forEach(input => {
      const name = input.dataset.colorHex;
      input.value = DEFAULT_BRANDING[name];
    });
    preview.style.setProperty("--preview-primary", DEFAULT_BRANDING.primaryColor);
    preview.style.setProperty("--preview-secondary", DEFAULT_BRANDING.secondaryColor);
    preview.style.setProperty("--preview-accent", DEFAULT_BRANDING.accentColor);
    preview.style.setProperty("--preview-on-primary", contrastText(DEFAULT_BRANDING.primaryColor));
    preview.style.setProperty("--preview-on-secondary", contrastText(DEFAULT_BRANDING.secondaryColor));
    preview.style.setProperty("--preview-on-accent", contrastText(DEFAULT_BRANDING.accentColor));
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    const body = Object.fromEntries(new FormData(form).entries());
    for (const name of ["primaryColor", "secondaryColor", "accentColor"]) {
      if (!/^#[0-9a-f]{6}$/i.test(body[name] || "")) {
        return toast("Enter a valid six-digit HEX value for every brand colour.");
      }
    }
    if (logoOverride !== undefined) body.logoUrl = logoOverride;
    submit.disabled = true;
    try {
      state.settings = await api("/admin/settings", { method: "PATCH", body: json({
        shopName: body.shopName.trim(),
        phone: body.phone.trim(),
        city: body.city.trim(),
        address: body.address.trim(),
        footerText: body.footerText.trim(),
        primaryColor: body.primaryColor,
        secondaryColor: body.secondaryColor,
        accentColor: body.accentColor,
        ...(body.logoUrl ? { logoUrl: body.logoUrl } : {}),
      }) });
      applyBranding(state.settings);
      toast("Business branding saved. The application and future receipts now use your settings.");
      await renderSettings();
    } catch (error) {
      toast(error.message);
    } finally {
      submit.disabled = false;
    }
  };
}
setInterval(async()=>{
  if(!state.user)return;
  const before=state.alerts.length;
  await syncAlerts();
  if(state.page==="alerts"&&before!==state.alerts.length)await renderAlerts();
},15000);

// Branding is shared across the shop LAN. Refresh it so other open cashier
// browsers pick up an owner's saved name, logo and colours without signing out.
setInterval(async()=>{
  try {
    const since = state.settings?.updatedAt;
    const path = since ? "/public/branding?since=" + encodeURIComponent(since) : "/public/branding";
    const latest = await api(path);
    if (latest.unchanged) return;
    const keys = ["shopName", "logoUrl", "primaryColor", "secondaryColor", "accentColor"];
    const changed = keys.some(key => latest[key] !== state.settings?.[key]);
    state.settings = { ...(state.settings || {}), ...latest };
    if (changed) applyBranding(state.settings);
  } catch (_) { /* Keep the last applied branding during a temporary network issue. */ }
},30000);
initializeApplication();


async function renderActivity(){
  const res=await api("/admin/inventory/movements?limit=100");
  const history=res.data;
  $("#main").innerHTML='<div class="bounded-list-page">'+pageHeader("Activity log",
    "Every stock movement is attributed to a staff member, with a time, quantity and reason.",
    button("refresh-activity","Refresh","outline"))+
    '<div class="panel bounded-list-panel"><div class="toolbar"><input id="activity-search" type="search" placeholder="Search cashier, product or movement...">' +
    '<span class="muted small">Showing '+history.length+' of '+res.pagination.total+' movements</span></div>'+
    '<div class="scroll bounded-list-scroll activity-scroll"><table><thead><tr><th>Time</th><th>Performed by</th><th>Product</th><th>Location</th><th>Action</th><th>Change</th><th>Balance after</th><th>Note</th></tr></thead><tbody id="activity-table">'+
    (history.length?history.map(x=>'<tr><td class="nowrap">'+dateTime(x.createdAt)+'</td><td>'+
      h(x.createdBy?.name||"System")+'</td><td><strong>'+h(x.product.name)+'</strong><small>'+h(x.product.sku)+
      '</small></td><td>'+h(x.branch.name)+'</td><td>'+statusBadge(x.type)+'</td><td>'+
      (x.quantityChange>0?"+":"")+h(x.quantityChange)+'<small>Reserved '+(x.quantityReservedChange>0?"+":"")+h(x.quantityReservedChange)+
      '</small></td><td>'+h(x.quantityOnHandAfter)+'</td><td>'+h(x.note||"—")+'</td></tr>').join("") :
      empty("No recorded stock changes yet.",8))+'</tbody></table></div></div></div>';
  $("#activity-search").oninput=()=>{
    const q=$("#activity-search").value.toLowerCase();
    $$("#activity-table tr").forEach(r=>r.style.display=r.textContent.toLowerCase().includes(q)?"":"none");
  };
  $("#main [data-action=refresh-activity]").onclick=renderActivity;
}


async function renderBranches() {
  const branches = await api("/admin/branches");
  state.branches = branches.filter(b => b.isActive);
  $("#main").innerHTML = pageHeader("Shop locations", "Configure the main shop and its stock location.",
    globalAdmin()?button("add-branch","Add shop location","primary"):"") +
    '<section class="panel"><div class="scroll"><table><thead><tr><th>Shop</th><th>Code</th><th>Address</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
    (branches.length ? branches.map(b=>'<tr><td><strong>'+h(b.name)+'</strong></td><td>'+h(b.code)+'</td><td>'+h(b.address||"—")+'</td><td>'+statusBadge(b.isActive?"ACTIVE":"INACTIVE")+'</td><td>'+(globalAdmin()?button("edit-branch","Edit","outline",'data-id="'+h(b.id)+'"'):"")+'</td></tr>').join("") : empty("No shop locations. Create one to begin.",5)) +
    '</tbody></table></div></section>';
  if (globalAdmin()) {
    $("#main [data-action=add-branch]").onclick = () => branchDialog();
    $$("[data-action=edit-branch]").forEach(btn=>btn.onclick=()=>branchDialog(branches.find(b=>b.id===btn.dataset.id)));
  }
}
function branchDialog(existing) {
  const b=existing||{};
  showDialog(existing?"Edit shop location":"Create shop location",
    "Cashiers can access stock from the branch assigned to their account.",
    field("name","Shop location name","text",b.name||"Main Shop",'required minlength="2"') +
    field("code","Short unique code","text",b.code||"MAIN",'required minlength="2"') +
    field("address","Shop address","text",b.address||"") +
    (existing?selectField("isActive","Status",[{value:"true",label:"Active"},{value:"false",label:"Inactive"}],String(b.isActive)):""),
    async values => {
      await api(existing?"/admin/branches/"+encodeURIComponent(existing.id):"/admin/branches",{
        method:existing?"PATCH":"POST",
        body:json({ name:values.name.trim(), code:values.code.trim(),
          address:values.address?.trim() || undefined,
          ...(existing?{isActive:values.isActive==="true"}:{}) }),
      });
      toast(existing?"Shop updated":"Shop location created.");
      await renderBranches();
    }, existing?"Save changes":"Create shop");
}
