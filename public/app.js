"use strict";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const h = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const money = (value) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(value || 0));
const dateTime = (value) => value ? new Date(value).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }) : "—";
const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);
const state = {
  token: sessionStorage.getItem("hos_token"), user: null, branches: [], products: [],
  settings: null, alerts: [], cart: [], orderDraft: {}, page: "overview",
  orderStatus: "PENDING_PAYMENT", reportPeriod: "daily", reportDate: today(), lastReport: null,
};
const titles = { overview: "Overview", checkout: "New sale", orders: "Orders", products: "Products",
  inventory: "Inventory", alerts: "Stock alerts", reports: "Sales reports", staff: "Staff", settings: "Business settings" };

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
    throw new Error(Array.isArray(result.message) ? result.message.join("; ") : result.message || "Request failed (" + response.status + ")");
  }
  return result;
}
const json = (value) => JSON.stringify(value);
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
function pageHeader(title, description, actions = "") {
  return '<header class="page-header"><div><span class="eyebrow">HOUSE OF SCENT</span><h1>' + h(title) +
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
    const [branches, settings] = await Promise.all([api("/admin/branches"), api("/admin/settings")]);
    state.branches = branches.filter(b => b.isActive);
    state.settings = settings;
    $("#login-screen").classList.add("hidden");
    $("#app").classList.remove("hidden");
    $("#user-name").textContent = state.user.name;
    $("#user-role").textContent = state.user.role;
    $("#brand-logo").src = state.settings.logoUrl || "/assets/hos-placeholder.svg";
    await syncAlerts();
    await render();
  } catch (error) {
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
      case "checkout": await renderCheckout(); break;
      case "orders": await renderOrders(); break;
      case "products": await renderProducts(); break;
      case "inventory": await renderInventory(); break;
      case "alerts": await renderAlerts(); break;
      case "reports": await renderReports(); break;
      case "staff": await renderStaff(); break;
      case "settings": await renderSettings(); break;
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
  const [dashboard, pending] = await Promise.all([api("/admin/dashboard/summary"), api("/admin/orders?status=PENDING_PAYMENT&limit=1")]);
  $("#pending-badge").textContent = pending.pagination.total || "";
  const low = state.alerts.slice(0, 6);
  $("#main").innerHTML = pageHeader("Good day, " + state.user.name.split(" ")[0] + ".", "Your shop at a glance. Stock, pending payments and sales update here.",
    button("new-sale", "New sale", "primary")) +
    '<div class="stats-grid">' +
    stat("Available product types", dashboard.products.active) +
    stat("Units on hand", dashboard.inventory.stockUnits) +
    stat("Low stock", dashboard.inventory.lowStockItems) +
    stat("Stock valuation", money(dashboard.inventory.stockValueAtCost)) +
    '</div><div class="two-col"><section class="panel pad"><div class="section-title"><h2>Low-stock watchlist</h2><button class="btn ghost small-btn" data-action="show-alerts">All alerts →</button></div>' +
    (low.length ? low.map(a => '<div class="alert-item"><div><strong>' + h(a.product.name) + '</strong><small>' + h(a.branch.name) + ' · ' + h(a.product.sku) +
    '</small></div><strong>' + h(a.quantityAvailable) + ' left</strong></div>').join("") :
    '<div class="placeholder-message">All tracked inventory is above its reorder threshold.</div>') +
    '</section><section class="panel pad"><h2>Orders and payments</h2>' +
    '<div class="total-row"><span>Pending customer payments</span><strong>' + h(pending.pagination.total) + '</strong></div>' +
    '<div class="total-row"><span>Recorded paid / fulfilled orders</span><strong>' + h(dashboard.orders.paidOrFulfilled) + '</strong></div>' +
    '<div class="total-row"><span>Confirmed payments (all time)</span><strong>' + money(dashboard.sales.confirmedPayments) + '</strong></div>' +
    '<p class="hint">Cash and manually verified bank transfers can be recorded without internet. Card terminal authorisation still depends on your terminal.</p></section></div>';
  $("#main [data-action=new-sale]").onclick = () => navigate("checkout");
  $("#main [data-action=show-alerts]").onclick = () => navigate("alerts");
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
  if (!state.branches.length) {
    $("#main").innerHTML = pageHeader("New sale", "Create your first shop branch before taking orders.") +
      '<section class="panel pad"><p>No active shop branch is available. Ask the owner to create one.</p></section>';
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
    field("customerPhone", "Phone (optional)", "tel", draft.customerPhone || "", 'id="client-phone"') +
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
  const response = await api("/admin/orders?limit=100&status=" + encodeURIComponent(state.orderStatus));
  const orders = response.data;
  $("#pending-badge").textContent = state.orderStatus === "PENDING_PAYMENT" ? response.pagination.total || "" : $("#pending-badge").textContent;
  $("#main").innerHTML = pageHeader("Orders", "Unpaid orders reserve stock; paid orders have printable receipts.",
    button("new-order","New sale","primary")) +
    '<div class="panel"><div class="toolbar"><button type="button" class="btn ' + (state.orderStatus==="PENDING_PAYMENT"?"primary":"outline") + '" data-status="PENDING_PAYMENT">Pending payment</button>' +
    '<button type="button" class="btn ' + (state.orderStatus==="PAID"?"primary":"outline") + '" data-status="PAID">Paid</button>' +
    '<button type="button" class="btn ' + (state.orderStatus==="CANCELLED"?"primary":"outline") + '" data-status="CANCELLED">Cancelled</button>' +
    '<span class="muted small">' + response.pagination.total + ' orders</span></div><div class="scroll"><table><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Cashier</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
    (orders.length ? orders.map(o => '<tr><td><strong>' + h(o.orderNumber) + '</strong><small>' + dateTime(o.createdAt) + '</small></td><td>' +
      h(o.customer?.fullName || "Walk-in") + '</td><td>' + h(o.items.reduce((s,i)=>s+i.quantity,0)) + ' units</td><td><strong>' +
      money(o.total) + '</strong><small>' + (Number(o.discount) > 0 ? "Discount " + money(o.discount) : "Regular pricing") + '</small></td><td>' +
      h(o.createdBy?.name || "Unknown") + '</td><td>' + statusBadge(o.status) + '</td><td><div class="table-actions">' +
      (o.status==="PENDING_PAYMENT" ? button("pay","Mark paid","primary",'data-id="'+h(o.id)+'"') +
        button("cancel-order","Cancel","outline",'data-id="'+h(o.id)+'"') :
        o.receiptNumber ? button("print","Print receipt","outline",'data-id="'+h(o.id)+'"') : "") +
      button("details","Details","outline",'data-id="'+h(o.id)+'"') +
      '</div></td></tr>').join("") : empty("No " + state.orderStatus.toLowerCase().replaceAll("_"," ") + " orders yet.",7)) +
    '</tbody></table></div></div>';
  $$("[data-status]").forEach(b => b.onclick = () => {state.orderStatus = b.dataset.status;renderOrders();});
  $("#main [data-action=new-order]").onclick = () => navigate("checkout");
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
  let logo = s.logoUrl || "/assets/hos-placeholder.svg";
  if (logo.startsWith("/assets/")) logo = location.origin + logo;
  if (!logo.startsWith("data:image/") && !logo.startsWith(location.origin + "/assets/")) logo = location.origin + "/assets/hos-placeholder.svg";
  const products = receipt.items.map(i => '<tr><td>' + h(i.productName) + '<small>' + h(i.sku) + '</small><small>' +
    h(i.quantity) + ' × ' + money(i.unitPrice) + '</small></td><td>' + money(i.lineTotal) + '</td></tr>').join("");
  const method = receipt.payments?.find(p => p.status === "CONFIRMED")?.method || "—";
  const markup = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Receipt ' + h(receipt.receiptNumber) +
    '</title><style>@page{size:80mm auto;margin:4mm}*{box-sizing:border-box}body{font:12px/1.45 Arial,sans-serif;width:72mm;margin:0 auto;color:#111}.center{text-align:center}img{max-width:55mm;max-height:22mm;object-fit:contain}h2{font-size:15px;letter-spacing:1px;margin:3px 0}.sub{font-size:10px;color:#555}hr{border:0;border-top:1px dashed #777;margin:11px 0}.row{display:flex;justify-content:space-between;gap:8px;margin:4px 0}table{width:100%;border-collapse:collapse}td{text-align:left;padding:7px 0;vertical-align:top;border-bottom:1px dotted #aaa}td:last-child{text-align:right;white-space:nowrap}small{display:block;color:#555}.total{font-size:16px;font-weight:800}.paid{border:1px solid #333;display:inline-block;padding:3px 13px;font-weight:bold;letter-spacing:2px;margin:10px}.foot{font-size:11px;margin:15px 0}@media screen{body{padding:18px;box-shadow:0 0 12px #ddd;margin:20px auto;background:white}}@media print{body{padding:0;box-shadow:none}}</style></head><body>' +
    '<div class="center"><img src="' + h(logo) + '" alt="House of Scent logo"><h2>' + h(s.shopName || "House of Scent") +
    '</h2><div class="sub">' + h(s.address || "") + '</div><div class="sub">' + h(s.city || "") + ' · ' + h(s.phone || "") +
    '</div><div class="paid">PAID</div></div><hr>' +
    '<div class="row"><span>Receipt</span><strong>' + h(receipt.receiptNumber) + '</strong></div>' +
    '<div class="row"><span>Date</span><span>' + h(dateTime(receipt.paidAt)) + '</span></div>' +
    '<div class="row"><span>Order</span><span>' + h(receipt.orderNumber) + '</span></div>' +
    '<div class="row"><span>Cashier</span><span>' + h(receipt.createdBy?.name || "Staff") + '</span></div>' +
    '<div class="row"><span>Payment</span><span>' + h(method.replaceAll("_", " ")) + '</span></div><hr>' +
    '<table><tbody>' + products + '</tbody></table><hr>' +
    '<div class="row"><span>Original subtotal</span><span>' + money(receipt.subtotal) + '</span></div>' +
    '<div class="row"><span>Total discounts</span><span>−' + money(receipt.discount) + '</span></div>' +
    '<div class="row total"><span>TOTAL PAID</span><span>' + money(receipt.total) + '</span></div><hr>' +
    '<p class="center foot">' + h(s.footerText || "Thank you for shopping with us.") + '</p>' +
    '<p class="center sub">House of Scent · Official shop receipt</p>' +
    '<script>window.onload=function(){setTimeout(function(){window.focus();window.print()},500)};<\/script></body></html>';
  popup.document.open();
  popup.document.write(markup);
  popup.document.close();
}
