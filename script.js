/* ==========================================================
   STOCKIFY 360 – Digital Inventory & Sales Management System
   Clean, Modular Vanilla JavaScript with LocalStorage
   ========================================================== */

'use strict';

const STORAGE_KEY = 'stockify360_data_v1';

const CATEGORIES = [
  'Grains & Staples',
  'Dairy & Eggs',
  'Oils & Ghee',
  'Spices & Masala',
  'Beverages',
  'Snacks & Biscuits',
  'Bakery',
  'Fruits & Veggies',
  'Personal Care',
  'Household',
];

const CHART_COLORS = [
  '#059669', '#2563eb', '#d97706', '#7c3aed', '#0d9488',
  '#dc2626', '#4f46e5', '#0891b2', '#ea580c', '#65a30d',
];

const VIEW_META = {
  dashboard: { title: 'Dashboard', subtitle: 'Overview of your store performance and stock health' },
  billing: { title: 'Grocery Billing (POS)', subtitle: 'Add items to cart, apply discount & GST, and print receipts' },
  products: { title: 'Product Management', subtitle: 'Manage your complete grocery catalog, prices, and expiry dates' },
  inventory: { title: 'Smart Inventory', subtitle: 'Track stock movements, alerts, expiry dates, and restock suggestions' },
  sales: { title: 'Sales History', subtitle: 'Review completed bills, daily & monthly revenue, and receipts' },
  customers: { title: 'Customer Details', subtitle: 'View customer accounts and complete purchase histories' },
  reports: { title: 'Reports & Analytics', subtitle: 'Sales trends, profit analysis, inventory value, and best-sellers' },
};

/* ==========================================================
   APP STATE
   ========================================================== */
let state = null;
let cart = []; // [{ productId, qty }]
let posSelectedCategory = 'ALL';
let posPaymentMethod = 'Cash';
let reportPeriod = 'ALL';
let confirmCallback = null;
let activeHistoryCustomerId = null;

/* ==========================================================
   UTILITY HELPERS
   ========================================================== */
const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtMoney(amount, decimals = 2) {
  const num = Number(amount) || 0;
  return '₹' + num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtMoneyShort(amount) {
  const num = Number(amount) || 0;
  return '₹' + Math.round(num).toLocaleString('en-IN');
}

function toDateInput(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(base, days) {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function isSameDay(iso, ref = new Date()) {
  const d = new Date(iso);
  return d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate();
}

function isSameMonth(iso, ref = new Date()) {
  const d = new Date(iso);
  return d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth();
}

function getDaysUntilExpiry(expiryDate) {
  if (!expiryDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(expiryDate + 'T00:00:00');
  if (Number.isNaN(exp.getTime())) return null;
  return Math.round((exp - today) / 86400000);
}

function getLowThreshold() {
  return Number(state?.settings?.lowStockThreshold) || 5;
}

function getStockStatus(product) {
  const threshold = getLowThreshold();
  if (product.quantity <= 0) return { key: 'OUT', label: 'Out of Stock', badge: 'red' };
  if (product.quantity <= threshold) return { key: 'LOW', label: 'Low Stock', badge: 'amber' };
  return { key: 'IN_STOCK', label: 'In Stock', badge: 'green' };
}

function getExpiryStatus(product) {
  const days = getDaysUntilExpiry(product.expiryDate);
  if (days === null) return { key: 'NONE', label: 'No Expiry', badge: 'gray', days: null };
  if (days < 0) return { key: 'EXPIRED', label: 'Expired', badge: 'red', days };
  if (days <= 7) return { key: 'CRITICAL', label: 'Expires Soon', badge: 'red', days };
  if (days <= 30) return { key: 'EXPIRING', label: 'Expiring ≤30d', badge: 'amber', days };
  return { key: 'FRESH', label: 'Fresh', badge: 'green', days };
}

function initials(name) {
  const parts = String(name || 'FM').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || 'S3';
}

/* ==========================================================
   SEED DEMO DATA & LOCAL STORAGE
   ========================================================== */
function buildSeedData() {
  const now = new Date();
  const daysFromNow = (n) => toDateInput(addDays(now, n));
  const isoDaysAgo = (n, hour = 11, min = 20) => {
    const d = addDays(now, -n);
    d.setHours(hour, min, 0, 0);
    return d.toISOString();
  };

  const products = [
    { id: 'PRD-1001', name: 'India Gate Basmati Rice 5kg', category: 'Grains & Staples', unit: 'pack', purchasePrice: 360, sellingPrice: 440, quantity: 18, expiryDate: daysFromNow(240) },
    { id: 'PRD-1002', name: 'Aashirvaad Atta 10kg', category: 'Grains & Staples', unit: 'pack', purchasePrice: 380, sellingPrice: 455, quantity: 14, expiryDate: daysFromNow(120) },
    { id: 'PRD-1003', name: 'Amul Taaza Toned Milk 1L', category: 'Dairy & Eggs', unit: 'pack', purchasePrice: 50, sellingPrice: 58, quantity: 4, expiryDate: daysFromNow(4) },
    { id: 'PRD-1004', name: 'Amul Butter 500g', category: 'Dairy & Eggs', unit: 'pack', purchasePrice: 235, sellingPrice: 275, quantity: 11, expiryDate: daysFromNow(22) },
    { id: 'PRD-1005', name: 'Farm Fresh Brown Eggs (12)', category: 'Dairy & Eggs', unit: 'dozen', purchasePrice: 78, sellingPrice: 98, quantity: 0, expiryDate: daysFromNow(9) },
    { id: 'PRD-1006', name: 'Fortune Sunflower Oil 1L', category: 'Oils & Ghee', unit: 'bottle', purchasePrice: 122, sellingPrice: 149, quantity: 26, expiryDate: daysFromNow(180) },
    { id: 'PRD-1007', name: 'Amul Pure Cow Ghee 500ml', category: 'Oils & Ghee', unit: 'jar', purchasePrice: 280, sellingPrice: 335, quantity: 3, expiryDate: daysFromNow(95) },
    { id: 'PRD-1008', name: 'Everest Turmeric Powder 200g', category: 'Spices & Masala', unit: 'pack', purchasePrice: 52, sellingPrice: 68, quantity: 22, expiryDate: daysFromNow(150) },
    { id: 'PRD-1009', name: 'MDH Garam Masala 100g', category: 'Spices & Masala', unit: 'box', purchasePrice: 68, sellingPrice: 88, quantity: 5, expiryDate: daysFromNow(18) },
    { id: 'PRD-1010', name: 'Tata Tea Gold 500g', category: 'Beverages', unit: 'pack', purchasePrice: 245, sellingPrice: 295, quantity: 16, expiryDate: daysFromNow(210) },
    { id: 'PRD-1011', name: 'Nescafe Classic Coffee 100g', category: 'Beverages', unit: 'jar', purchasePrice: 310, sellingPrice: 365, quantity: 2, expiryDate: daysFromNow(300) },
    { id: 'PRD-1012', name: 'Britannia Good Day 200g', category: 'Snacks & Biscuits', unit: 'pack', purchasePrice: 32, sellingPrice: 45, quantity: 34, expiryDate: daysFromNow(75) },
    { id: 'PRD-1013', name: 'Whole Wheat Bread 400g', category: 'Bakery', unit: 'pack', purchasePrice: 34, sellingPrice: 46, quantity: 3, expiryDate: daysFromNow(-2) },
    { id: 'PRD-1014', name: 'Organic Honey 500g', category: 'Grains & Staples', unit: 'jar', purchasePrice: 190, sellingPrice: 250, quantity: 0, expiryDate: daysFromNow(320) },
    { id: 'PRD-1015', name: 'Dove Cream Soap (Set of 3)', category: 'Personal Care', unit: 'pack', purchasePrice: 145, sellingPrice: 185, quantity: 19, expiryDate: daysFromNow(400) },
    { id: 'PRD-1016', name: 'Surf Excel Detergent 1kg', category: 'Household', unit: 'pack', purchasePrice: 118, sellingPrice: 148, quantity: 15, expiryDate: '' },
  ];

  const customers = [
    { id: 'CUS-1001', name: 'Priya Sharma', phone: '9876543210', notes: 'Flat 302, Green Park Residency', createdAt: isoDaysAgo(18) },
    { id: 'CUS-1002', name: 'Rajesh Verma', phone: '9820456712', notes: 'Sector 14, Near Metro', createdAt: isoDaysAgo(12) },
    { id: 'CUS-1003', name: 'Ananya Nair', phone: '9911223344', notes: 'Rosewood Apartments', createdAt: isoDaysAgo(9) },
    { id: 'CUS-1004', name: 'Vikram Patel', phone: '9765012345', notes: 'Shop 7, Market Road', createdAt: isoDaysAgo(5) },
  ];

  const pById = Object.fromEntries(products.map((p) => [p.id, p]));

  function makeSale(billNo, date, customer, lineDefs, discountPercent, gstPercent, paymentMethod) {
    const items = lineDefs.map(([pid, qty]) => {
      const p = pById[pid];
      return {
        productId: p.id,
        name: p.name,
        category: p.category,
        unit: p.unit,
        qty,
        purchasePrice: p.purchasePrice,
        sellingPrice: p.sellingPrice,
        total: p.sellingPrice * qty,
      };
    });
    const subtotal = items.reduce((s, i) => s + i.total, 0);
    const cogs = items.reduce((s, i) => s + i.purchasePrice * i.qty, 0);
    const discountAmount = +(subtotal * (discountPercent / 100)).toFixed(2);
    const taxable = subtotal - discountAmount;
    const gstAmount = +(taxable * (gstPercent / 100)).toFixed(2);
    const grandTotal = +(taxable + gstAmount).toFixed(2);
    const profit = +(taxable - cogs).toFixed(2);
    return {
      billNo,
      date,
      customerId: customer ? customer.id : 'WALKIN',
      customerName: customer ? customer.name : 'Walk-in Customer',
      customerPhone: customer ? customer.phone : '',
      items,
      subtotal: +subtotal.toFixed(2),
      discountPercent,
      discountAmount,
      gstPercent,
      gstAmount,
      grandTotal,
      profit,
      paymentMethod,
    };
  }

  const sales = [
    makeSale('INV-1001', isoDaysAgo(6, 10, 15), customers[0], [['PRD-1001', 1], ['PRD-1006', 2], ['PRD-1012', 4]], 0, 5, 'UPI'),
    makeSale('INV-1002', isoDaysAgo(5, 16, 40), customers[1], [['PRD-1002', 2], ['PRD-1008', 2], ['PRD-1010', 1]], 5, 5, 'Cash'),
    makeSale('INV-1003', isoDaysAgo(4, 12, 5), customers[2], [['PRD-1004', 2], ['PRD-1011', 1], ['PRD-1015', 2]], 0, 5, 'Card'),
    makeSale('INV-1004', isoDaysAgo(3, 18, 25), null, [['PRD-1006', 3], ['PRD-1012', 5], ['PRD-1016', 1]], 0, 5, 'Cash'),
    makeSale('INV-1005', isoDaysAgo(2, 11, 50), customers[0], [['PRD-1001', 2], ['PRD-1007', 1], ['PRD-1009', 2]], 5, 5, 'UPI'),
    makeSale('INV-1006', isoDaysAgo(1, 19, 10), customers[3], [['PRD-1002', 1], ['PRD-1003', 4], ['PRD-1010', 2]], 0, 5, 'UPI'),
    makeSale('INV-1007', isoDaysAgo(0, 10, 45), customers[2], [['PRD-1004', 1], ['PRD-1006', 2], ['PRD-1012', 3], ['PRD-1015', 1]], 2, 5, 'Card'),
  ];

  const movements = [
    { id: 'MOV-1001', date: isoDaysAgo(8, 9, 0), productId: 'PRD-1001', productName: 'India Gate Basmati Rice 5kg', type: 'IN', qty: 21, prevQty: 0, newQty: 21, note: 'Opening Stock – Supplier Delivery' },
    { id: 'MOV-1002', date: isoDaysAgo(8, 9, 15), productId: 'PRD-1006', productName: 'Fortune Sunflower Oil 1L', type: 'IN', qty: 33, prevQty: 0, newQty: 33, note: 'Opening Stock – Supplier Delivery' },
    { id: 'MOV-1003', date: isoDaysAgo(6, 10, 15), productId: 'PRD-1001', productName: 'India Gate Basmati Rice 5kg', type: 'SALE', qty: 1, prevQty: 21, newQty: 20, note: 'Bill #INV-1001' },
    { id: 'MOV-1004', date: isoDaysAgo(3, 15, 30), productId: 'PRD-1005', productName: 'Farm Fresh Brown Eggs (12)', type: 'OUT', qty: 2, prevQty: 2, newQty: 0, note: 'Damaged / Broken during transport' },
    { id: 'MOV-1005', date: isoDaysAgo(2, 11, 50), productId: 'PRD-1007', productName: 'Amul Pure Cow Ghee 500ml', type: 'SALE', qty: 1, prevQty: 4, newQty: 3, note: 'Bill #INV-1005' },
    { id: 'MOV-1006', date: isoDaysAgo(1, 19, 10), productId: 'PRD-1003', productName: 'Amul Taaza Toned Milk 1L', type: 'SALE', qty: 4, prevQty: 8, newQty: 4, note: 'Bill #INV-1006' },
    { id: 'MOV-1007', date: isoDaysAgo(0, 10, 45), productId: 'PRD-1012', productName: 'Britannia Good Day 200g', type: 'SALE', qty: 3, prevQty: 37, newQty: 34, note: 'Bill #INV-1007' },
  ];

  return {
    settings: {
      storeName: 'FreshMart Grocery',
      storeAddress: '14 Market Square, MG Road, Pune 411001',
      storePhone: '+91 98230 11223',
      gstin: '27AABCF1234K1Z8',
      lowStockThreshold: 5,
      defaultGst: 5,
    },
    counters: {
      productSeq: 1017,
      billSeq: 1008,
      customerSeq: 1005,
      movementSeq: 1008,
    },
    products,
    customers,
    sales,
    movements,
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.sales)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read LocalStorage, loading demo data:', err);
  }
  const seed = buildSeedData();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  return seed;
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    showToast('Storage quota exceeded. Consider exporting data.', 'error');
  }
}

/* ==========================================================
   TOASTS & MODALS
   ========================================================== */
function showToast(message, type = 'success') {
  const wrap = $('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(20px)';
    el.style.transition = 'all 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

function openModal(id) {
  const modal = $(id);
  if (modal) modal.hidden = false;
}

function closeModal(id) {
  const modal = $(id);
  if (modal) modal.hidden = true;
}

function openConfirm(title, message, onConfirm, okLabel = 'Confirm') {
  $('confirmTitle').textContent = title;
  $('confirmMessage').textContent = message;
  $('confirmOkBtn').textContent = okLabel;
  confirmCallback = onConfirm;
  openModal('confirmModal');
}

/* ==========================================================
   NAVIGATION
   ========================================================== */
function switchView(viewName, options = {}) {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('active', v.id === `view-${viewName}`);
  });

  const meta = VIEW_META[viewName] || VIEW_META.dashboard;
  $('pageTitle').textContent = meta.title;
  $('pageSubtitle').textContent = meta.subtitle;

  // Close mobile drawer
  $('sidebar').classList.remove('open');
  $('sidebarOverlay').classList.remove('open');

  // Optional tab routing
  if (viewName === 'inventory' && options.tab) {
    activateSubtab('invTabs', 'inv-tab-', options.tab);
  }
  if (viewName === 'products' && options.statusFilter) {
    $('prodStatusFilter').value = options.statusFilter;
  }

  refreshView(viewName);
}

function activateSubtab(groupId, panelPrefix, tabKey) {
  const group = $(groupId);
  if (!group) return;
  group.querySelectorAll('.subtab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabKey);
  });
  const parent = group.closest('.view') || group.parentElement;
  parent.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `${panelPrefix}${tabKey}`);
  });
}

function refreshAll() {
  applyStoreBrand();
  updateBadgesAndNotifications();
  const activeNav = document.querySelector('.nav-item.active');
  const currentView = activeNav ? activeNav.dataset.view : 'dashboard';
  refreshView(currentView);
}

function refreshView(viewName) {
  updateBadgesAndNotifications();
  switch (viewName) {
    case 'dashboard': renderDashboard(); break;
    case 'products': renderProducts(); break;
    case 'inventory': renderInventory(); break;
    case 'billing': renderBilling(); break;
    case 'sales': renderSales(); break;
    case 'customers': renderCustomers(); break;
    case 'reports': renderReports(); break;
    default: renderDashboard();
  }
}

function applyStoreBrand() {
  const name = state.settings.storeName || 'Stockify 360';
  $('sidebarStoreName').textContent = name;
  $('storeAvatar').textContent = initials(name);
}

function getAllAlerts() {
  const threshold = getLowThreshold();
  const alerts = [];
  state.products.forEach((p) => {
    if (p.quantity <= 0) {
      alerts.push({ kind: 'OUT', severity: 'danger', product: p, text: 'Out of stock (0 left)' });
    } else if (p.quantity <= threshold) {
      alerts.push({ kind: 'LOW', severity: 'warn', product: p, text: `Low stock (${p.quantity} ${p.unit} left)` });
    }
    const exp = getExpiryStatus(p);
    if (exp.key === 'EXPIRED' && p.quantity > 0) {
      alerts.push({ kind: 'EXPIRED', severity: 'danger', product: p, text: `Expired ${Math.abs(exp.days)}d ago (${p.quantity} left)` });
    } else if ((exp.key === 'CRITICAL' || exp.key === 'EXPIRING') && p.quantity > 0) {
      alerts.push({ kind: 'EXPIRING', severity: 'expiry', product: p, text: `Expires in ${exp.days} day${exp.days === 1 ? '' : 's'}` });
    }
  });
  return alerts;
}

function updateBadgesAndNotifications() {
  const alerts = getAllAlerts();
  const navAlert = $('navAlertBadge');
  const notifCount = $('notifCount');
  if (alerts.length > 0) {
    navAlert.textContent = alerts.length;
    navAlert.hidden = false;
    notifCount.textContent = alerts.length > 99 ? '99+' : alerts.length;
    notifCount.hidden = false;
  } else {
    navAlert.hidden = true;
    notifCount.hidden = true;
  }

  const totalCartItems = cart.reduce((s, c) => s + c.qty, 0);
  const navCart = $('navCartBadge');
  if (totalCartItems > 0) {
    navCart.textContent = totalCartItems;
    navCart.hidden = false;
  } else {
    navCart.hidden = true;
  }

  const list = $('notifList');
  if (!alerts.length) {
    list.innerHTML = '<div class="empty-state">All stock levels and expiry dates look healthy!</div>';
  } else {
    list.innerHTML = alerts.slice(0, 12).map((a) => `
      <div class="alert-item ${a.severity}">
        <div>
          <strong>${esc(a.product.name)}</strong>
          <small>${esc(a.text)}</small>
        </div>
        <button class="btn btn-soft btn-sm" data-quick-restock="${esc(a.product.id)}">Manage</button>
      </div>
    `).join('');
  }
}

/* ==========================================================
   STOCK MOVEMENT HELPER
   ========================================================== */
function logMovement(product, type, qty, prevQty, newQty, note) {
  const id = `MOV-${state.counters.movementSeq++}`;
  state.movements.unshift({
    id,
    date: new Date().toISOString(),
    productId: product.id,
    productName: product.name,
    type,
    qty,
    prevQty,
    newQty,
    note,
  });
}

/* ==========================================================
   1. DASHBOARD
   ========================================================== */
function renderDashboard() {
  const products = state.products;
  const sales = state.sales;
  const threshold = getLowThreshold();

  const totalProducts = products.length;
  const categoriesCount = new Set(products.map((p) => p.category)).size;
  const totalQty = products.reduce((s, p) => s + p.quantity, 0);
  const stockCostVal = products.reduce((s, p) => s + p.quantity * p.purchasePrice, 0);
  const lowStock = products.filter((p) => p.quantity > 0 && p.quantity <= threshold);
  const outStock = products.filter((p) => p.quantity <= 0);
  const totalSales = sales.reduce((s, b) => s + b.grandTotal, 0);
  const totalProfit = sales.reduce((s, b) => s + b.profit, 0);
  const todaySales = sales.filter((b) => isSameDay(b.date)).reduce((s, b) => s + b.grandTotal, 0);

  $('kpiTotalProducts').textContent = totalProducts;
  $('kpiCategoriesMeta').textContent = `${categoriesCount} categories tracked`;
  $('kpiTotalQty').textContent = totalQty.toLocaleString('en-IN');
  $('kpiStockValMeta').textContent = `Worth ${fmtMoneyShort(stockCostVal)} at cost`;
  $('kpiLowStock').textContent = lowStock.length;
  $('kpiOutStock').textContent = outStock.length;
  $('kpiTotalSales').textContent = fmtMoneyShort(totalSales);
  $('kpiBillsMeta').textContent = `${sales.length} completed bill${sales.length === 1 ? '' : 's'}`;
  $('kpiTotalProfit').textContent = fmtMoneyShort(totalProfit);
  $('kpiTodayMeta').textContent = `Today: ${fmtMoneyShort(todaySales)}`;

  // Alert banner
  const expiredCount = products.filter((p) => getExpiryStatus(p).key === 'EXPIRED' && p.quantity > 0).length;
  const banner = $('dashboardAlertBanner');
  if (outStock.length || lowStock.length || expiredCount) {
    const parts = [];
    if (outStock.length) parts.push(`${outStock.length} out of stock`);
    if (lowStock.length) parts.push(`${lowStock.length} low stock (≤${threshold})`);
    if (expiredCount) parts.push(`${expiredCount} expired`);
    banner.innerHTML = `
      <div class="alert-banner">
        <div class="alert-banner-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/></svg>
          <div>
            <strong>Action Required: Inventory Alerts Detected</strong>
            <span>Currently ${esc(parts.join(', '))}. Review restock suggestions to prevent lost sales.</span>
          </div>
        </div>
        <button class="btn btn-danger btn-sm" data-goto="inventory">Restock Now</button>
      </div>
    `;
  } else {
    banner.innerHTML = '';
  }

  // Last 7 days bar chart
  const dailyData = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(new Date(), -i);
    const val = sales
      .filter((s) => isSameDay(s.date, d))
      .reduce((sum, s) => sum + s.grandTotal, 0);
    dailyData.push({
      label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      sub: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      value: val,
    });
  }
  renderBarChartSVG('dashSalesChart', dailyData);

  // Stock & Expiry Alert List
  const alerts = getAllAlerts();
  const alertEl = $('dashAlertList');
  if (!alerts.length) {
    alertEl.innerHTML = '<div class="empty-state">All products are well-stocked and fresh!</div>';
  } else {
    alertEl.innerHTML = alerts.slice(0, 6).map((a) => `
      <div class="alert-item ${a.severity}">
        <div>
          <strong>${esc(a.product.name)}</strong>
          <small>${esc(a.text)}</small>
        </div>
        <button class="btn btn-soft btn-sm" data-quick-restock="${esc(a.product.id)}">Restock</button>
      </div>
    `).join('');
  }

  // Recent sales
  const recent = [...sales].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);
  const tbody = $('dashRecentSalesBody');
  if (!recent.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No sales recorded yet. Create your first bill!</td></tr>';
  } else {
    tbody.innerHTML = recent.map((s) => `
      <tr>
        <td><span class="mono-id">${esc(s.billNo)}</span></td>
        <td>${fmtDateTime(s.date)}</td>
        <td>
          <span class="cell-title">${esc(s.customerName)}</span>
          ${s.customerPhone ? `<span class="cell-sub">${esc(s.customerPhone)}</span>` : ''}
        </td>
        <td>${s.items.reduce((t, i) => t + i.qty, 0)} items (${s.items.length} SKUs)</td>
        <td><span class="badge blue no-dot">${esc(s.paymentMethod)}</span></td>
        <td class="text-right"><strong>${fmtMoney(s.grandTotal)}</strong></td>
        <td class="text-right">
          <button class="btn btn-outline btn-sm" data-view-receipt="${esc(s.billNo)}">Receipt</button>
        </td>
      </tr>
    `).join('');
  }
}

/* ==========================================================
   2. PRODUCT MANAGEMENT
   ========================================================== */
function populateCategorySelects() {
  const filter = $('prodCategoryFilter');
  const formSel = $('prodCategory');
  filter.innerHTML = '<option value="ALL">All Categories</option>' +
    CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  formSel.innerHTML = CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
}

function getFilteredProducts() {
  const q = $('prodSearch').value.trim().toLowerCase();
  const cat = $('prodCategoryFilter').value;
  const status = $('prodStatusFilter').value;
  const sort = $('prodSort').value;

  const list = state.products.filter((p) => {
    if (q && !(p.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))) {
      return false;
    }
    if (cat !== 'ALL' && p.category !== cat) return false;
    const st = getStockStatus(p);
    const ex = getExpiryStatus(p);
    if (status === 'IN_STOCK' && st.key !== 'IN_STOCK') return false;
    if (status === 'LOW' && st.key !== 'LOW') return false;
    if (status === 'OUT' && st.key !== 'OUT') return false;
    if (status === 'EXPIRING' && !(ex.key === 'EXPIRING' || ex.key === 'CRITICAL')) return false;
    if (status === 'EXPIRED' && ex.key !== 'EXPIRED') return false;
    return true;
  });

  list.sort((a, b) => {
    if (sort === 'QTY_ASC') return a.quantity - b.quantity;
    if (sort === 'QTY_DESC') return b.quantity - a.quantity;
    if (sort === 'PRICE_DESC') return b.sellingPrice - a.sellingPrice;
    if (sort === 'EXPIRY_ASC') {
      const da = getDaysUntilExpiry(a.expiryDate) ?? 99999;
      const db = getDaysUntilExpiry(b.expiryDate) ?? 99999;
      return da - db;
    }
    return a.name.localeCompare(b.name);
  });

  return list;
}

function renderProducts() {
  const list = getFilteredProducts();
  $('prodCountLabel').textContent = `Showing ${list.length} of ${state.products.length} products`;
  const tbody = $('productsTableBody');

  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="empty-state">No products match your search or filters.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map((p) => {
    const st = getStockStatus(p);
    const ex = getExpiryStatus(p);
    const margin = p.sellingPrice - p.purchasePrice;
    const marginPct = p.purchasePrice > 0 ? ((margin / p.purchasePrice) * 100).toFixed(0) : 0;
    const expiryNote = p.expiryDate
      ? `<span class="cell-title">${fmtDate(p.expiryDate)}</span><span class="cell-sub">${ex.key === 'EXPIRED' ? 'Expired' : ex.days <= 30 ? `${ex.days}d left` : 'Good'}</span>`
      : '<span class="cell-sub">No expiry</span>';

    return `
      <tr>
        <td><span class="mono-id">${esc(p.id)}</span></td>
        <td>
          <span class="cell-title">${esc(p.name)}</span>
          <span class="cell-sub">Unit: ${esc(p.unit)}</span>
        </td>
        <td>${esc(p.category)}</td>
        <td class="text-right">${fmtMoney(p.purchasePrice)}</td>
        <td class="text-right"><strong>${fmtMoney(p.sellingPrice)}</strong></td>
        <td class="text-right">
          <span style="color:${margin >= 0 ? 'var(--primary)' : 'var(--coral)'};font-weight:600">
            ${margin >= 0 ? '+' : ''}${marginPct}%
          </span>
        </td>
        <td class="text-center"><strong>${p.quantity}</strong></td>
        <td>${expiryNote}</td>
        <td>
          <span class="badge ${st.badge}">${st.label}</span>
          ${ex.key === 'EXPIRED' ? '<span class="badge red" style="margin-left:4px">Expired</span>' : ''}
        </td>
        <td class="text-right">
          <div class="row-actions">
            <button class="act-btn stock" title="Stock In/Out" data-quick-restock="${esc(p.id)}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
            </button>
            <button class="act-btn edit" title="Edit product" data-edit-product="${esc(p.id)}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button class="act-btn del" title="Delete product" data-delete-product="${esc(p.id)}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function updateMarginHint() {
  const buy = parseFloat($('prodPurchase').value) || 0;
  const sell = parseFloat($('prodSelling').value) || 0;
  const diff = sell - buy;
  const pct = buy > 0 ? ((diff / buy) * 100).toFixed(1) : '0.0';
  const el = $('prodMarginHint');
  if (diff < 0) {
    el.className = 'margin-hint warn';
    el.textContent = `Warning: Selling below cost! Loss per unit: ${fmtMoney(Math.abs(diff))} (${pct}%)`;
  } else {
    el.className = 'margin-hint';
    el.textContent = `Profit per unit: ${fmtMoney(diff)} (${pct}% markup)`;
  }
}

function openAddProductModal() {
  $('productForm').reset();
  $('prodEditOriginalId').value = '';
  $('productModalTitle').textContent = 'Add New Product';
  $('prodSaveBtn').textContent = 'Save Product';
  $('prodId').value = `PRD-${state.counters.productSeq}`;
  $('prodQty').value = '10';
  updateMarginHint();
  openModal('productModal');
}

function openEditProductModal(productId) {
  const p = state.products.find((item) => item.id === productId);
  if (!p) return;
  $('prodEditOriginalId').value = p.id;
  $('productModalTitle').textContent = `Edit Product (${p.id})`;
  $('prodSaveBtn').textContent = 'Update Product';
  $('prodId').value = p.id;
  $('prodName').value = p.name;
  $('prodCategory').value = p.category;
  $('prodUnit').value = p.unit;
  $('prodPurchase').value = p.purchasePrice;
  $('prodSelling').value = p.sellingPrice;
  $('prodQty').value = p.quantity;
  $('prodExpiry').value = p.expiryDate || '';
  updateMarginHint();
  openModal('productModal');
}

function handleProductSubmit(e) {
  e.preventDefault();
  const originalId = $('prodEditOriginalId').value;
  const id = $('prodId').value.trim().toUpperCase();
  const name = $('prodName').value.trim();
  const category = $('prodCategory').value;
  const unit = $('prodUnit').value;
  const purchasePrice = parseFloat($('prodPurchase').value);
  const sellingPrice = parseFloat($('prodSelling').value);
  const quantity = parseInt($('prodQty').value, 10);
  const expiryDate = $('prodExpiry').value;

  if (!id || !name) {
    showToast('Product ID and Name are required.', 'error');
    return;
  }
  if (Number.isNaN(purchasePrice) || purchasePrice < 0 || Number.isNaN(sellingPrice) || sellingPrice < 0) {
    showToast('Prices must be valid non-negative numbers.', 'error');
    return;
  }
  if (Number.isNaN(quantity) || quantity < 0) {
    showToast('Stock quantity cannot be negative.', 'error');
    return;
  }

  const duplicate = state.products.find((p) => p.id.toUpperCase() === id && p.id !== originalId);
  if (duplicate) {
    showToast(`Product ID "${id}" already exists. Use a unique ID.`, 'error');
    return;
  }

  if (originalId) {
    const idx = state.products.findIndex((p) => p.id === originalId);
    if (idx === -1) return;
    const prevQty = state.products[idx].quantity;
    state.products[idx] = { id, name, category, unit, purchasePrice, sellingPrice, quantity, expiryDate };
    if (quantity !== prevQty) {
      const diff = quantity - prevQty;
      logMovement(state.products[idx], diff > 0 ? 'IN' : 'OUT', Math.abs(diff), prevQty, quantity, 'Manual edit from Product Catalog');
    }
    showToast(`Updated "${name}" successfully.`);
  } else {
    const newProd = { id, name, category, unit, purchasePrice, sellingPrice, quantity, expiryDate };
    state.products.push(newProd);
    if (id === `PRD-${state.counters.productSeq}`) state.counters.productSeq++;
    if (quantity > 0) {
      logMovement(newProd, 'IN', quantity, 0, quantity, 'Initial stock added');
    }
    showToast(`Added "${name}" to catalog.`);
  }

  saveState();
  closeModal('productModal');
  refreshAll();
}

function confirmDeleteProduct(productId) {
  const p = state.products.find((x) => x.id === productId);
  if (!p) return;
  openConfirm(
    'Delete Product',
    `Are you sure you want to permanently delete "${p.name}" (${p.id})? Past sales records will remain intact.`,
    () => {
      state.products = state.products.filter((x) => x.id !== productId);
      cart = cart.filter((c) => c.productId !== productId);
      saveState();
      refreshAll();
      showToast(`Deleted "${p.name}".`, 'info');
    },
    'Delete Product'
  );
}

/* ==========================================================
   3. SMART INVENTORY MANAGEMENT
   ========================================================== */
function renderInventory() {
  const threshold = getLowThreshold();
  const products = state.products;

  const totalUnits = products.reduce((s, p) => s + p.quantity, 0);
  const lowItems = products.filter((p) => p.quantity > 0 && p.quantity <= threshold);
  const outItems = products.filter((p) => p.quantity <= 0);
  const expiryWatch = products.filter((p) => {
    const ex = getExpiryStatus(p);
    return p.quantity > 0 && (ex.key === 'EXPIRED' || ex.key === 'CRITICAL' || ex.key === 'EXPIRING');
  });

  $('invTotalUnits').textContent = totalUnits.toLocaleString('en-IN');
  $('invTotalSkus').textContent = `${products.length} SKUs active`;
  $('invLowCount').textContent = lowItems.length;
  $('invOutCount').textContent = outItems.length;
  $('invExpiryCount').textContent = expiryWatch.length;

  renderRestockTab(threshold);
  renderAdjustTab();
  renderExpiryTab();
  renderMovementsTab();
}

function renderRestockTab(threshold) {
  const targetQty = 25;
  const needRestock = state.products
    .filter((p) => p.quantity <= threshold)
    .sort((a, b) => a.quantity - b.quantity);

  let budget = 0;
  const tbody = $('restockTableBody');
  if (!needRestock.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Great news! No products are low on stock right now.</td></tr>';
  } else {
    tbody.innerHTML = needRestock.map((p) => {
      const suggestedAdd = Math.max(targetQty - p.quantity, 10);
      const estCost = suggestedAdd * p.purchasePrice;
      budget += estCost;
      const st = getStockStatus(p);
      return `
        <tr>
          <td><span class="cell-title">${esc(p.name)}</span><span class="cell-sub">${esc(p.id)}</span></td>
          <td>${esc(p.category)}</td>
          <td class="text-center"><strong>${p.quantity}</strong> ${esc(p.unit)}</td>
          <td><span class="badge ${st.badge}">${st.label}</span></td>
          <td class="text-center"><strong style="color:var(--primary)">+${suggestedAdd}</strong></td>
          <td class="text-right">${fmtMoney(estCost)}</td>
          <td class="text-right">
            <button class="btn btn-soft btn-sm" data-auto-restock="${esc(p.id)}" data-add-qty="${suggestedAdd}">+ Restock ${suggestedAdd}</button>
          </td>
        </tr>
      `;
    }).join('');
  }
  $('restockBudgetChip').textContent = `Est. Restock Budget: ${fmtMoneyShort(budget)}`;
}

function renderAdjustTab(preselectId = null) {
  const sel = $('adjProduct');
  const currentVal = preselectId || sel.value;
  sel.innerHTML = state.products
    .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${p.quantity} ${esc(p.unit)} in stock)</option>`)
    .join('');
  if (currentVal && state.products.some((p) => p.id === currentVal)) {
    sel.value = currentVal;
  }
  updateAdjustPreview();

  const recent = state.movements.slice(0, 8);
  const list = $('adjRecentList');
  if (!recent.length) {
    list.innerHTML = '<div class="empty-state">No stock movements logged yet.</div>';
  } else {
    list.innerHTML = recent.map((m) => {
      const isIn = m.type === 'IN';
      return `
        <div class="alert-item ${isIn ? '' : m.type === 'OUT' ? 'danger' : 'warn'}">
          <div>
            <strong>${esc(m.productName)}</strong>
            <small>${esc(m.note)} • ${fmtDateTime(m.date)}</small>
          </div>
          <span class="badge ${isIn ? 'green' : m.type === 'SALE' ? 'blue' : 'red'} no-dot">
            ${isIn ? '+' : '−'}${m.qty} (${m.prevQty}→${m.newQty})
          </span>
        </div>
      `;
    }).join('');
  }
}

function updateAdjustPreview() {
  const p = state.products.find((x) => x.id === $('adjProduct').value);
  const type = $('adjType').value;
  const qty = parseInt($('adjQty').value, 10) || 0;
  const cur = p ? p.quantity : 0;
  const updated = type === 'IN' ? cur + qty : cur - qty;

  $('adjCurrentQty').textContent = cur;
  const newEl = $('adjNewQty');
  newEl.textContent = updated;
  if (updated < 0) {
    newEl.className = 'invalid';
  } else if (type === 'IN' && qty > 0) {
    newEl.className = 'added';
  } else {
    newEl.className = '';
  }
}

function handleStockAdjustSubmit(e) {
  e.preventDefault();
  const productId = $('adjProduct').value;
  const type = $('adjType').value;
  const qty = parseInt($('adjQty').value, 10);
  const reason = $('adjReason').value;
  const extra = $('adjNotes').value.trim();

  const p = state.products.find((x) => x.id === productId);
  if (!p) {
    showToast('Please select a valid product.', 'error');
    return;
  }
  if (Number.isNaN(qty) || qty <= 0) {
    showToast('Enter a valid quantity greater than 0.', 'error');
    return;
  }
  if (type === 'OUT' && qty > p.quantity) {
    showToast(`Cannot remove ${qty}. Only ${p.quantity} in stock!`, 'error');
    return;
  }

  const prevQty = p.quantity;
  p.quantity = type === 'IN' ? prevQty + qty : prevQty - qty;
  const note = extra ? `${reason} – ${extra}` : reason;
  logMovement(p, type, qty, prevQty, p.quantity, note);

  saveState();
  $('adjQty').value = '';
  $('adjNotes').value = '';
  refreshAll();
  showToast(`${type === 'IN' ? 'Added' : 'Removed'} ${qty} ${p.unit} for "${p.name}".`);
}

function renderExpiryTab() {
  const list = [...state.products].sort((a, b) => {
    const da = getDaysUntilExpiry(a.expiryDate) ?? 999999;
    const db = getDaysUntilExpiry(b.expiryDate) ?? 999999;
    return da - db;
  });

  $('expiryTableBody').innerHTML = list.map((p) => {
    const ex = getExpiryStatus(p);
    let remaining = '—';
    if (ex.days !== null) {
      remaining = ex.days < 0 ? `${Math.abs(ex.days)} day(s) ago` : ex.days === 0 ? 'Expires today' : `${ex.days} day(s)`;
    }
    const actionBtn = ex.key === 'EXPIRED' && p.quantity > 0
      ? `<button class="btn btn-danger btn-sm" data-clear-expired="${esc(p.id)}">Remove Expired</button>`
      : `<button class="btn btn-outline btn-sm" data-edit-product="${esc(p.id)}">Update Date</button>`;
    return `
      <tr>
        <td><span class="cell-title">${esc(p.name)}</span><span class="cell-sub">${esc(p.id)}</span></td>
        <td>${esc(p.category)}</td>
        <td class="text-center"><strong>${p.quantity}</strong> ${esc(p.unit)}</td>
        <td>${p.expiryDate ? fmtDate(p.expiryDate) : '—'}</td>
        <td>${remaining}</td>
        <td><span class="badge ${ex.badge}">${ex.label}</span></td>
        <td class="text-right">${actionBtn}</td>
      </tr>
    `;
  }).join('');
}

function renderMovementsTab() {
  const q = $('moveSearch').value.trim().toLowerCase();
  const type = $('moveTypeFilter').value;

  const list = state.movements.filter((m) => {
    if (type !== 'ALL' && m.type !== type) return false;
    if (q && !(m.productName.toLowerCase().includes(q) || m.note.toLowerCase().includes(q) || m.productId.toLowerCase().includes(q))) {
      return false;
    }
    return true;
  });

  const tbody = $('movementsTableBody');
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No stock movements match your filters.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map((m) => {
    const badgeCls = m.type === 'IN' ? 'green' : m.type === 'SALE' ? 'blue' : 'red';
    const sign = m.type === 'IN' ? '+' : '−';
    return `
      <tr>
        <td>${fmtDateTime(m.date)}</td>
        <td><span class="cell-title">${esc(m.productName)}</span><span class="cell-sub">${esc(m.productId)}</span></td>
        <td><span class="badge ${badgeCls}">${esc(m.type)}</span></td>
        <td class="text-center"><strong style="color:${m.type === 'IN' ? 'var(--primary)' : 'var(--coral)'}">${sign}${m.qty}</strong></td>
        <td class="text-center">${m.prevQty} → <strong>${m.newQty}</strong></td>
        <td>${esc(m.note)}</td>
      </tr>
    `;
  }).join('');
}

/* ==========================================================
   4. GROCERY BILLING SYSTEM (POS)
   ========================================================== */
function renderBilling() {
  $('posBillNoPreview').textContent = `Bill #INV-${state.counters.billSeq}`;

  // Populate category chips
  const cats = ['ALL', ...CATEGORIES];
  $('posCategoryChips').innerHTML = cats.map((c) => `
    <button class="cat-chip ${posSelectedCategory === c ? 'active' : ''}" data-pos-cat="${esc(c)}">
      ${c === 'ALL' ? 'All Items' : esc(c)}
    </button>
  `).join('');

  // Customer dropdown
  const custSel = $('posCustomerSelect');
  const prevCust = custSel.value;
  custSel.innerHTML = '<option value="WALKIN">Walk-in Customer</option>' +
    '<option value="NEW">+ Add New Customer</option>' +
    state.customers.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.phone)})</option>`).join('');
  if (prevCust && [...custSel.options].some((o) => o.value === prevCust)) {
    custSel.value = prevCust;
  }
  $('posNewCustFields').hidden = custSel.value !== 'NEW';

  // Render catalog cards
  const q = $('posSearch').value.trim().toLowerCase();
  const filtered = state.products.filter((p) => {
    if (posSelectedCategory !== 'ALL' && p.category !== posSelectedCategory) return false;
    if (q && !(p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))) {
      return false;
    }
    return true;
  });

  const grid = $('posProductGrid');
  if (!filtered.length) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1">No grocery products found.</div>';
  } else {
    const threshold = getLowThreshold();
    grid.innerHTML = filtered.map((p) => {
      const inCart = cart.find((c) => c.productId === p.id);
      const isOos = p.quantity <= 0;
      const ex = getExpiryStatus(p);
      const stockClass = isOos ? 'out' : p.quantity <= threshold ? 'low' : '';
      return `
        <article class="pos-card ${isOos ? 'oos' : ''} ${inCart ? 'in-cart' : ''}">
          <div>
            <div class="pos-cat">${esc(p.category)}</div>
            <div class="pos-title">${esc(p.name)}</div>
            <div class="pos-stock ${stockClass}">
              ${isOos ? 'Out of stock' : `${p.quantity} ${esc(p.unit)} left`}
              ${ex.key === 'EXPIRED' ? ' • <strong style="color:var(--coral)">EXPIRED</strong>' : ''}
            </div>
          </div>
          <div class="pos-card-foot">
            <div>
              <span class="pos-price">${fmtMoneyShort(p.sellingPrice)}</span>
              <span class="pos-unit">/${esc(p.unit)}</span>
            </div>
            <button class="pos-add-btn" data-add-cart="${esc(p.id)}" ${isOos ? 'disabled' : ''}>
              ${inCart ? `In Cart (${inCart.qty})` : '+ Add'}
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  renderCart();
}

function addToCart(productId) {
  const p = state.products.find((x) => x.id === productId);
  if (!p) return;
  if (p.quantity <= 0) {
    showToast(`"${p.name}" is out of stock.`, 'error');
    return;
  }

  const ex = getExpiryStatus(p);
  const performAdd = () => {
    const existing = cart.find((c) => c.productId === productId);
    if (existing) {
      if (existing.qty + 1 > p.quantity) {
        showToast(`Maximum stock reached (${p.quantity} ${p.unit} available).`, 'warning');
        return;
      }
      existing.qty += 1;
    } else {
      cart.push({ productId, qty: 1 });
    }
    updateBadgesAndNotifications();
    renderBilling();
  };

  if (ex.key === 'EXPIRED' && !cart.some((c) => c.productId === productId)) {
    openConfirm(
      'Expired Product Warning',
      `"${p.name}" expired on ${fmtDate(p.expiryDate)}. Do you still want to add it to the cart?`,
      performAdd,
      'Add Anyway'
    );
  } else {
    performAdd();
  }
}

function updateCartQty(productId, newQty) {
  const p = state.products.find((x) => x.id === productId);
  if (!p) return;
  const qty = parseInt(newQty, 10);
  if (Number.isNaN(qty) || qty <= 0) {
    cart = cart.filter((c) => c.productId !== productId);
  } else if (qty > p.quantity) {
    showToast(`Only ${p.quantity} ${p.unit} available in stock.`, 'warning');
    const item = cart.find((c) => c.productId === productId);
    if (item) item.qty = p.quantity;
  } else {
    const item = cart.find((c) => c.productId === productId);
    if (item) item.qty = qty;
  }
  updateBadgesAndNotifications();
  renderBilling();
}

function renderCart() {
  const listEl = $('cartItemsList');
  if (!cart.length) {
    listEl.innerHTML = '<div class="empty-state" style="padding:24px 8px">Cart is empty. Click <strong>+ Add</strong> on products to start billing.</div>';
  } else {
    listEl.innerHTML = cart.map((c) => {
      const p = state.products.find((x) => x.id === c.productId);
      if (!p) return '';
      const lineTotal = p.sellingPrice * c.qty;
      return `
        <div class="cart-item">
          <div>
            <div class="cart-item-title">${esc(p.name)}</div>
            <div class="cart-item-sub">${fmtMoney(p.sellingPrice)} × ${c.qty} ${esc(p.unit)} (Max ${p.quantity})</div>
          </div>
          <div class="cart-item-total">${fmtMoney(lineTotal)}</div>
          <div class="cart-controls" style="grid-column:1/-1">
            <div class="qty-stepper">
              <button type="button" data-cart-dec="${esc(p.id)}">−</button>
              <input type="number" min="1" max="${p.quantity}" value="${c.qty}" data-cart-input="${esc(p.id)}" aria-label="Quantity" />
              <button type="button" data-cart-inc="${esc(p.id)}">+</button>
            </div>
            <button type="button" class="cart-remove" title="Remove item" data-cart-rem="${esc(p.id)}">×</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // Totals calculation
  const subtotal = cart.reduce((sum, c) => {
    const p = state.products.find((x) => x.id === c.productId);
    return sum + (p ? p.sellingPrice * c.qty : 0);
  }, 0);
  const discPct = Math.min(100, Math.max(0, parseFloat($('posDiscount').value) || 0));
  const gstPct = Math.max(0, parseFloat($('posGst').value) || 0);
  const discAmt = subtotal * (discPct / 100);
  const taxable = subtotal - discAmt;
  const gstAmt = taxable * (gstPct / 100);
  const grandTotal = taxable + gstAmt;

  $('posSubtotal').textContent = fmtMoney(subtotal);
  $('posDiscountAmt').textContent = `−${fmtMoney(discAmt)}`;
  $('posGstLabel').textContent = gstPct;
  $('posGstAmt').textContent = fmtMoney(gstAmt);
  $('posGrandTotal').textContent = fmtMoney(grandTotal);
}

function completeBill() {
  if (!cart.length) {
    showToast('Add at least one product to generate a bill.', 'warning');
    return;
  }

  // Validate stock right before completing
  for (const c of cart) {
    const p = state.products.find((x) => x.id === c.productId);
    if (!p) {
      showToast('One of the products in the cart no longer exists.', 'error');
      return;
    }
    if (c.qty <= 0 || c.qty > p.quantity) {
      showToast(`Insufficient stock for "${p.name}". Only ${p.quantity} left.`, 'error');
      return;
    }
  }

  // Resolve customer
  const custChoice = $('posCustomerSelect').value;
  let customerId = 'WALKIN';
  let customerName = 'Walk-in Customer';
  let customerPhone = '';

  if (custChoice === 'NEW') {
    const newName = $('posNewCustName').value.trim();
    const newPhone = $('posNewCustPhone').value.trim();
    if (!newName || !newPhone) {
      showToast('Enter both Name and Phone for the new customer.', 'error');
      return;
    }
    if (newPhone.replace(/\D/g, '').length < 7) {
      showToast('Enter a valid customer phone number.', 'error');
      return;
    }
    const existingPhone = state.customers.find((cu) => cu.phone === newPhone);
    if (existingPhone) {
      customerId = existingPhone.id;
      customerName = existingPhone.name;
      customerPhone = existingPhone.phone;
    } else {
      const created = {
        id: `CUS-${state.counters.customerSeq++}`,
        name: newName,
        phone: newPhone,
        notes: 'Added during billing',
        createdAt: new Date().toISOString(),
      };
      state.customers.push(created);
      customerId = created.id;
      customerName = created.name;
      customerPhone = created.phone;
    }
  } else if (custChoice !== 'WALKIN') {
    const found = state.customers.find((cu) => cu.id === custChoice);
    if (found) {
      customerId = found.id;
      customerName = found.name;
      customerPhone = found.phone;
    }
  }

  const billNo = `INV-${state.counters.billSeq++}`;
  const saleItems = [];
  let subtotal = 0;
  let cogs = 0;

  // Deduct stock and record movements
  cart.forEach((c) => {
    const p = state.products.find((x) => x.id === c.productId);
    const prevQty = p.quantity;
    p.quantity = prevQty - c.qty;
    const lineTotal = +(p.sellingPrice * c.qty).toFixed(2);
    subtotal += lineTotal;
    cogs += p.purchasePrice * c.qty;
    saleItems.push({
      productId: p.id,
      name: p.name,
      category: p.category,
      unit: p.unit,
      qty: c.qty,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      total: lineTotal,
    });
    logMovement(p, 'SALE', c.qty, prevQty, p.quantity, `Bill #${billNo}`);
  });

  const discountPercent = Math.min(100, Math.max(0, parseFloat($('posDiscount').value) || 0));
  const gstPercent = Math.max(0, parseFloat($('posGst').value) || 0);
  const discountAmount = +(subtotal * (discountPercent / 100)).toFixed(2);
  const taxable = subtotal - discountAmount;
  const gstAmount = +(taxable * (gstPercent / 100)).toFixed(2);
  const grandTotal = +(taxable + gstAmount).toFixed(2);
  const profit = +(taxable - cogs).toFixed(2);

  const sale = {
    billNo,
    date: new Date().toISOString(),
    customerId,
    customerName,
    customerPhone,
    items: saleItems,
    subtotal: +subtotal.toFixed(2),
    discountPercent,
    discountAmount,
    gstPercent,
    gstAmount,
    grandTotal,
    profit,
    paymentMethod: posPaymentMethod,
  };

  state.sales.unshift(sale);
  saveState();

  // Reset cart & fields
  cart = [];
  $('posDiscount').value = '0';
  $('posNewCustName').value = '';
  $('posNewCustPhone').value = '';
  $('posCustomerSelect').value = 'WALKIN';
  $('posNewCustFields').hidden = true;

  refreshAll();
  showReceiptModal(billNo);
  showToast(`Bill ${billNo} completed! Stock updated automatically.`);
}

/* ==========================================================
   RECEIPT / INVOICE MODAL & PRINT
   ========================================================== */
function showReceiptModal(billNo) {
  const s = state.sales.find((x) => x.billNo === billNo);
  if (!s) return;
  const st = state.settings;
  const halfGst = s.gstAmount / 2;

  $('receiptContent').innerHTML = `
    <div class="receipt-head">
      <h2>${esc(st.storeName)}</h2>
      <p>${esc(st.storeAddress)}</p>
      <p>Phone: ${esc(st.storePhone)}${st.gstin ? ` • GSTIN: ${esc(st.gstin)}` : ''}</p>
      <p style="margin-top:4px;font-weight:700;color:#111827">TAX INVOICE</p>
    </div>
    <div class="receipt-meta">
      <div>
        <div><strong>Bill No:</strong> ${esc(s.billNo)}</div>
        <div><strong>Customer:</strong> ${esc(s.customerName)}</div>
        ${s.customerPhone ? `<div><strong>Phone:</strong> ${esc(s.customerPhone)}</div>` : ''}
      </div>
      <div style="text-align:right">
        <div><strong>Date:</strong> ${fmtDate(s.date)}</div>
        <div><strong>Time:</strong> ${new Date(s.date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div>
        <div><strong>Paid via:</strong> ${esc(s.paymentMethod)}</div>
      </div>
    </div>
    <table class="receipt-table">
      <thead>
        <tr>
          <th>Item</th>
          <th class="text-center">Qty</th>
          <th class="text-right">Rate</th>
          <th class="text-right">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${s.items.map((it) => `
          <tr>
            <td>${esc(it.name)}</td>
            <td class="text-center">${it.qty}</td>
            <td class="text-right">${fmtMoney(it.sellingPrice)}</td>
            <td class="text-right">${fmtMoney(it.total)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    <div class="receipt-totals">
      <div><span>Subtotal</span><span>${fmtMoney(s.subtotal)}</span></div>
      ${s.discountAmount > 0 ? `<div><span>Discount (${s.discountPercent}%)</span><span>−${fmtMoney(s.discountAmount)}</span></div>` : ''}
      ${s.gstPercent > 0 ? `
        <div><span>CGST (${s.gstPercent / 2}%)</span><span>${fmtMoney(halfGst)}</span></div>
        <div><span>SGST (${s.gstPercent / 2}%)</span><span>${fmtMoney(halfGst)}</span></div>
      ` : '<div><span>GST (0%)</span><span>₹0.00</span></div>'}
      <div class="r-grand"><span>GRAND TOTAL</span><span>${fmtMoney(s.grandTotal)}</span></div>
    </div>
    <div class="receipt-foot">
      <p><strong>Thank you for shopping with us!</strong></p>
      <p>Goods once sold will be exchanged within 3 days with receipt.</p>
      <p style="margin-top:6px">Powered by Stockify 360</p>
    </div>
  `;
  openModal('receiptModal');
}

/* ==========================================================
   5. SALES MANAGEMENT
   ========================================================== */
function renderSales() {
  const sales = state.sales;
  const todayList = sales.filter((s) => isSameDay(s.date));
  const monthList = sales.filter((s) => isSameMonth(s.date));
  const allTotal = sales.reduce((t, s) => t + s.grandTotal, 0);
  const avgBill = sales.length ? allTotal / sales.length : 0;

  $('salesTodayVal').textContent = fmtMoneyShort(todayList.reduce((t, s) => t + s.grandTotal, 0));
  $('salesTodayBills').textContent = `${todayList.length} bill${todayList.length === 1 ? '' : 's'} today`;
  $('salesMonthVal').textContent = fmtMoneyShort(monthList.reduce((t, s) => t + s.grandTotal, 0));
  $('salesMonthBills').textContent = `${monthList.length} bill${monthList.length === 1 ? '' : 's'} this month`;
  $('salesAllVal').textContent = fmtMoneyShort(allTotal);
  $('salesAllBills').textContent = `${sales.length} total bills`;
  $('salesAvgVal').textContent = fmtMoneyShort(avgBill);

  const q = $('salesSearch').value.trim().toLowerCase();
  const period = $('salesPeriodFilter').value;
  const pay = $('salesPaymentFilter').value;

  const filtered = [...sales]
    .filter((s) => {
      if (period === 'TODAY' && !isSameDay(s.date)) return false;
      if (period === 'MONTH' && !isSameMonth(s.date)) return false;
      if (pay !== 'ALL' && s.paymentMethod !== pay) return false;
      if (q) {
        const hitProducts = s.items.some((i) => i.name.toLowerCase().includes(q));
        if (!(
          s.billNo.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          (s.customerPhone || '').toLowerCase().includes(q) ||
          hitProducts
        )) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  $('salesCountLabel').textContent = `Showing ${filtered.length} invoice${filtered.length === 1 ? '' : 's'}`;
  const tbody = $('salesTableBody');

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="9" class="empty-state">No sales records match your filters.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((s) => {
    const preview = s.items.slice(0, 2).map((i) => `${i.name} ×${i.qty}`).join(', ');
    const more = s.items.length > 2 ? ` +${s.items.length - 2} more` : '';
    return `
      <tr>
        <td><span class="mono-id">${esc(s.billNo)}</span></td>
        <td>${fmtDateTime(s.date)}</td>
        <td>
          <span class="cell-title">${esc(s.customerName)}</span>
          ${s.customerPhone ? `<span class="cell-sub">${esc(s.customerPhone)}</span>` : ''}
        </td>
        <td style="max-width:240px">
          <span class="cell-title" style="font-weight:500">${esc(preview)}${esc(more)}</span>
          <span class="cell-sub">${s.items.reduce((t, i) => t + i.qty, 0)} total units</span>
        </td>
        <td><span class="badge blue no-dot">${esc(s.paymentMethod)}</span></td>
        <td class="text-right">
          <span class="cell-sub">Disc: ${fmtMoney(s.discountAmount)}</span>
          <span class="cell-sub">GST: ${fmtMoney(s.gstAmount)}</span>
        </td>
        <td class="text-right"><strong>${fmtMoney(s.grandTotal)}</strong></td>
        <td class="text-right" style="color:${s.profit >= 0 ? 'var(--primary)' : 'var(--coral)'};font-weight:600">
          ${fmtMoney(s.profit)}
        </td>
        <td class="text-right">
          <button class="btn btn-outline btn-sm" data-view-receipt="${esc(s.billNo)}">View / Print</button>
        </td>
      </tr>
    `;
  }).join('');
}

/* ==========================================================
   6. CUSTOMER MANAGEMENT
   ========================================================== */
function getCustomerStats(customer) {
  const bills = state.sales.filter((s) => s.customerId === customer.id || (customer.phone && s.customerPhone === customer.phone));
  const totalSpent = bills.reduce((t, b) => t + b.grandTotal, 0);
  const lastDate = bills.length ? bills.sort((a, b) => new Date(b.date) - new Date(a.date))[0].date : null;
  return { bills, orderCount: bills.length, totalSpent, lastDate };
}

function renderCustomers() {
  const enriched = state.customers.map((c) => ({ ...c, ...getCustomerStats(c) }));
  const repeatCount = enriched.filter((c) => c.orderCount >= 2).length;
  const totalSpend = enriched.reduce((t, c) => t + c.totalSpent, 0);
  const top = [...enriched].sort((a, b) => b.totalSpent - a.totalSpent)[0];

  $('custTotalCount').textContent = state.customers.length;
  $('custRepeatCount').textContent = repeatCount;
  $('custTotalSpend').textContent = fmtMoneyShort(totalSpend);
  $('custTopName').textContent = top && top.totalSpent > 0 ? top.name : '—';
  $('custTopSpend').textContent = top && top.totalSpent > 0 ? `${fmtMoneyShort(top.totalSpent)} total spend` : 'No purchases yet';

  const q = $('custSearch').value.trim().toLowerCase();
  const filtered = enriched.filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q));

  $('custCountLabel').textContent = `Showing ${filtered.length} customer${filtered.length === 1 ? '' : 's'}`;
  const tbody = $('customersTableBody');

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No customers found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((c) => `
    <tr>
      <td>
        <span class="cell-title">${esc(c.name)}</span>
        <span class="cell-sub">${esc(c.notes || c.id)}</span>
      </td>
      <td>${esc(c.phone)}</td>
      <td class="text-center"><span class="badge ${c.orderCount >= 2 ? 'green' : 'gray'} no-dot">${c.orderCount}</span></td>
      <td class="text-right"><strong>${fmtMoney(c.totalSpent)}</strong></td>
      <td>${c.lastDate ? fmtDate(c.lastDate) : 'No orders'}</td>
      <td class="text-right">
        <div class="row-actions">
          <button class="btn btn-soft btn-sm" data-view-customer="${esc(c.id)}">History</button>
          <button class="act-btn edit" title="Edit customer" data-edit-customer="${esc(c.id)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button class="act-btn del" title="Delete customer" data-delete-customer="${esc(c.id)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

function openAddCustomerModal() {
  $('customerForm').reset();
  $('custEditId').value = '';
  $('customerModalTitle').textContent = 'Add New Customer';
  openModal('customerModal');
}

function openEditCustomerModal(customerId) {
  const c = state.customers.find((x) => x.id === customerId);
  if (!c) return;
  $('custEditId').value = c.id;
  $('customerModalTitle').textContent = 'Edit Customer';
  $('custName').value = c.name;
  $('custPhone').value = c.phone;
  $('custNotes').value = c.notes || '';
  openModal('customerModal');
}

function handleCustomerSubmit(e) {
  e.preventDefault();
  const editId = $('custEditId').value;
  const name = $('custName').value.trim();
  const phone = $('custPhone').value.trim();
  const notes = $('custNotes').value.trim();

  if (!name || phone.replace(/\D/g, '').length < 7) {
    showToast('Please enter a valid customer name and phone number.', 'error');
    return;
  }

  if (editId) {
    const idx = state.customers.findIndex((c) => c.id === editId);
    if (idx !== -1) {
      state.customers[idx] = { ...state.customers[idx], name, phone, notes };
      showToast(`Updated customer "${name}".`);
    }
  } else {
    state.customers.push({
      id: `CUS-${state.counters.customerSeq++}`,
      name,
      phone,
      notes,
      createdAt: new Date().toISOString(),
    });
    showToast(`Added customer "${name}".`);
  }

  saveState();
  closeModal('customerModal');
  refreshAll();
}

function openCustomerHistory(customerId) {
  const c = state.customers.find((x) => x.id === customerId);
  if (!c) return;
  activeHistoryCustomerId = c.id;
  const stats = getCustomerStats(c);

  $('histCustName').textContent = c.name;
  $('histCustPhone').textContent = `${c.phone}${c.notes ? ` • ${c.notes}` : ''}`;
  $('histCustSummary').innerHTML = `
    <div class="hist-stat"><span>Total Orders</span><strong>${stats.orderCount}</strong></div>
    <div class="hist-stat"><span>Total Spent</span><strong>${fmtMoneyShort(stats.totalSpent)}</strong></div>
    <div class="hist-stat"><span>Last Purchase</span><strong style="font-size:15px">${stats.lastDate ? fmtDate(stats.lastDate) : '—'}</strong></div>
  `;

  const tbody = $('histCustTableBody');
  if (!stats.bills.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No purchases recorded for this customer yet.</td></tr>';
  } else {
    tbody.innerHTML = stats.bills.map((b) => `
      <tr>
        <td><span class="mono-id">${esc(b.billNo)}</span></td>
        <td>${fmtDate(b.date)}</td>
        <td>${esc(b.items.map((i) => `${i.name} ×${i.qty}`).join(', '))}</td>
        <td><span class="badge blue no-dot">${esc(b.paymentMethod)}</span></td>
        <td class="text-right"><strong>${fmtMoney(b.grandTotal)}</strong></td>
        <td class="text-right"><button class="btn btn-outline btn-sm" data-view-receipt="${esc(b.billNo)}">Receipt</button></td>
      </tr>
    `).join('');
  }
  openModal('customerHistoryModal');
}

/* ==========================================================
   7. REPORTS & ANALYTICS
   ========================================================== */
function getPeriodSales() {
  return state.sales.filter((s) => {
    if (reportPeriod === 'TODAY') return isSameDay(s.date);
    if (reportPeriod === 'MONTH') return isSameMonth(s.date);
    return true;
  });
}

function renderReports() {
  const sales = getPeriodSales();
  const revenue = sales.reduce((t, s) => t + s.grandTotal, 0);
  const profit = sales.reduce((t, s) => t + s.profit, 0);
  const cogs = sales.reduce((t, s) => t + s.items.reduce((cs, i) => cs + i.purchasePrice * i.qty, 0), 0);
  const marginPct = revenue > 0 ? ((profit / revenue) * 100).toFixed(1) : '0.0';

  const stockCost = state.products.reduce((t, p) => t + p.quantity * p.purchasePrice, 0);
  const stockRetail = state.products.reduce((t, p) => t + p.quantity * p.sellingPrice, 0);

  $('repRevenue').textContent = fmtMoneyShort(revenue);
  $('repBillsMeta').textContent = `${sales.length} invoice${sales.length === 1 ? '' : 's'}`;
  $('repCogs').textContent = fmtMoneyShort(cogs);
  $('repProfit').textContent = fmtMoneyShort(profit);
  $('repMarginMeta').textContent = `${marginPct}% net margin`;
  $('repStockVal').textContent = fmtMoneyShort(stockCost);
  $('repPotentialMeta').textContent = `Retail value: ${fmtMoneyShort(stockRetail)}`;

  // Trend chart (group by date, last 7 active days or last 7 calendar days)
  const dayMap = new Map();
  if (reportPeriod === 'TODAY') {
    for (let h = 9; h <= 21; h += 2) {
      const label = `${h}:00`;
      dayMap.set(label, 0);
    }
    sales.forEach((s) => {
      const hr = new Date(s.date).getHours();
      const bucket = `${Math.min(21, Math.max(9, hr - (hr % 2 === 0 ? 1 : 0)))}:00`;
      dayMap.set(bucket, (dayMap.get(bucket) || 0) + s.grandTotal);
    });
  } else {
    for (let i = 6; i >= 0; i--) {
      const d = addDays(new Date(), -i);
      dayMap.set(toDateInput(d), 0);
    }
    sales.forEach((s) => {
      const key = toDateInput(new Date(s.date));
      if (dayMap.has(key) || reportPeriod === 'ALL') {
        dayMap.set(key, (dayMap.get(key) || 0) + s.grandTotal);
      }
    });
  }

  const trendEntries = [...dayMap.entries()].slice(-10).map(([k, val]) => ({
    label: reportPeriod === 'TODAY' ? k : new Date(k + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    sub: k,
    value: val,
  }));
  renderBarChartSVG('repTrendChart', trendEntries);

  // Category Donut Chart
  const catMap = {};
  sales.forEach((s) => {
    s.items.forEach((i) => {
      catMap[i.category] = (catMap[i.category] || 0) + i.total;
    });
  });
  const catData = Object.entries(catMap)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  renderDonutChartSVG('repCategoryChart', catData);

  // Best-Selling Products
  const prodMap = {};
  sales.forEach((s) => {
    s.items.forEach((i) => {
      if (!prodMap[i.productId]) {
        prodMap[i.productId] = { name: i.name, category: i.category, qty: 0, revenue: 0, cost: 0 };
      }
      prodMap[i.productId].qty += i.qty;
      prodMap[i.productId].revenue += i.total;
      prodMap[i.productId].cost += i.purchasePrice * i.qty;
    });
  });
  const bestList = Object.values(prodMap).sort((a, b) => b.qty - a.qty);
  const maxQty = bestList[0]?.qty || 1;

  const barsEl = $('bestSellerBars');
  if (!bestList.length) {
    barsEl.innerHTML = '<div class="empty-state">No sales data available for this period.</div>';
    $('repBestSellersBody').innerHTML = '';
  } else {
    barsEl.innerHTML = bestList.slice(0, 5).map((b) => `
      <div class="bs-row">
        <strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(b.name)}</strong>
        <div class="bs-track"><div class="bs-fill" style="width:${(b.qty / maxQty) * 100}%"></div></div>
        <span style="text-align:right;font-weight:700">${b.qty} sold • ${fmtMoneyShort(b.revenue)}</span>
      </div>
    `).join('');

    $('repBestSellersBody').innerHTML = bestList.map((b, idx) => {
      const pft = b.revenue - b.cost;
      const m = b.revenue > 0 ? ((pft / b.revenue) * 100).toFixed(1) : '0.0';
      return `
        <tr>
          <td><strong>#${idx + 1}</strong></td>
          <td>${esc(b.name)}</td>
          <td>${esc(b.category)}</td>
          <td class="text-center"><strong>${b.qty}</strong></td>
          <td class="text-right">${fmtMoney(b.revenue)}</td>
          <td class="text-right">${fmtMoney(b.cost)}</td>
          <td class="text-right" style="color:var(--primary);font-weight:700">${fmtMoney(pft)}</td>
          <td class="text-right">${m}%</td>
        </tr>
      `;
    }).join('');
  }

  // Total Sales Summary tab
  const payTotals = { Cash: 0, UPI: 0, Card: 0 };
  sales.forEach((s) => { payTotals[s.paymentMethod] = (payTotals[s.paymentMethod] || 0) + s.grandTotal; });
  $('repPaymentCards').innerHTML = Object.entries(payTotals).map(([mode, val]) => `
    <div class="pay-stat-card">
      <strong>${esc(mode)} Payments</strong>
      <strong style="color:var(--primary)">${fmtMoney(val)}</strong>
    </div>
  `).join('');

  const dailySummary = {};
  sales.forEach((s) => {
    const key = toDateInput(new Date(s.date));
    if (!dailySummary[key]) {
      dailySummary[key] = { bills: 0, subtotal: 0, disc: 0, gst: 0, net: 0, profit: 0 };
    }
    dailySummary[key].bills += 1;
    dailySummary[key].subtotal += s.subtotal;
    dailySummary[key].disc += s.discountAmount;
    dailySummary[key].gst += s.gstAmount;
    dailySummary[key].net += s.grandTotal;
    dailySummary[key].profit += s.profit;
  });

  const dsRows = Object.entries(dailySummary).sort((a, b) => b[0].localeCompare(a[0]));
  $('repSalesDailyBody').innerHTML = dsRows.length ? dsRows.map(([date, d]) => `
    <tr>
      <td><strong>${fmtDate(date + 'T00:00:00')}</strong></td>
      <td class="text-center">${d.bills}</td>
      <td class="text-right">${fmtMoney(d.subtotal)}</td>
      <td class="text-right">${fmtMoney(d.disc)}</td>
      <td class="text-right">${fmtMoney(d.gst)}</td>
      <td class="text-right"><strong>${fmtMoney(d.net)}</strong></td>
      <td class="text-right" style="color:var(--primary);font-weight:700">${fmtMoney(d.profit)}</td>
    </tr>
  `).join('') : '<tr><td colspan="7" class="empty-state">No sales recorded in this period.</td></tr>';

  // Inventory Valuation Report tab
  const invCats = {};
  state.products.forEach((p) => {
    if (!invCats[p.category]) invCats[p.category] = { count: 0, qty: 0, cost: 0, retail: 0 };
    invCats[p.category].count += 1;
    invCats[p.category].qty += p.quantity;
    invCats[p.category].cost += p.quantity * p.purchasePrice;
    invCats[p.category].retail += p.quantity * p.sellingPrice;
  });
  $('repInventoryBody').innerHTML = Object.entries(invCats)
    .sort((a, b) => b[1].retail - a[1].retail)
    .map(([cat, v]) => `
      <tr>
        <td><strong>${esc(cat)}</strong></td>
        <td class="text-center">${v.count}</td>
        <td class="text-center">${v.qty}</td>
        <td class="text-right">${fmtMoney(v.cost)}</td>
        <td class="text-right"><strong>${fmtMoney(v.retail)}</strong></td>
        <td class="text-right" style="color:var(--primary);font-weight:700">${fmtMoney(v.retail - v.cost)}</td>
      </tr>
    `).join('');

  // Low-Stock Report tab
  const threshold = getLowThreshold();
  const lowList = state.products.filter((p) => p.quantity <= threshold).sort((a, b) => a.quantity - b.quantity);
  $('repLowStockBody').innerHTML = lowList.length ? lowList.map((p) => {
    const st = getStockStatus(p);
    const reorder = Math.max(25 - p.quantity, 10);
    return `
      <tr>
        <td><span class="mono-id">${esc(p.id)}</span></td>
        <td><strong>${esc(p.name)}</strong></td>
        <td>${esc(p.category)}</td>
        <td class="text-center"><strong>${p.quantity}</strong></td>
        <td><span class="badge ${st.badge}">${st.label}</span></td>
        <td class="text-center">+${reorder}</td>
        <td class="text-right">${fmtMoney(reorder * p.purchasePrice)}</td>
      </tr>
    `;
  }).join('') : '<tr><td colspan="7" class="empty-state">All products are stocked above the threshold!</td></tr>';
}

/* ==========================================================
   PURE SVG CHARTS (Offline-Friendly & Crisp)
   ========================================================== */
function renderBarChartSVG(containerId, items) {
  const el = $(containerId);
  if (!items.length || items.every((i) => i.value === 0)) {
    el.innerHTML = '<div class="empty-state">No sales revenue recorded yet for this range.</div>';
    return;
  }

  const w = 620;
  const h = 240;
  const padL = 54;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const chartW = w - padL - padR;
  const chartH = h - padT - padB;
  const maxVal = Math.max(...items.map((i) => i.value), 100);
  const steps = 4;

  let gridLines = '';
  for (let i = 0; i <= steps; i++) {
    const y = padT + (chartH * i) / steps;
    const val = Math.round(maxVal - (maxVal * i) / steps);
    gridLines += `
      <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#e6eeeb" stroke-dasharray="3,3" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#768a84" font-size="11">${val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}</text>
    `;
  }

  const slotW = chartW / items.length;
  const barW = Math.min(44, slotW * 0.56);

  const bars = items.map((item, idx) => {
    const barH = Math.max(0, (item.value / maxVal) * chartH);
    const x = padL + idx * slotW + (slotW - barW) / 2;
    const y = padT + chartH - barH;
    return `
      <g class="bar-group">
        <title>${esc(item.label)} (${esc(item.sub)}): ${fmtMoney(item.value)}</title>
        <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(barH, item.value > 0 ? 3 : 0)}" rx="6" fill="url(#barGrad)" />
        ${item.value > 0 ? `<text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" fill="#10231e" font-size="10.5" font-weight="600">₹${Math.round(item.value)}</text>` : ''}
        <text x="${x + barW / 2}" y="${h - 12}" text-anchor="middle" fill="#4e635d" font-size="11" font-weight="500">${esc(item.label)}</text>
      </g>
    `;
  }).join('');

  el.innerHTML = `
    <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Sales revenue bar chart">
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#34d399" />
          <stop offset="100%" stop-color="#059669" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${bars}
    </svg>
  `;
}

function renderDonutChartSVG(containerId, items) {
  const el = $(containerId);
  const total = items.reduce((s, i) => s + i.value, 0);
  if (!items.length || total <= 0) {
    el.innerHTML = '<div class="empty-state">No category sales data available yet.</div>';
    return;
  }

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const slices = items.slice(0, 6).map((item, idx) => {
    const frac = item.value / total;
    const dash = frac * circumference;
    const color = CHART_COLORS[idx % CHART_COLORS.length];
    const seg = `
      <circle cx="85" cy="85" r="${radius}" fill="none" stroke="${color}" stroke-width="24"
        stroke-dasharray="${dash} ${circumference - dash}"
        stroke-dashoffset="${-offset}"
        transform="rotate(-90 85 85)">
        <title>${esc(item.label)}: ${fmtMoney(item.value)} (${(frac * 100).toFixed(1)}%)</title>
      </circle>
    `;
    offset += dash;
    return { ...item, color, pct: (frac * 100).toFixed(1), seg };
  });

  el.innerHTML = `
    <div class="donut-wrap">
      <svg class="donut-svg" viewBox="0 0 170 170" role="img" aria-label="Sales by category chart">
        ${slices.map((s) => s.seg).join('')}
        <text x="85" y="81" text-anchor="middle" fill="#768a84" font-size="11" font-weight="600">Total</text>
        <text x="85" y="99" text-anchor="middle" fill="#10231e" font-size="15" font-weight="800">${fmtMoneyShort(total)}</text>
      </svg>
      <div class="legend-list" style="flex:1;min-width:170px">
        ${slices.map((s) => `
          <div class="legend-row">
            <span class="legend-dot" style="background:${s.color}"></span>
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.label)}</span>
            <strong>${s.pct}%</strong>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

/* ==========================================================
   CSV EXPORT
   ========================================================== */
function downloadCSV(filename, headers, rows) {
  const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`Exported ${filename}`);
}

/* ==========================================================
   SETTINGS
   ========================================================== */
function openSettingsModal() {
  const s = state.settings;
  $('setStoreName').value = s.storeName;
  $('setStoreAddress').value = s.storeAddress;
  $('setStorePhone').value = s.storePhone;
  $('setGstin').value = s.gstin || '';
  $('setLowThreshold').value = s.lowStockThreshold || 5;
  $('setDefaultGst').value = String(s.defaultGst ?? 5);
  openModal('settingsModal');
}

function handleSettingsSubmit(e) {
  e.preventDefault();
  const threshold = parseInt($('setLowThreshold').value, 10);
  if (Number.isNaN(threshold) || threshold < 1) {
    showToast('Low-stock threshold must be at least 1.', 'error');
    return;
  }
  state.settings = {
    storeName: $('setStoreName').value.trim() || 'Stockify 360',
    storeAddress: $('setStoreAddress').value.trim(),
    storePhone: $('setStorePhone').value.trim(),
    gstin: $('setGstin').value.trim(),
    lowStockThreshold: threshold,
    defaultGst: parseInt($('setDefaultGst').value, 10) || 0,
  };
  $('posGst').value = String(state.settings.defaultGst);
  saveState();
  closeModal('settingsModal');
  refreshAll();
  showToast('Store settings saved.');
}

/* ==========================================================
   LIVE DATE CLOCK
   ========================================================== */
function updateDateChip() {
  const now = new Date();
  $('liveDateChip').textContent = now.toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

/* ==========================================================
   EVENT WIRING
   ========================================================== */
function bindEvents() {
  // Sidebar navigation
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Mobile drawer
  $('menuBtn').addEventListener('click', () => {
    $('sidebar').classList.add('open');
    $('sidebarOverlay').classList.add('open');
  });
  const closeDrawer = () => {
    $('sidebar').classList.remove('open');
    $('sidebarOverlay').classList.remove('open');
  };
  $('sidebarClose').addEventListener('click', closeDrawer);
  $('sidebarOverlay').addEventListener('click', closeDrawer);

  // Header buttons
  $('quickBillBtn').addEventListener('click', () => switchView('billing'));
  $('openSettingsBtn').addEventListener('click', openSettingsModal);
  $('resetDemoBtn').addEventListener('click', () => {
    openConfirm(
      'Reset Demo Data',
      'This will restore the default sample grocery products, customers, and sales history. Any unsaved changes will be replaced.',
      () => {
        state = buildSeedData();
        cart = [];
        saveState();
        refreshAll();
        showToast('Demo data restored successfully.', 'info');
      },
      'Reset Data'
    );
  });

  // Notifications dropdown
  $('notifBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('notifDropdown').hidden = !$('notifDropdown').hidden;
  });
  $('notifViewAllBtn').addEventListener('click', () => {
    $('notifDropdown').hidden = true;
    switchView('inventory', { tab: 'alerts' });
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.notif-wrap')) $('notifDropdown').hidden = true;
  });

  // Subtabs
  document.querySelectorAll('.subtabs').forEach((group) => {
    group.addEventListener('click', (e) => {
      const btn = e.target.closest('.subtab');
      if (!btn) return;
      const prefix = group.id === 'invTabs' ? 'inv-tab-' : 'rep-tab-';
      activateSubtab(group.id, prefix, btn.dataset.tab);
    });
  });

  // Products
  $('openAddProductBtn').addEventListener('click', openAddProductModal);
  $('productForm').addEventListener('submit', handleProductSubmit);
  $('prodPurchase').addEventListener('input', updateMarginHint);
  $('prodSelling').addEventListener('input', updateMarginHint);
  ['prodSearch', 'prodCategoryFilter', 'prodStatusFilter', 'prodSort'].forEach((id) => {
    $(id).addEventListener('input', renderProducts);
    $(id).addEventListener('change', renderProducts);
  });
  $('exportProductsBtn').addEventListener('click', () => {
    downloadCSV(
      'stockify360-products.csv',
      ['ID', 'Name', 'Category', 'Unit', 'Purchase Price', 'Selling Price', 'Quantity', 'Expiry Date', 'Status'],
      state.products.map((p) => [p.id, p.name, p.category, p.unit, p.purchasePrice, p.sellingPrice, p.quantity, p.expiryDate || '', getStockStatus(p).label])
    );
  });

  // Smart Inventory: Segmented Stock In/Out
  document.querySelectorAll('#stockAdjustForm .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#stockAdjustForm .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      $('adjType').value = btn.dataset.type;
      updateAdjustPreview();
    });
  });
  $('adjProduct').addEventListener('change', updateAdjustPreview);
  $('adjQty').addEventListener('input', updateAdjustPreview);
  $('stockAdjustForm').addEventListener('submit', handleStockAdjustSubmit);
  $('moveSearch').addEventListener('input', renderMovementsTab);
  $('moveTypeFilter').addEventListener('change', renderMovementsTab);

  // Billing (POS)
  $('posSearch').addEventListener('input', renderBilling);
  $('posCustomerSelect').addEventListener('change', () => {
    $('posNewCustFields').hidden = $('posCustomerSelect').value !== 'NEW';
  });
  $('posDiscount').addEventListener('input', renderCart);
  $('posGst').addEventListener('change', renderCart);
  document.querySelectorAll('.pay-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.pay-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      posPaymentMethod = btn.dataset.pay;
    });
  });
  $('clearCartBtn').addEventListener('click', () => {
    if (!cart.length) return;
    cart = [];
    updateBadgesAndNotifications();
    renderBilling();
    showToast('Cart cleared.', 'info');
  });
  $('completeBillBtn').addEventListener('click', completeBill);

  // Sales
  ['salesSearch', 'salesPeriodFilter', 'salesPaymentFilter'].forEach((id) => {
    $(id).addEventListener('input', renderSales);
    $(id).addEventListener('change', renderSales);
  });
  $('exportSalesBtn').addEventListener('click', () => {
    downloadCSV(
      'stockify360-sales.csv',
      ['Bill No', 'Date', 'Customer', 'Phone', 'Payment', 'Subtotal', 'Discount', 'GST', 'Grand Total', 'Profit'],
      state.sales.map((s) => [s.billNo, fmtDateTime(s.date), s.customerName, s.customerPhone, s.paymentMethod, s.subtotal, s.discountAmount, s.gstAmount, s.grandTotal, s.profit])
    );
  });

  // Customers
  $('openAddCustomerBtn').addEventListener('click', openAddCustomerModal);
  $('customerForm').addEventListener('submit', handleCustomerSubmit);
  $('custSearch').addEventListener('input', renderCustomers);
  $('histStartBillBtn').addEventListener('click', () => {
    closeModal('customerHistoryModal');
    switchView('billing');
    if (activeHistoryCustomerId) {
      $('posCustomerSelect').value = activeHistoryCustomerId;
      $('posNewCustFields').hidden = true;
    }
  });

  // Reports
  document.querySelectorAll('#reportPeriodBtns .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#reportPeriodBtns .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      reportPeriod = btn.dataset.period;
      renderReports();
    });
  });
  $('printReportBtn').addEventListener('click', () => {
    document.body.classList.add('printing-report');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-report'), 300);
  });

  // Receipt Print
  $('printReceiptBtn').addEventListener('click', () => {
    document.body.classList.add('printing-receipt');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-receipt'), 300);
  });

  // Settings
  $('settingsForm').addEventListener('submit', handleSettingsSubmit);

  // Confirm modal
  $('confirmOkBtn').addEventListener('click', () => {
    closeModal('confirmModal');
    if (typeof confirmCallback === 'function') {
      const fn = confirmCallback;
      confirmCallback = null;
      fn();
    }
  });

  // Modal close buttons & backdrop click
  document.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-close-modal]');
    if (closeBtn) {
      closeModal(closeBtn.dataset.closeModal);
      return;
    }
    if (e.target.classList.contains('modal-backdrop')) {
      e.target.hidden = true;
      return;
    }

    // Delegated navigation links & KPI cards
    const gotoEl = e.target.closest('[data-goto]');
    if (gotoEl && !e.target.closest('button[data-view-receipt], button[data-quick-restock]')) {
      const view = gotoEl.dataset.goto;
      const filter = gotoEl.dataset.filter;
      if (view === 'inventory' && filter) {
        switchView('inventory', { tab: 'alerts' });
      } else {
        switchView(view);
      }
      return;
    }

    // Dashboard quick actions
    const qa = e.target.closest('[data-action]');
    if (qa) {
      const action = qa.dataset.action;
      if (action === 'goto-billing') switchView('billing');
      if (action === 'open-add-product') openAddProductModal();
      if (action === 'goto-stock-in') switchView('inventory', { tab: 'adjust' });
      if (action === 'goto-reports') switchView('reports');
      return;
    }

    // Delegated product actions
    const editProd = e.target.closest('[data-edit-product]');
    if (editProd) { openEditProductModal(editProd.dataset.editProduct); return; }

    const delProd = e.target.closest('[data-delete-product]');
    if (delProd) { confirmDeleteProduct(delProd.dataset.deleteProduct); return; }

    const quickRestock = e.target.closest('[data-quick-restock]');
    if (quickRestock) {
      $('notifDropdown').hidden = true;
      switchView('inventory', { tab: 'adjust' });
      renderAdjustTab(quickRestock.dataset.quickRestock);
      return;
    }

    const autoRestock = e.target.closest('[data-auto-restock]');
    if (autoRestock) {
      const id = autoRestock.dataset.autoRestock;
      const addQty = parseInt(autoRestock.dataset.addQty, 10) || 15;
      const p = state.products.find((x) => x.id === id);
      if (p) {
        const prev = p.quantity;
        p.quantity += addQty;
        logMovement(p, 'IN', addQty, prev, p.quantity, 'Smart Restock Suggestion');
        saveState();
        refreshAll();
        showToast(`Restocked +${addQty} ${p.unit} of "${p.name}".`);
      }
      return;
    }

    const clearExp = e.target.closest('[data-clear-expired]');
    if (clearExp) {
      const p = state.products.find((x) => x.id === clearExp.dataset.clearExpired);
      if (p && p.quantity > 0) {
        openConfirm(
          'Remove Expired Stock',
          `Remove all ${p.quantity} expired ${p.unit} of "${p.name}" from inventory? This will be logged in stock movement history.`,
          () => {
            const prev = p.quantity;
            p.quantity = 0;
            logMovement(p, 'OUT', prev, prev, 0, 'Expired stock removal');
            saveState();
            refreshAll();
            showToast(`Removed ${prev} expired ${p.unit} of "${p.name}".`, 'info');
          },
          'Remove Stock'
        );
      }
      return;
    }

    // POS Category chips & cart buttons
    const posCat = e.target.closest('[data-pos-cat]');
    if (posCat) {
      posSelectedCategory = posCat.dataset.posCat;
      renderBilling();
      return;
    }

    const addCartBtn = e.target.closest('[data-add-cart]');
    if (addCartBtn) { addToCart(addCartBtn.dataset.addCart); return; }

    const incBtn = e.target.closest('[data-cart-inc]');
    if (incBtn) {
      const item = cart.find((c) => c.productId === incBtn.dataset.cartInc);
      if (item) updateCartQty(item.productId, item.qty + 1);
      return;
    }
    const decBtn = e.target.closest('[data-cart-dec]');
    if (decBtn) {
      const item = cart.find((c) => c.productId === decBtn.dataset.cartDec);
      if (item) updateCartQty(item.productId, item.qty - 1);
      return;
    }
    const remBtn = e.target.closest('[data-cart-rem]');
    if (remBtn) { updateCartQty(remBtn.dataset.cartRem, 0); return; }

    // Receipts
    const viewReceipt = e.target.closest('[data-view-receipt]');
    if (viewReceipt) { showReceiptModal(viewReceipt.dataset.viewReceipt); return; }

    // Customers
    const viewCust = e.target.closest('[data-view-customer]');
    if (viewCust) { openCustomerHistory(viewCust.dataset.viewCustomer); return; }

    const editCust = e.target.closest('[data-edit-customer]');
    if (editCust) { openEditCustomerModal(editCust.dataset.editCustomer); return; }

    const delCust = e.target.closest('[data-delete-customer]');
    if (delCust) {
      const c = state.customers.find((x) => x.id === delCust.dataset.deleteCustomer);
      if (c) {
        openConfirm(
          'Delete Customer',
          `Delete "${c.name}" from the customer directory? Their historical sales invoices will be preserved.`,
          () => {
            state.customers = state.customers.filter((x) => x.id !== c.id);
            saveState();
            refreshAll();
            showToast(`Deleted customer "${c.name}".`, 'info');
          },
          'Delete'
        );
      }
    }
  });

  // Direct numeric input inside cart stepper
  $('cartItemsList').addEventListener('change', (e) => {
    const inp = e.target.closest('[data-cart-input]');
    if (inp) updateCartQty(inp.dataset.cartInput, inp.value);
  });

  // Escape key closes modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop').forEach((m) => { m.hidden = true; });
      $('notifDropdown').hidden = true;
    }
  });
}

/* ==========================================================
   INIT APP
   ========================================================== */
function init() {
  state = loadState();
  populateCategorySelects();
  $('posGst').value = String(state.settings.defaultGst ?? 5);
  updateDateChip();
  bindEvents();
  refreshAll();
}

document.addEventListener('DOMContentLoaded', init);
