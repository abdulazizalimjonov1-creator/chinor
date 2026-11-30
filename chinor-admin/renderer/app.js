'use strict';
/* Chinor — boshqaruv paneli. Jonli ma'lumot serverdan (window.chinor bridge). */

const api = window.chinor;
const $ = (id) => document.getElementById(id);

// ── State ──────────────────────────────────────────────────────────────────
const S = {
  serverUrl: '',
  admin: null,
  // Bo'lim-bo'lim ruxsatlar (serverdan). null — eski server yoki
  // aniqlanmagan: o'shanda hamma bo'lim ochiq (eski xulq-atvor).
  perms: null,
  glavniy: false,
  usdRate: 12500,
  module: 'hisobotlar',
  tabs: [],          // [{key, title, closable, render}]
  activeTab: '',
};

// ── Formatlash / yordamchilar ───────────────────────────────────────────────
const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = (n) => nf.format(Math.round((Number(n) || 0) * 1000) / 1000);
const int = (n) => nf0.format(Math.round(Number(n) || 0));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function toast(msg, ms = 2600) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}

// Tashkent (UTC+5) vaqti — server formatida
function tashkentNow() { return new Date(Date.now() + 5 * 3600 * 1000); }
function ymd(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}
// "YYYY-MM-DD HH:MM:SS" sotuv created_at'ini Date'ga (UTC sifatida) o'qish
function parseSaleTs(s) {
  if (!s) return null;
  const m = String(s).match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
}

// ── SVG grafiklar (tashqi kutubxonasiz) ──────────────────────────────────────
// Interaktiv ko'p-chiziqli grafik (sichqoncha ostida qiymatni ko'rsatadi).
// series: [{ name, color, values:[Number], fill? }] — barchasi bir xil uzunlik.
let _chartSeq = 0;
const _chartData = {};
function multiLineChart(labels, series, opts = {}) {
  const W = opts.width || 920, H = opts.height || 320;
  const padL = 66, padR = 18, padT = 18, padB = 52;
  const n = labels.length;
  if (!n || !series.length) return `<div class="chart-empty">Ma'lumot yo'q</div>`;
  const allVals = [];
  series.forEach((s) => s.values.forEach((v) => allVals.push(v)));
  let max = Math.max(0, ...allVals), min = Math.min(0, ...allVals);
  if (max === min) max = min + 1;
  const ph = H - padT - padB, pw = W - padL - padR;
  const X = (i) => padL + (n === 1 ? pw / 2 : (i / (n - 1)) * pw);
  const Y = (v) => padT + ph - ((v - min) / (max - min)) * ph;

  let grid = '', ylab = '';
  for (let i = 0; i <= 4; i++) {
    const v = min + (i / 4) * (max - min), yy = Y(v);
    grid += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="#eef1f7" stroke-width="1"/>`;
    ylab += `<text x="${padL - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#9aa3bd">${int(v)}</text>`;
  }
  const zeroY = Y(0);
  grid += `<line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" stroke="#d7ddee" stroke-width="1"/>`;

  let paths = '';
  series.forEach((s) => {
    const pts = s.values.map((v, i) => `${X(i)},${Y(v)}`).join(' ');
    if (s.fill) {
      const area = `${X(0)},${zeroY} ${pts} ${X(n - 1)},${zeroY}`;
      paths += `<polygon points="${area}" fill="${s.fill}"/>`;
    }
    paths += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
    if (n <= 70) s.values.forEach((v, i) => { paths += `<circle cx="${X(i)}" cy="${Y(v)}" r="2.2" fill="${s.color}"/>`; });
  });

  let xlab = '';
  const step = Math.max(1, Math.ceil(n / 10));
  labels.forEach((lb, i) => {
    if (i % step === 0 || i === n - 1) {
      xlab += `<text x="${X(i)}" y="${H - 24}" text-anchor="middle" font-size="10" fill="#9aa3bd" transform="rotate(35 ${X(i)} ${H - 24})">${esc(lb)}</text>`;
    }
  });

  // Hover uchun: vertikal chiziq + har seriya bo'yicha belgilangan nuqta (boshda yashirin)
  const cross = `<line class="chart-cross" x1="0" y1="${padT}" x2="0" y2="${padT + ph}" stroke="#9aa3bd" stroke-width="1" stroke-dasharray="4 3" style="display:none"/>`;
  let hdots = '';
  series.forEach((s) => {
    hdots += `<circle class="chart-hdot" cx="0" cy="0" r="4.6" fill="${s.color}" stroke="#fff" stroke-width="1.6" style="display:none"/>`;
  });

  const id = 'ch' + (++_chartSeq);
  _chartData[id] = {
    W, padL, pw, n,
    xs: labels.map((_, i) => X(i)),
    ys: series.map((s) => s.values.map((v) => Y(v))),
    labels,
    series: series.map((s) => ({ name: s.name, color: s.color, values: s.values })),
  };

  return `<div class="chart-wrap" data-chart="${id}">
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      ${grid}${paths}${ylab}${xlab}${cross}${hdots}
    </svg>
    <div class="chart-legend">${series.map((s) => `<span class="cl-item"><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>
    <div class="chart-tip hidden"></div>
  </div>`;
}

// multiLineChart bilan chizilgan grafiklarga hover hodisalarini ulaydi.
function bindCharts(root) {
  root.querySelectorAll('.chart-wrap[data-chart]').forEach((wrap) => {
    const d = _chartData[wrap.dataset.chart];
    if (!d) return;
    delete _chartData[wrap.dataset.chart];   // xotirani bo'shatamiz (d closure'da qoladi)
    const svg = wrap.querySelector('svg');
    const tip = wrap.querySelector('.chart-tip');
    const cross = svg.querySelector('.chart-cross');
    const hdots = Array.from(svg.querySelectorAll('.chart-hdot'));

    function locate(clientX) {
      const r = svg.getBoundingClientRect();
      const vx = (clientX - r.left) / r.width * d.W;
      let i = d.n === 1 ? 0 : Math.round((vx - d.padL) / d.pw * (d.n - 1));
      return Math.max(0, Math.min(d.n - 1, i));
    }
    function show(i, clientX, clientY) {
      const cx = d.xs[i];
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.style.display = '';
      hdots.forEach((dot, si) => {
        dot.setAttribute('cx', cx); dot.setAttribute('cy', d.ys[si][i]); dot.style.display = '';
      });
      tip.innerHTML = `<div class="ct-h">${esc(d.labels[i])}</div>` + d.series.map((s) =>
        `<div class="ct-row"><i style="background:${s.color}"></i><span>${esc(s.name)}</span><b>${money(s.values[i])}</b></div>`).join('');
      tip.classList.remove('hidden');
      const wr = wrap.getBoundingClientRect();
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      let left = clientX - wr.left + 14, top = clientY - wr.top + 14;
      if (left + tw > wr.width) left = clientX - wr.left - tw - 14;
      if (left < 0) left = 6;
      if (top + th > wr.height) top = wr.height - th - 6;
      if (top < 0) top = 6;
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    }
    function hide() {
      cross.style.display = 'none';
      hdots.forEach((dot) => { dot.style.display = 'none'; });
      tip.classList.add('hidden');
    }
    svg.addEventListener('mousemove', (e) => show(locate(e.clientX), e.clientX, e.clientY));
    svg.addEventListener('mouseleave', hide);
  });
}

function barChart(bars, opts = {}) {
  // bars: [{label, value}]
  const W = opts.width || 600, H = opts.height || 260;
  const padL = 56, padR = 12, padT = 12, padB = 40;
  if (!bars.length || bars.every((b) => !b.value)) return `<div class="chart-empty">Ma'lumot yo'q</div>`;
  const max = Math.max(1, ...bars.map((b) => b.value));
  const ph = H - padT - padB, pw = W - padL - padR;
  const bw = pw / bars.length;
  const y = (v) => padT + ph - (v / max) * ph;

  let grid = '', ylab = '';
  for (let i = 0; i <= 4; i++) {
    const v = (i / 4) * max, yy = y(v);
    grid += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="#eef1f7"/>`;
    ylab += `<text x="${padL - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#9aa3bd">${int(v)}</text>`;
  }
  let rects = '', xlab = '';
  bars.forEach((b, i) => {
    const bx = padL + i * bw + bw * 0.18;
    const w = bw * 0.64;
    const by = y(b.value), bh = padT + ph - by;
    rects += `<rect x="${bx}" y="${by}" width="${w}" height="${Math.max(0, bh)}" rx="4" fill="#2d9142"/>`;
    xlab += `<text x="${padL + i * bw + bw / 2}" y="${H - 16}" text-anchor="middle" font-size="10" fill="#9aa3bd" transform="rotate(30 ${padL + i * bw + bw / 2} ${H - 16})">${esc(b.label)}</text>`;
  });
  return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${grid}${rects}${ylab}${xlab}</svg>`;
}

// ── Boot ─────────────────────────────────────────────────────────────────────
async function boot() {
  const st = await api.getState();
  S.serverUrl = st.serverUrl || '';
  S.perms = Array.isArray(st.perms) ? st.perms : null;
  S.glavniy = !!st.glavniy;
  $('serverInput').value = S.serverUrl;
  if (st.version) { const v = $('appVer'); if (v) v.textContent = 'v ' + st.version; }
  if (st.token && !st.loggedOut) {
    // Tokenni tekshiramiz
    S.admin = st.admin; S.usdRate = st.usdRate || 12500;
    const r = await api.getStats();
    if (r.ok) { enterApp(); return; }
    if (r.authRequired) { /* login kerak */ }
    else {
      // Internet yo'q (server javob bermadi), lekin avval kirilgan — dasturni
      // ochamiz: kameralar lokal tarmoqdan ishlaydi, qolgan bo'limlar internet
      // qaytgach o'zi ishlaydi.
      enterApp('kameralar');
      toast('📡 Internet yo\'q — kameralar lokal tarmoqdan ishlayapti', 5000);
      return;
    }
  }
  showLogin();
}

// Login oynasidan to'g'ridan-to'g'ri kameralarga (internetsiz, loginsiz).
// Kassada turgan xodim uchun: FAQAT KO'RISH — boshqa bo'limlar yashirin,
// kamera qo'shish/tahrirlash/o'chirish yo'q (buning uchun login kerak).
function camsOffline() {
  S.camsViewOnly = true;
  S.perms = ['cams'];
  S.glavniy = false;
  S.admin = { name: 'Kassa (ko\'rish)' };
  enterApp('kameralar');
}

function showLogin() {
  $('app').classList.add('hidden');
  $('loginScreen').classList.remove('hidden');
  $('loginInput').focus();
}

async function doLogin() {
  const login = $('loginInput').value.trim();
  const pass = $('passInput').value.trim();
  const server = $('serverInput').value.trim();
  const errEl = $('loginErr');
  errEl.textContent = '';
  if (!login || !pass) { errEl.textContent = 'Login va parolni kiriting'; return; }
  const btn = $('loginBtn');
  btn.disabled = true; btn.textContent = 'Kirilyapti...';
  const r = await api.login(server, login, pass);
  btn.disabled = false; btn.textContent = 'Kirish';
  if (!r.ok) { errEl.textContent = r.error || 'Kirish amalga oshmadi'; return; }
  S.camsViewOnly = false;
  S.admin = r.admin; S.usdRate = r.usdRate || 12500;
  S.perms = Array.isArray(r.perms) ? r.perms : null;
  S.glavniy = !!r.glavniy;
  S.serverUrl = server || S.serverUrl;
  enterApp();
}

function enterApp(mod) {
  $('loginScreen').classList.add('hidden');
  $('app').classList.remove('hidden');
  const name = (S.admin && S.admin.name) || 'Admin';
  $('adminName').textContent = name;
  $('adminAva').textContent = (name[0] || 'A').toUpperCase();
  renderNav();
  selectModule(typeof mod === 'string' && mod ? mod : 'hisobotlar');
}

async function doLogout() {
  if (S.camsViewOnly) {
    // Kassa rejimidan chiqish — server sessiyasiga tegmaymiz
    camGridStop(); camClose();
    S.camsViewOnly = false;
    const st = await api.getState();
    S.perms = Array.isArray(st.perms) ? st.perms : null;
    S.glavniy = !!st.glavniy;
    S.admin = null; S.tabs = []; S.activeTab = '';
    showLogin();
    return;
  }
  await api.logout();
  S.admin = null; S.tabs = []; S.activeTab = '';
  showLogin();
}

// ── Sidebar ───────────────────────────────────────────────────────────────
const MODULES = [
  { key: 'hisobotlar', label: 'Hisobotlar', icon: 'M3 13h4v8H3zM10 3h4v18h-4zM17 9h4v12h-4z' },
  { key: 'tovarlar', label: 'Tovarlar', icon: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0' },
  { key: 'ombor', label: 'Ombor', icon: 'M21 8 12 3 3 8v13h18zM3 8l9 5 9-5M9 21v-6h6v6' },
  { key: 'moliya', label: 'Moliya', icon: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6' },
  { key: 'xodimlar', label: 'Xodimlar', icon: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
  { key: 'mijozlar', label: 'Mijozlar', icon: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
  { key: 'kameralar', label: 'Kameralar', icon: 'M23 7l-7 5 7 5zM14 5H3a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z' },
  { key: 'sozlamalar', label: 'Sozlamalar', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' },
];

// Xodimda shu ruxsat bormi? Ro'yxat kelmagan bo'lsa (eski server) —
// hammasi ochiq, ilgarigidek. Bosh adminga har doim ochiq.
function ruxsat(key) {
  if (!key) return true;
  if (S.glavniy || !Array.isArray(S.perms)) return true;
  return S.perms.includes(key);
}

// Modul ko'rinadimi: ichidagi bo'limlardan HECH BO'LMASA bittasiga
// ruxsat bo'lsa ko'rinadi.
const MODULE_PERMS = {
  hisobotlar: ['stats', 'receipts', 'sales_history', 'ai_analytics', 'export', 'orders'],
  tovarlar:   ['products_view', 'products_edit', 'categories', 'pricetags', 'guides'],
  ombor:      ['products_qty', 'suppliers', 'low_stock', 'reorder'],
  moliya:     ['cash', 'stats', 'turnover'],
  xodimlar:   ['staff'],
  mijozlar:   ['clients_view', 'debt'],
  kameralar:  ['cams'],
  sozlamalar: ['settings'],
};

function modulKorinadi(key) {
  const kerak = MODULE_PERMS[key];
  if (!kerak || S.glavniy || !Array.isArray(S.perms)) return true;
  return kerak.some((k) => S.perms.includes(k));
}

function renderNav() {
  const nav = $('nav');
  nav.innerHTML = MODULES.filter((m) => modulKorinadi(m.key)).map((m) => `
    <button class="nav-item${m.key === S.module ? ' active' : ''}" data-mod="${m.key}">
      <svg class="ico" viewBox="0 0 24 24"><path d="${m.icon}"/></svg>${m.label}
    </button>`).join('');
  nav.querySelectorAll('.nav-item').forEach((b) =>
    b.addEventListener('click', () => selectModule(b.dataset.mod)));
}

// ── Tab tizimi ──────────────────────────────────────────────────────────────
function selectModule(mod) {
  if (!modulKorinadi(mod)) {
    const birinchi = MODULES.find((m) => modulKorinadi(m.key));
    mod = birinchi ? birinchi.key : mod;
  }
  S.module = mod;
  renderNav();
  // Har modul o'z "menyu" tab'i bilan boshlanadi
  S.tabs = [{ key: mod + ':menu', title: moduleTitle(mod), closable: false, render: () => renderModuleMenu(mod) }];
  S.activeTab = S.tabs[0].key;
  renderTabs();
  renderActive();
}

function moduleTitle(mod) {
  return ({ hisobotlar: 'Hisobotlar menyusi', tovarlar: 'Tovarlar menyusi', ombor: 'Ombor', moliya: 'Moliya', xodimlar: 'Xodimlar', mijozlar: 'Mijozlar', kameralar: 'Kameralar', sozlamalar: 'Sozlamalar' })[mod] || mod;
}

function openTab(key, title, render) {
  const existing = S.tabs.find((t) => t.key === key);
  if (!existing) S.tabs.push({ key, title, closable: true, render });
  S.activeTab = key;
  renderTabs();
  renderActive();
}

function closeTab(key) {
  const i = S.tabs.findIndex((t) => t.key === key);
  if (i < 0) return;
  S.tabs.splice(i, 1);
  if (S.activeTab === key) S.activeTab = S.tabs[Math.max(0, i - 1)].key;
  renderTabs();
  renderActive();
}

function renderTabs() {
  const strip = $('tabStrip');
  strip.innerHTML = S.tabs.map((t) => `
    <button class="tab${t.key === S.activeTab ? ' active' : ''}" data-key="${t.key}">
      <span>${esc(t.title)}</span>
      ${t.closable ? `<span class="tab-x" data-close="${t.key}">✕</span>` : ''}
    </button>`).join('');
  strip.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', (e) => {
    const close = e.target.closest('[data-close]');
    if (close) { closeTab(close.dataset.close); return; }
    S.activeTab = b.dataset.key; renderTabs(); renderActive();
  }));
}

function renderActive() {
  const tab = S.tabs.find((t) => t.key === S.activeTab);
  if (tab) tab.render($('content'));
}

// ── Modul menyulari (tile'lar) ───────────────────────────────────────────────
function tilesHtml(items) {
  return `<div class="tiles">${items.filter((it) => ruxsat(it.perm)).map((it) => `
    <button class="tile${it.soon ? ' soon' : ''}" data-tile="${it.key}">
      <svg class="ico" viewBox="0 0 24 24"><path d="${it.icon}"/></svg>
      <span>${esc(it.label)}${it.soon ? ' <small>(tez orada)</small>' : ''}</span>
    </button>`).join('')}</div>`;
}

function renderModuleMenu(mod) {
  const c = $('content');
  if (mod === 'hisobotlar') {
    c.innerHTML = tilesHtml([
      { key: 'sotuvlar', perm: 'stats', label: 'Sotuvlar hisoboti', icon: 'M3 3v18h18M7 14l4-4 3 3 5-6' },
      { key: 'cheklar', perm: 'receipts', label: 'Cheklar', icon: 'M6 2h9l3 3v17l-2-1-2 1-2-1-2 1-2-1-2 1V4a2 2 0 0 1 2-2zM9 8h6M9 12h6M9 16h4' },
      { key: 'online', perm: 'orders', label: 'Online savdo', icon: 'M2 3h20v14H2zM8 21h8M12 17v4M6 8l3 3 3-4 3 3' },
      { key: 'ai', perm: 'ai_analytics', label: 'AI analitika', icon: 'M12 2a5 5 0 0 1 5 5v1a4 4 0 0 1 0 8v1a5 5 0 0 1-10 0v-1a4 4 0 0 1 0-8V7a5 5 0 0 1 5-5zM9 12h6' },
      { key: 'export', perm: 'export', label: 'Eksport (Excel)', icon: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3' },
    ]);
    bindTiles(c, {
      sotuvlar: () => openTab('rep:sotuvlar', 'Sotuvlar hisoboti', renderSalesReport),
      cheklar: () => openTab('rep:cheklar', 'Cheklar', renderReceipts),
      online: () => openTab('rep:online', 'Online savdo', renderOnlineReport),
      ai: () => openTab('rep:ai', 'AI analitika', renderAiAnalytics),
      export: () => openTab('rep:export', 'Eksport', renderExport),
    });
  } else if (mod === 'tovarlar') {
    c.innerHTML = tilesHtml([
      { key: 'list', perm: 'products_view', label: 'Tovarlar', icon: 'M3 6h18M3 12h18M3 18h18' },
      { key: 'cat', perm: 'categories', label: 'Kategoriyalar', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
      { key: 'fast', label: 'Tez sotiladigan', icon: 'M13 2 3 14h7l-1 8 10-12h-7z', soon: true },
      { key: 'kg', label: 'Kiloli tovarlar', icon: 'M12 3a3 3 0 0 0-3 3h6a3 3 0 0 0-3-3zM5 6h14l2 15H3z', soon: true },
      { key: 'labels', perm: 'pricetags', label: 'Sennik chop etish', icon: 'M20 12V8a2 2 0 0 0-2-2H6L2 12l4 6h12a2 2 0 0 0 2-2zM6 9h.01' },
      { key: 'labels2', perm: 'products_edit', label: "Yorliq o'qitish", icon: 'M4 4h10l6 6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM14 4v6h6M7 14h8M7 17h5' },
      { key: 'guides', perm: 'guides', label: 'Maslahatlar', icon: 'M12 2a7 7 0 0 0-4 12.7V17a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-2.3A7 7 0 0 0 12 2zM9 21h6' },
      { key: 'nophoto', perm: 'products_edit', label: 'Rasmsiz tovarlar', icon: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
      { key: 'serial', label: 'Seriyali tovarlar', icon: 'M3 6h18v12H3zM7 9v6M11 9v6M15 9v6M19 9v6', soon: true },
      { key: 'pricehist', label: 'Narxlar tarixi', icon: 'M12 8v4l3 3M3.05 11a9 9 0 1 1 .5 4', soon: true },
    ]);
    bindTiles(c, {
      list: () => openTab('tov:list', 'Tovarlar', renderProducts),
      labels: () => openTab('tov:labels', 'Sennik chop etish', renderPriceTags),
      nophoto: () => openTab('tov:nophoto', 'Rasmsiz tovarlar', renderNoPhoto),
      cat: () => openTab('tov:cat', 'Kategoriyalar', renderCategories),
      guides: () => openTab('tov:guides', 'Maslahatlar', renderGuides),
      labels2: () => openTab('tov:labels2', "Yorliq o'qitish", renderLabels),
    });
  } else if (mod === 'ombor') {
    c.innerHTML = tilesHtml([
      { key: 'prixod', perm: 'products_qty', label: 'Tovar prixod (kirim)', icon: 'M21 8 12 3 3 8v13h18zM3 8l9 5 9-5M12 22v-9M12 13l-3-2M12 13l3-2' },
      { key: 'suppliers', perm: 'suppliers', label: 'Yetkazib beruvchilar', icon: 'M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 19a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 19a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z' },
      { key: 'lowstock', perm: 'low_stock', label: 'Past qoldiq', icon: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z' },
      { key: 'reorder', perm: 'reorder', label: "Buyurtma ro'yxati", icon: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9' },
      { key: 'invent', label: 'Inventarizatsiya', icon: 'M9 11l3 3 8-8M3 6h12M3 12h6M3 18h6', soon: true },
      { key: 'writeoff', label: 'Hisobdan chiqarish', icon: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', soon: true },
    ]);
    bindTiles(c, {
      prixod: () => openTab('omb:prixod', 'Tovar prixod', renderPrixod),
      suppliers: () => openTab('omb:suppliers', 'Yetkazib beruvchilar', renderSuppliers),
      lowstock: () => openTab('omb:low', 'Past qoldiq', renderLowStock),
      reorder: () => openTab('omb:reorder', "Buyurtma ro'yxati", renderReorder),
    });
  } else if (mod === 'mijozlar') {
    c.innerHTML = tilesHtml([
      { key: 'list', perm: 'clients_view', label: "Mijozlar ro'yxati", icon: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
      { key: 'top', perm: 'clients_view', label: 'Mijozlar tahlili', icon: 'M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3' },
      { key: 'qarz', perm: 'debt', label: 'Qarzdorlar', icon: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6' },
    ]);
    bindTiles(c, {
      list: () => { renderClients._filter = ''; openTab('cli:list', 'Mijozlar', renderClients); },
      top: () => openTab('cli:top', 'Mijozlar tahlili', renderTopClients),
      qarz: () => openTab('cli:qarz', 'Qarzdorlar', renderDebtors),
    });
  } else if (mod === 'xodimlar') {
    c.innerHTML = tilesHtml([
      { key: 'list', perm: 'staff', label: "Xodimlar ro'yxati", icon: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
      { key: 'kpi', perm: 'staff', label: 'Xodimlar KPI (CRM)', icon: 'M3 3v18h18M7 14l4-4 3 3 5-6' },
    ]);
    bindTiles(c, {
      list: () => openTab('stf:list', 'Xodimlar', renderStaff),
      kpi: () => openTab('stf:kpi', 'Xodimlar KPI', renderStaffKpi),
    });
  } else if (mod === 'moliya') {
    c.innerHTML = tilesHtml([
      { key: 'kassa', perm: 'cash', label: 'Kassa harakati', icon: 'M2 7h20v12H2zM2 11h20M6 15h4' },
      { key: 'aylanma', perm: 'stats', label: 'Aylanma va foyda', icon: 'M3 3v18h18M7 14l4-4 3 3 5-6' },
    ]);
    bindTiles(c, {
      kassa: () => openTab('mol:kassa', 'Kassa harakati', renderCashMoves),
      aylanma: () => openTab('mol:aylanma', 'Aylanma va foyda', renderTurnover),
    });
  } else if (mod === 'kameralar') {
    renderCams(c);
  } else if (mod === 'sozlamalar') {
    renderSettings(c);
  } else {
    c.innerHTML = `<div class="card"><div class="card-title">${esc(moduleTitle(mod))}</div>
      <div class="chart-empty">Bu bo'lim keyingi bosqichda qo'shiladi.</div></div>`;
  }
}

function bindTiles(c, map) {
  c.querySelectorAll('.tile').forEach((b) => {
    const fn = map[b.dataset.tile];
    if (fn && !b.classList.contains('soon')) b.addEventListener('click', fn);
  });
}

// ── Yetkazib beruvchilar (suppliers) ─────────────────────────────────────────
// Kesh — mahsulot ro'yxati va yangi-tovar formasi ham ishlatadi (qayta
// yuklamaslik uchun). Yetkazib beruvchi qo'shil/o'zgarsa null qilinadi.
let _supCache = null;
async function loadSuppliers(force) {
  if (_supCache && !force) return _supCache;
  const r = await api.getSuppliers();
  if (!r.ok) { if (r.authRequired) doLogout(); return _supCache || []; }
  _supCache = r.suppliers || [];
  return _supCache;
}
function supName(id) {
  const s = (_supCache || []).find((x) => x.id === Number(id));
  return s ? s.name : '';
}
function supOptions(selId) {
  return (_supCache || [])
    .map((s) => `<option value="${s.id}"${Number(selId) === s.id ? ' selected' : ''}>${esc(s.name)}</option>`)
    .join('');
}

async function renderSuppliers(c) {
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const items = await loadSuppliers(true);
  const rows = items.map((s) => `
    <tr>
      <td>${esc(s.name)}</td>
      <td>${s.phone ? esc(s.phone) : '<span class="muted">—</span>'}</td>
      <td>${s.note ? esc(s.note) : '<span class="muted">—</span>'}</td>
      <td class="num">${int(s.product_count)}</td>
      <td class="num">${s.low_count ? `<span class="badge-low">${int(s.low_count)}</span>` : '0'}</td>
      <td class="num">
        <button class="btn-mini" data-edit="${s.id}" title="Tahrirlash">✏️</button>
        <button class="btn-mini danger" data-del="${s.id}" title="O'chirish">🗑</button>
      </td>
    </tr>`).join('');
  c.innerHTML = `
    <div class="bar-row">
      <div class="sum-chips">
        <div class="sum-chip"><div class="v">${int(items.length)}</div><div class="l">Yetkazib beruvchilar</div></div>
      </div>
      <button class="btn-soft" id="supNew">➕ Yangi yetkazib beruvchi</button>
    </div>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead><tr><th>Nomi</th><th>Telefon</th><th>Izoh</th><th class="num">Tovarlar</th><th class="num">Kam qolgan</th><th class="num">Amal</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="6"><div class="chart-empty">Yetkazib beruvchilar yo'q. «➕ Yangi» bilan qo'shing.</div></td></tr>`}</tbody>
      </table>
    </div>`;
  $('supNew').addEventListener('click', () => openSupplierModal(null, () => renderSuppliers(c)));
  c.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    openSupplierModal(items.find((x) => x.id === Number(b.dataset.edit)), () => renderSuppliers(c));
  }));
  c.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
    confirmDeleteSupplier(items.find((x) => x.id === Number(b.dataset.del)), c);
  }));
}

function openSupplierModal(sup, onSaved) {
  const edit = !!sup;
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal">
      <div class="np-head"><span>${edit ? '✏️ Yetkazib beruvchini tahrirlash' : '➕ Yangi yetkazib beruvchi'}</span><button class="np-x" id="supX">✕</button></div>
      <div class="np-body">
        <label class="np-l">Nomi *</label>
        <input id="supName" class="np-inp" type="text" placeholder="Masalan: Olmos Savdo MChJ" value="${edit ? esc(sup.name) : ''}">
        <label class="np-l">Telefon</label>
        <input id="supPhone" class="np-inp" type="text" placeholder="ixtiyoriy" value="${edit ? esc(sup.phone) : ''}">
        <label class="np-l">Izoh</label>
        <input id="supNote" class="np-inp" type="text" placeholder="ixtiyoriy" value="${edit ? esc(sup.note) : ''}">
        <div id="supMsg" class="px-msg"></div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost" id="supCancel">Bekor</button>
        <button class="btn-soft" id="supSave">Saqlash</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('supX').addEventListener('click', close);
  re('supCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  re('supName').focus();
  re('supSave').addEventListener('click', async () => {
    const name = re('supName').value.trim();
    const msg = re('supMsg');
    if (!name) { msg.className = 'px-msg err'; msg.textContent = 'Nomini kiriting'; return; }
    const btn = re('supSave'); btn.disabled = true; btn.textContent = 'Saqlanyapti…';
    const r = await api.supplierSave({ id: edit ? sup.id : 0, name, phone: re('supPhone').value.trim(), note: re('supNote').value.trim() });
    btn.disabled = false; btn.textContent = 'Saqlash';
    if (!r.ok) { if (r.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = r.error || 'Xatolik'; return; }
    _supCache = null;
    close();
    toast(edit ? '✓ Saqlandi' : `✓ «${name}» qo'shildi`);
    if (onSaved) onSaved();
  });
}

function confirmDeleteSupplier(sup, c) {
  if (!sup) return;
  const ok = window.confirm(`«${sup.name}» o'chirilsinmi?\n\nBiriktirilgan ${sup.product_count} ta tovar saqlanadi (yetkazib beruvchisiz qoladi).`);
  if (!ok) return;
  api.supplierDelete(sup.id).then((r) => {
    if (!r.ok) { if (r.authRequired) return doLogout(); toast(r.error || 'Xatolik'); return; }
    _supCache = null;
    toast('✓ Oʻchirildi');
    renderSuppliers(c);
  });
}

// ── HISOBOT: Sotuvlar ────────────────────────────────────────────────────────
async function renderSalesReport(c) {
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const range = renderSalesReport._range || 'today';

  const statsR = await api.getStats();
  if (!statsR.ok) {
    if (statsR.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(statsR.error || '')}</div>`;
    return;
  }
  const blk = range === 'month' ? statsR.month : statsR.today;
  const tashNow = tashkentNow();
  const since = range === 'month'
    ? `${ymd(tashNow).slice(0, 7)}-01 00:00:00`
    : `${ymd(tashNow)} 00:00:00`;

  const salesR = await api.getRecentSales(since);
  const sales = (salesR.ok && salesR.sales) ? salesR.sales : [];

  const revenue = blk.revenue_sum || 0;
  const profit = blk.profit_sum || 0;
  const checks = blk.sale_count || 0;
  const avg = checks ? revenue / checks : 0;

  // Grafiklar uchun real sotuvlarni filtrlash (eng eski → eng yangi).
  // total_sum/profit_sum qaytarishda allaqachon manfiy — belgi qo'shilmaydi.
  //
  // «Bu oy» rejimida har chek uchun alohida nuqta qo'yilsa, 3800+ nuqta
  // chiqadi va grafik o'qib bo'lmas holga keladi (server ham hammasini
  // bermaydi — chegara 1000 chek). Shuning uchun oylik ko'rinishda KUNLIK
  // yig'indi chiziladi: har kun bitta nuqta.
  const ordered = sales.slice().reverse();
  let labels, revVals, profVals;
  if (range === 'month') {
    // Kunlik yig'indi SERVERDAN — chek ro'yxati 1000 tada cheklangani uchun
    // undan yig'ilsa oyning faqat oxirgi bir necha kuni chiqardi.
    const sum = await api.getSalesSummary(31);
    const daily = (sum && sum.ok && Array.isArray(sum.daily))
      ? sum.daily.slice().reverse() : [];
    if (daily.length) {
      labels = daily.map((d) => String(d.day).slice(8) + '.' + String(d.day).slice(5, 7));
      revVals = daily.map((d) => Number(d.sum) || 0);
      profVals = daily.map((d) => Number(d.profit) || 0);
    } else {
      // Zaxira yo'l: eski server yoki cheklar hali yig'ilmagan.
      const byDay = new Map();
      ordered.forEach((s) => {
        const day = String(s.created_at || '').slice(0, 10);
        if (!day) return;
        const d = byDay.get(day) || { rev: 0, prof: 0 };
        d.rev += Number(s.total_sum) || 0;
        d.prof += Number(s.profit_sum) || 0;
        byDay.set(day, d);
      });
      const days = [...byDay.keys()].sort();
      labels = days.map((d) => d.slice(8) + '.' + d.slice(5, 7));
      revVals = days.map((d) => byDay.get(d).rev);
      profVals = days.map((d) => byDay.get(d).prof);
    }
  } else {
    labels = ordered.map((s) => {
      const t = parseSaleTs(s.created_at);
      return t ? `${String(t.getUTCHours() % 24).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}` : '';
    });
    revVals = ordered.map((s) => Number(s.total_sum) || 0);
    profVals = ordered.map((s) => Number(s.profit_sum) || 0);
  }

  // To'lov turlari. Server endi paid_* qismlarni ham yuboradi — aralash (split)
  // chekning har qismi o'z chelagiga tushadi. Qismlar bo'lmasa (eski server)
  // payment label bo'yicha zaxira yo'l ishlaydi.
  const pay = { cash: 0, card: 0, click: 0, qarz: 0 };
  sales.forEach((s) => {
    const v = s.total_sum || 0;
    if (s.is_return || s.is_internal) return;
    if (s.payment === 'qarz' || s.is_nasiya) { pay.qarz += v; return; }
    const hasParts = (Number(s.paid_cash) || 0) + (Number(s.paid_card) || 0) +
                     (Number(s.paid_other) || 0) + (Number(s.debt_part) || 0) > 0;
    if (hasParts) {
      pay.cash += Number(s.paid_cash) || 0;
      pay.card += Number(s.paid_card) || 0;
      pay.click += Number(s.paid_other) || 0;
      pay.qarz += Number(s.debt_part) || 0;
    } else if (s.payment === 'cash') pay.cash += v;
    else if (s.payment === 'card') pay.card += v;
    else if (s.payment === 'click') pay.click += v;
  });
  // To'lov turlari: server endi aniq yig'indini beradi (`/api/stats`), u
  // butun davrni qamraydi. Chek ro'yxatidan yig'ish esa 1000 ta bilan
  // cheklangan edi — oylik ko'rinishda yarim rasm chiqardi.
  const hasServerPay = ['cash_sum', 'card_sum', 'click_sum', 'nasiya_sum']
    .some((k) => Number(blk[k]) > 0);
  if (hasServerPay) {
    pay.cash = Number(blk.cash_sum) || 0;
    pay.card = Number(blk.card_sum) || 0;
    pay.click = Number(blk.click_sum) || 0;
    pay.qarz = Number(blk.nasiya_sum) || 0;
  }
  const payRows = [
    { name: 'Naqd', v: pay.cash }, { name: 'Karta', v: pay.card },
    { name: 'Click', v: pay.click }, { name: 'Qarz', v: pay.qarz },
  ];
  const payMax = Math.max(1, ...payRows.map((r) => r.v));
  const payTotal = payRows.reduce((a, r) => a + r.v, 0);

  // Soat bo'yicha
  const byHour = new Array(24).fill(0);
  sales.forEach((s) => {
    if (s.is_return) return;
    const t = parseSaleTs(s.created_at);
    if (t) byHour[t.getUTCHours()] += (s.total_sum || 0);
  });
  const hourBars = byHour.map((v, h) => ({ label: `${String(h).padStart(2, '0')}:00`, value: v }))
    .filter((b, h) => h >= 6 && h <= 23);

  // Hafta kuni bo'yicha
  const wd = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
  const byWd = new Array(7).fill(0);
  sales.forEach((s) => {
    if (s.is_return) return;
    const t = parseSaleTs(s.created_at);
    if (t) byWd[t.getUTCDay()] += (s.total_sum || 0);
  });
  const wdOrder = [1, 2, 3, 4, 5, 6, 0];
  const wdBars = wdOrder.map((i) => ({ label: wd[i], value: byWd[i] }));

  c.innerHTML = `
    <div class="filters">
      <button class="btn-soft${range === 'today' ? '' : ' ghost'}" data-range="today">Bugun</button>
      <button class="btn-soft${range === 'month' ? '' : ' ghost'}" data-range="month">Bu oy</button>
      <div class="filter"><label>Davr</label><span>${range === 'month' ? esc(statsR.month_label || '') : esc(ymd(tashNow))}</span></div>
    </div>

    <div class="kpi-wrap"><div class="kpi-grid">
      <div class="kpi lead"><div class="kpi-head">${range === 'month' ? 'Bu oy' : 'Bugun'}</div><div class="kpi-sub">${range === 'month' ? esc(statsR.month_label || '') : esc(ymd(tashNow))}</div></div>
      <div class="kpi"><div class="kpi-val">${money(revenue)}</div><div class="kpi-lbl">Tushum</div></div>
      <div class="kpi"><div class="kpi-val green">${money(profit)}</div><div class="kpi-lbl">Foyda</div></div>
      <div class="kpi"><div class="kpi-val">${int(checks)}</div><div class="kpi-lbl">Cheklar</div></div>
      <div class="kpi"><div class="kpi-val">${money(avg)}</div><div class="kpi-lbl">O'rtacha chek</div></div>
    </div></div>

    <div class="card">
      <div class="card-title">Sotuvlar</div>
      ${multiLineChart(labels, [
        { name: 'Tushum', color: '#2f6bff', values: revVals, fill: 'rgba(47,107,255,.10)' },
        { name: 'Foyda', color: '#1faa53', values: profVals },
      ])}
    </div>

    <div class="card">
      <div class="card-title">To'lov turlari bo'yicha sotuvlar</div>
      <div class="paybars">
        ${payRows.map((r) => `
          <div class="paybar-row">
            <div class="paybar-name">${r.name}</div>
            <div class="paybar-track"><div class="paybar-fill" style="width:${(r.v / payMax) * 100}%"></div></div>
            <div class="paybar-val">${money(r.v)}</div>
          </div>`).join('')}
      </div>
      <div class="paybar-total">Jami: ${money(payTotal)}</div>
    </div>

    <div class="card-row">
      <div class="card"><div class="card-title">Soatlar bo'yicha to'lovlar</div>${barChart(hourBars, { width: 560 })}</div>
      <div class="card"><div class="card-title">Hafta kunlari bo'yicha to'lovlar</div>${barChart(wdBars, { width: 560 })}</div>
    </div>`;

  bindCharts(c);
  c.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    renderSalesReport._range = b.dataset.range;
    renderSalesReport(c);
  }));
}

// ── HISOBOT: Online savdo (Telegram Mini App buyurtmalari) ───────────────────
async function renderOnlineReport(c) {
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.getOrders();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  const items = r.items || [];
  const total = items.reduce((a, o) => a + (o.total || 0), 0);
  const byStatus = {};
  items.forEach((o) => { const k = o.status || 'yangi'; byStatus[k] = (byStatus[k] || 0) + 1; });

  const statusPill = (s) => {
    const k = (s || '').toLowerCase();
    if (k.includes('bajar') || k.includes('yakun') || k.includes('done') || k.includes('complete')) return 'green';
    if (k.includes('bekor') || k.includes('cancel') || k.includes('rad')) return 'red';
    if (k.includes('jarayon') || k.includes('process') || k.includes('qabul')) return 'blue';
    return 'gold';
  };

  c.innerHTML = `
    <div class="sum-chips">
      <div class="sum-chip"><div class="v">${int(items.length)}</div><div class="l">Buyurtmalar (so'nggi)</div></div>
      <div class="sum-chip"><div class="v">${money(total)}</div><div class="l">Umumiy summa</div></div>
      ${Object.entries(byStatus).map(([k, v]) => `<div class="sum-chip"><div class="v">${int(v)}</div><div class="l">${esc(k)}</div></div>`).join('')}
    </div>
    <div class="card" style="padding:0">
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>№</th><th>Mijoz</th><th>Telefon</th><th class="num">Summa</th><th>Holat</th><th>Vaqt</th></tr></thead>
          <tbody>
            ${items.length ? items.map((o) => `
              <tr>
                <td>#${esc(o.id)}</td>
                <td>${esc(o.shop_name || '—')}</td>
                <td>${esc(o.phone || '—')}</td>
                <td class="num">${money(o.total)}</td>
                <td><span class="pill ${statusPill(o.status)}">${esc(o.status || 'yangi')}</span></td>
                <td>${esc(o.created_at || '')}</td>
              </tr>`).join('')
              : `<tr><td colspan="6"><div class="chart-empty">Online buyurtmalar yo'q</div></td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

// ── Tovarlar ro'yxati (qidiruv + joyida tahrirlash) ──────────────────────────
async function renderProducts(c, force) {
  const st = renderProducts;
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await fetchAllProducts(force);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  st._all = r.items;
  await loadSuppliers();   // yetkazib beruvchilar — ustun va biriktirish uchun
  drawProducts(c);
}

function drawProducts(c) {
  const st = renderProducts;
  const all = st._all || [];
  const q = (st._q || '').trim().toLowerCase();
  let list = all;
  if (q) list = all.filter((p) =>
    (p.name || '').toLowerCase().includes(q) ||
    String(p.id).includes(q) ||
    prodCodes(p).some((cd) => cd.includes(q)));
  if (st._onlyOut) list = list.filter((p) => (p.qty || 0) <= 0);
  if (st._noPhoto) list = list.filter((p) => !p.own_photo);
  // Katalog minglab tovar bo'lishi mumkin — jadvalga birinchi 400 tasini
  // chiqaramiz (qidiruv baribir TO'LIQ ro'yxatdan izlaydi).
  const shown = list.slice(0, 400);
  const hidden = list.length - shown.length;

  c.innerHTML = `
    <div class="filters" style="align-items:flex-end">
      <div class="filter" style="flex:1; min-width:220px"><label>Qidiruv</label>
        <input id="prSearch" type="text" placeholder="Nomi · SKU · barcode" value="${esc(st._q || '')}"></div>
      <button class="btn-soft${st._onlyOut ? '' : ' ghost'}" id="prOut">Qoldiq tugagan</button>
      <button class="btn-soft${st._noPhoto ? '' : ' ghost'}" id="prNoImg" title="O'z surati yo'qlari">📷 Rasmsiz</button>
      <button class="btn-soft" id="prNew">➕ Yangi tovar</button>
      <button class="btn-soft ghost" id="prReload" title="Serverdan qayta yuklash">🔄 Yangilash</button>
    </div>
    <div class="sum-chips" style="margin:12px 0">
      <div class="sum-chip"><div class="v">${int(all.length)}</div><div class="l">Tovarlar (aktiv)</div></div>
      <div class="sum-chip"><div class="v">${int(all.filter((p) => (p.qty || 0) <= 0).length)}</div><div class="l">Qoldiq tugagan</div></div>
      ${q || st._onlyOut ? `<div class="sum-chip"><div class="v">${int(list.length)}</div><div class="l">Topildi</div></div>` : ''}
    </div>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead><tr><th style="width:56px">Rasm</th><th>SKU</th><th>Nomi</th><th class="num">Qoldiq</th><th>Birlik</th><th class="num">Tannarx</th><th class="num">Sotuv narxi</th><th class="num">Ulgurji</th><th>Yetkazib beruvchi</th><th></th></tr></thead>
        <tbody>
          ${shown.length ? shown.map((p) => `
            <tr data-pid="${p.id}">
              <td>${prodThumb(p)}</td>
              <td>${esc(p.id)}</td>
              <td>${esc(p.name)}</td>
              <td class="num"><input class="qty-inp pr-inp" type="number" min="0" step="any" data-pid="${p.id}" data-f="qty" value="${Number(p.qty) || 0}"></td>
              <td>${esc(p.unit || 'dona')}</td>
              <td class="num"><input class="qty-inp pr-inp" type="number" min="0" step="any" data-pid="${p.id}" data-f="cost_price_sum" value="${Number(p.cost_price_sum) || 0}"></td>
              <td class="num"><input class="qty-inp pr-inp" type="number" min="0" step="any" data-pid="${p.id}" data-f="sell_price_sum" value="${Number(p.sell_price_sum || p.price_sum) || 0}"></td>
              <td class="num"><input class="qty-inp pr-inp" type="number" min="0" step="any" data-pid="${p.id}" data-f="wholesale_sum" value="${Number(p.wholesale_sum) || 0}"></td>
              <td><select class="sup-sel" data-pid="${p.id}"><option value="0">—</option>${supOptions(p.supplier_id)}</select></td>
              <td class="num"><button class="btn-mini" data-edit="${p.id}" title="To'liq tahrirlash (nomi, birlik, barcode)">✏️</button></td>
            </tr>`).join('')
            : `<tr><td colspan="10"><div class="chart-empty">Tovar topilmadi</div></td></tr>`}
          ${hidden > 0 ? `<tr><td colspan="10"><div class="chart-empty">… yana ${int(hidden)} ta tovar — qidiruv orqali toping</div></td></tr>` : ''}
        </tbody>
      </table>
    </div>`;

  const re = (id) => document.getElementById(id);
  re('prSearch').addEventListener('input', (e) => {
    st._q = e.target.value;
    clearTimeout(drawProducts._t);
    drawProducts._t = setTimeout(() => drawProducts(c), 200);
  });
  re('prOut').addEventListener('click', () => { st._onlyOut = !st._onlyOut; drawProducts(c); });
  re('prNoImg').addEventListener('click', () => { st._noPhoto = !st._noPhoto; drawProducts(c); });
  re('prNew').addEventListener('click', () => openNewProductModal(c, {}, () => renderProducts(c, true)));
  re('prReload').addEventListener('click', () => renderProducts(c, true));

  // Joyida tahrirlash: qoldiq/tannarx/sotuv/ulgurji — o'zgartirib Enter yoki
  // boshqa katakka o'tilganda saqlanadi.
  c.querySelectorAll('.pr-inp').forEach((inp) => {
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    inp.addEventListener('change', () => saveProductField(inp, c));
  });

  // Inline: yetkazib beruvchini biriktirish/yechish (faqat bog'lanish → /api/product/supplier)
  c.querySelectorAll('.sup-sel').forEach((sel) => sel.addEventListener('change', async () => {
    const pid = Number(sel.dataset.pid);
    const sid = Number(sel.value);
    sel.disabled = true;
    const r = await api.productSetSupplier(pid, sid);
    sel.disabled = false;
    if (!r.ok) { if (r.authRequired) return doLogout(); toast(r.error || 'Xatolik'); return; }
    const p = (st._all || []).find((x) => x.id === pid);
    if (p) p.supplier_id = sid;
    toast(sid ? `✓ «${supName(sid)}» biriktirildi` : '✓ Yetkazib beruvchi yechildi');
  }));

  // ✏️ — to'liq tahrir modali
  c.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const p = (st._all || []).find((x) => x.id === Number(b.dataset.edit));
    if (p) openProductEditModal(p, () => drawProducts(c));
  }));
}

// Bo'limlar (kategoriyalar) keshi — tahrir modali va filtr ishlatadi.
let _catCache = null;
async function loadCats(force) {
  if (_catCache && !force) return _catCache;
  const r = await api.getCategories();
  _catCache = (r.ok && r.categories) ? r.categories : [];
  return _catCache;
}

// Jadvaldagi kichik rasm. `own_photo` — serverdan keladi: rasm AYNAN shu
// tovar uchun olinganmi yoki internetdan olingan umumiy rasmmi.
function prodThumb(p) {
  const u = (p.image_url || '').trim();
  if (!u) return '<span class="np-th np-no" title="Rasm yo\'q">📷</span>';
  return `<img class="np-th${p.own_photo ? '' : ' umumiy'}" src="${esc(srvUrl(u))}" alt="" loading="lazy"` +
         ` title="${p.own_photo ? 'O\'z suratimiz' : 'Umumiy rasm — almashtirish kerak'}"` +
         ` onerror="this.style.visibility='hidden'">`;
}

// Tovarning shtrix-kodlari — massiv (eski yakka `barcode` bilan ham mos)
function prodCodes(p) {
  const out = [];
  const push = (c) => { c = String(c || '').trim(); if (c && !out.includes(c)) out.push(c); };
  push(p && p.barcode);
  if (p && Array.isArray(p.barcodes)) p.barcodes.forEach(push);
  return out;
}

// Ko'p shtrix-kod kiritish maydoni: kod yozib Enter bosilsa "chip" bo'lib
// qo'shiladi (bir nechta kod yig'iladi), ✕ bilan o'chiriladi. Saqlashda
// hali Enter bosilmagan oxirgi yozuv ham avtomatik hisobga olinadi.
function bcChips(wrapId, inpId, initial) {
  const wrap = document.getElementById(wrapId);
  const inp = document.getElementById(inpId);
  const codes = (initial || []).slice();
  const draw = () => {
    wrap.querySelectorAll('.bc-chip').forEach((n) => n.remove());
    codes.forEach((cd, i) => {
      const s = document.createElement('span');
      s.className = 'bc-chip';
      s.innerHTML = `${esc(cd)}<b title="O'chirish">✕</b>`;
      s.querySelector('b').addEventListener('click', () => { codes.splice(i, 1); draw(); inp.focus(); });
      wrap.insertBefore(s, inp);
    });
  };
  const commit = () => {
    const v = inp.value.trim();
    if (!v) return;
    if (!codes.includes(v)) codes.push(v);
    inp.value = '';
    draw();
  };
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
    else if (e.key === 'Backspace' && !inp.value && codes.length) { codes.pop(); draw(); }
  });
  inp.addEventListener('blur', commit);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) inp.focus(); });
  draw();
  return {
    // Saqlash bosilganda: chiplar + inputda qolgan (Enter bosilmagan) kod
    get: () => {
      const v = inp.value.trim();
      return (v && !codes.includes(v)) ? codes.concat([v]) : codes.slice();
    },
  };
}

// Serverga to'liq obyekt yuboriladi (server hamma maydonni yangilaydi) —
// shuning uchun keshdagi joriy qiymatlar + o'zgargan bitta maydon jo'natiladi.
// DIQQAT: `barcodes` ATAYIN yuborilmaydi — uni yuborish serverda kodlarni
// TO'LIQ ALMASHTIRISH rejimini yoqadi, va kesh eskirgan bo'lsa boshqa joyda
// qo'shilgan kodlar o'chib ketardi. Shtrix-kodlarni faqat tahrir modallari
// (foydalanuvchi haqiqatan o'zgartirganda) yuboradi.
function productSavePayload(p) {
  return {
    id: p.id,
    name: p.name || '',
    unit: p.unit || 'dona',
    barcode: prodCodes(p)[0] || '',
    description: p.description || '',
    qty: Number(p.qty) || 0,
    cost_price_sum: Number(p.cost_price_sum) || 0,
    sell_price_sum: Number(p.sell_price_sum || p.price_sum) || 0,
    wholesale_sum: Number(p.wholesale_sum) || 0,
    supplier_id: Number(p.supplier_id) || 0,
    category_id: Number(p.category_id) || 0,
  };
}

async function saveProductField(inp, c) {
  const st = renderProducts;
  const pid = Number(inp.dataset.pid);
  const field = inp.dataset.f;
  const p = (st._all || []).find((x) => x.id === pid);
  if (!p) return;
  const oldVal = Number(field === 'sell_price_sum' ? (p.sell_price_sum || p.price_sum) : p[field]) || 0;
  const newVal = Math.max(0, parseFloat(inp.value) || 0);
  if (newVal === oldVal) return;
  const payload = productSavePayload(p);
  payload[field] = newVal;
  inp.disabled = true;
  const r = await api.productSave(payload);
  inp.disabled = false;
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    inp.value = oldVal;
    toast('⚠️ ' + (r.error || 'Saqlanmadi'));
    return;
  }
  // Kesh yozuvini yangilaymiz (to'liq qayta yuklashsiz)
  Object.assign(p, r.product || payload);
  if (r.product && r.product.price_sum != null) p.price_sum = r.product.price_sum;
  toast(`✓ «${p.name}» saqlandi`);
}

// To'liq tahrir modali — nomi, birlik, barcode, narxlar, qoldiq, yetkazib beruvchi
function openProductEditModal(p, onSaved) {
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  const units = ['dona', 'kg', 'litr', 'metr', 'upak'];
  const unitOpts = units.map((u) =>
    `<option value="${u}"${(p.unit || 'dona') === u ? ' selected' : ''}>${u[0].toUpperCase() + u.slice(1)}</option>`).join('');
  ov.innerHTML = `
    <div class="np-modal">
      <div class="np-head"><span>✏️ Tovarni tahrirlash — SKU ${esc(p.id)}</span><button class="np-x" id="peX">✕</button></div>
      <div class="np-body">
        <label class="np-l">Nomi *</label>
        <input id="peName" class="np-inp" type="text" value="${esc(p.name || '')}">
        <div class="np-2">
          <div><label class="np-l">O'lchov</label>
            <select id="peUnit" class="np-inp">${unitOpts}</select></div>
          <div><label class="np-l">Barkodlar <small>— yozib Enter (bir nechta bo'lishi mumkin)</small></label>
            <div class="bc-wrap" id="peBcWrap"><input id="peBarcode" class="bc-inp" type="text" placeholder="skanerlang yoki yozing"></div></div>
        </div>
        <div class="np-3">
          <div><label class="np-l">Tannarx (so'm)</label><input id="peCost" class="np-inp" type="number" min="0" step="any" value="${Number(p.cost_price_sum) || 0}"></div>
          <div><label class="np-l">Sotuv narxi (so'm)</label><input id="peSell" class="np-inp" type="number" min="0" step="any" value="${Number(p.sell_price_sum || p.price_sum) || 0}"></div>
          <div><label class="np-l">Ulgurji (so'm)</label><input id="peWhs" class="np-inp" type="number" min="0" step="any" value="${Number(p.wholesale_sum) || 0}"></div>
        </div>
        <div class="np-2">
          <div><label class="np-l">Qoldiq (${esc(p.unit || 'dona')})</label><input id="peQty" class="np-inp" type="number" min="0" step="any" value="${Number(p.qty) || 0}"></div>
          <div><label class="np-l">Yetkazib beruvchi</label>
            <select id="peSupplier" class="np-inp"><option value="0">— biriktirilmagan —</option>${supOptions(p.supplier_id)}</select></div>
        </div>
        <div class="np-2">
          <div><label class="np-l">Bo'lim (kategoriya)</label>
            <select id="peCat" class="np-inp"><option value="0">— belgilanmagan —</option></select></div>
          <div><label class="np-l">Chiroyli nom <small>— mijozga shu ko'rinadi</small></label>
            <input id="peDisp" class="np-inp" type="text" value="${esc(p.display_name || '')}"
                   placeholder="${esc(p.name || '')}"></div>
        </div>
        <label class="np-l">Tavsif</label>
        <textarea id="peDesc" class="np-inp" rows="2"
                  placeholder="Mijozga ko'rinadigan qisqa tavsif">${esc(p.description || '')}</textarea>
        <label class="np-l">Rasm</label>
        <div class="pe-img" id="peImgBox">
          ${p.image_url
            ? `<img src="${esc(srvUrl(p.image_url))}" alt="" id="peImg"
                    onerror="this.style.visibility='hidden'">`
            : '<div class="pe-img-no" id="peImg">📷</div>'}
          <div class="pe-img-side">
            <div class="pe-img-st" id="peImgSt">${p.image_url
              ? (p.own_photo ? '✅ O\'z suratimiz' : '⚠️ Umumiy rasm — almashtirgan ma\'qul')
              : 'Rasm yo\'q'}</div>
            <button class="btn-soft ghost" id="peImgPick">📷 Rasm tanlash</button>
            <div class="np-hint">Faylni shu yerga tashlasangiz ham bo'ladi.
              Server fonni kesib, do'kon uslubiga keltiradi (10–60 soniya).</div>
          </div>
        </div>
        <div id="peMsg" class="px-msg"></div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost danger-txt" id="peDel">🗑 O'chirish</button>
        <span style="flex:1"></span>
        <button class="btn-soft ghost" id="peCancel">Bekor</button>
        <button class="btn-soft" id="peSave">Saqlash</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('peX').addEventListener('click', close);
  re('peCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  const peBc = bcChips('peBcWrap', 'peBarcode', prodCodes(p));
  re('peName').focus();

  // Bo'limlar ro'yxati (bir marta yuklanadi, keshlanadi)
  loadCats().then((cats) => {
    const sel = re('peCat');
    if (!sel) return;
    sel.innerHTML = '<option value="0">— belgilanmagan —</option>' +
      cats.map((x) => `<option value="${x.id}"${Number(p.category_id) === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
  });

  // Rasm: tugma orqali tanlash yoki ustiga tashlash
  const box = re('peImgBox');
  const yukla = async (file) => {
    const st = re('peImgSt');
    if (st) st.textContent = '⏳ Yuklanmoqda…';
    let buf;
    try { buf = new Uint8Array(await file.arrayBuffer()); }
    catch (_) { if (st) st.textContent = '⚠️ Faylni o\'qib bo\'lmadi'; return; }
    const r = await api.productImage(p.id, buf, file.name || 'photo.jpg');
    if (!r.ok) {
      if (r.authRequired) return doLogout();
      if (st) st.textContent = '⚠️ ' + (r.error || 'Yuklanmadi');
      return;
    }
    p.image_url = r.image_url || p.image_url;
    p.own_photo = true;
    const img = re('peImg');
    const yangi = srvUrl(p.image_url) + '?t=' + Date.now();
    if (img && img.tagName === 'IMG') { img.src = yangi; img.style.visibility = 'visible'; }
    else if (img) img.outerHTML = `<img src="${esc(yangi)}" alt="" id="peImg">`;
    if (st) st.textContent = '✅ O\'z suratimiz';
    invalidateProducts();
    toast('✅ Surat qo\'yildi');
  };
  re('peImgPick').addEventListener('click', () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; if (f) yukla(f); });
    inp.click();
  });
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('np-drop'); });
  box.addEventListener('dragleave', () => box.classList.remove('np-drop'));
  box.addEventListener('drop', (e) => {
    e.preventDefault(); box.classList.remove('np-drop');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) yukla(f);
  });

  re('peDel').addEventListener('click', async () => {
    if (!confirm(`«${p.name}» o'chirilsinmi?\n\nTovar katalogdan olib tashlanadi ` +
                 `(savdo tarixi saqlanib qoladi).`)) return;
    const r = await api.productDelete(p.id);
    if (!r.ok) { if (r.authRequired) return doLogout(); toast('⚠️ ' + (r.error || 'O\'chmadi')); return; }
    invalidateProducts();
    close();
    toast('🗑 O\'chirildi');
    if (onSaved) onSaved();
  });
  re('peSave').addEventListener('click', async () => {
    const name = re('peName').value.trim();
    const msg = re('peMsg');
    if (!name) { msg.className = 'px-msg err'; msg.textContent = 'Nomini kiriting'; return; }
    const codes = peBc.get();
    const payload = Object.assign(productSavePayload(p), {
      name,
      unit: re('peUnit').value,
      barcode: codes[0] || '',
      barcodes: codes,
      qty: Math.max(0, parseFloat(re('peQty').value) || 0),
      cost_price_sum: Math.max(0, parseFloat(re('peCost').value) || 0),
      sell_price_sum: Math.max(0, parseFloat(re('peSell').value) || 0),
      wholesale_sum: Math.max(0, parseFloat(re('peWhs').value) || 0),
      supplier_id: parseInt(re('peSupplier').value, 10) || 0,
      category_id: parseInt(re('peCat').value, 10) || 0,
      display_name: re('peDisp').value.trim(),
      description: re('peDesc').value.trim(),
    });
    const btn = re('peSave'); btn.disabled = true; btn.textContent = 'Saqlanyapti…';
    const r = await api.productSave(payload);
    btn.disabled = false; btn.textContent = 'Saqlash';
    if (!r.ok) {
      if (r.authRequired) return doLogout();
      msg.className = 'px-msg err'; msg.textContent = r.error || 'Xatolik';
      return;
    }
    Object.assign(p, r.product || payload);
    close();
    toast(`✓ «${name}» saqlandi`);
    if (onSaved) onSaved();
  });
}

// ── MIJOZLAR: to'liq boshqaruv (ro'yxat, kartochka, to'lov, bonus) ───────────
function clientTypePill(x) {
  if (x.is_internal) return `<span class="pill blue">Ichki</span>`;
  const optom = (x.client_type || 'dona') === 'optom';
  return `<span class="pill ${optom ? 'green' : 'gray'}">${optom ? 'Optom' : 'Dona'}</span>`;
}

async function renderClients(c) {
  const st = renderClients;
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.getClients();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  st._all = r.items || [];
  drawClients(c);
}

function drawClients(c) {
  const st = renderClients;
  const q = (st._q || '').toLowerCase().trim();
  const f = st._filter || '';
  let list = st._all || [];
  if (f === 'dona') list = list.filter((x) => !x.is_internal && (x.client_type || 'dona') !== 'optom');
  else if (f === 'optom') list = list.filter((x) => !x.is_internal && x.client_type === 'optom');
  else if (f === 'qarz') list = list.filter((x) => (x.debt_sum || 0) > 0);
  else if (f === 'bonus') list = list.filter((x) => (x.bonus_balance || 0) > 0);
  if (q) list = list.filter((x) =>
    (x.shop_name || '').toLowerCase().includes(q) ||
    (x.phone || '').includes(q.replace(/\D/g, '') || q));

  const real = (st._all || []).filter((x) => !x.is_internal);
  const debt = real.reduce((a, x) => a + (x.debt_sum || 0), 0);
  const bonus = real.reduce((a, x) => a + (x.bonus_balance || 0), 0);
  const chips = [['', 'Hammasi'], ['dona', 'Dona'], ['optom', 'Optom'], ['qarz', 'Qarzdorlar'], ['bonus', 'Bonusli']];

  c.innerHTML = `
    <div class="bar-row">
      <div class="sum-chips">
        <div class="sum-chip"><div class="v">${int(real.length)}</div><div class="l">Mijozlar</div></div>
        <div class="sum-chip"><div class="v">${money(debt)}</div><div class="l">Umumiy qarz</div></div>
        <div class="sum-chip"><div class="v">${money(bonus)}</div><div class="l">Umumiy bonus</div></div>
      </div>
      <button class="btn-soft" id="cliNew">➕ Yangi mijoz</button>
    </div>
    <div class="filters">
      <div class="filter" style="flex:1; min-width:220px"><label>Qidiruv</label>
        <input id="cliSearch" type="text" placeholder="Nomi yoki telefon" value="${esc(st._q || '')}"></div>
    </div>
    <div class="rc-chips">${chips.map(([k, l]) =>
      `<button class="rc-chip${(st._filter || '') === k ? ' active' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    <div class="tbl-wrap" style="margin-top:12px"><table class="tbl">
      <thead><tr><th>№</th><th>Nomi</th><th>Telefon</th><th>Turi</th>
        <th class="num">Qarz</th><th class="num">🎁 Bonus</th><th>🤝 Qarzga</th><th class="num">Amal</th></tr></thead>
      <tbody>${list.length ? list.map((x) => `
        <tr class="cli-row" data-id="${x.id}">
          <td>#${esc(x.id)}</td>
          <td class="cli-name" title="Kartochkani ochish"><b>${esc(x.shop_name || '—')}</b></td>
          <td>${esc(x.phone || '—')}</td>
          <td>${x.is_internal ? clientTypePill(x)
            : `<button class="pill-btn" data-type="${x.id}" title="Bosib dona ⇄ optom almashtiring">${clientTypePill(x)}</button>`}</td>
          <td class="num${(x.debt_sum || 0) > 0 ? ' debt-pos' : ''}">${money(x.debt_sum)}</td>
          <td class="num${(x.bonus_balance || 0) > 0 ? ' bonus-pos' : ''}">${money(x.bonus_balance || 0)}</td>
          <td>${x.is_internal ? '—' : `<label class="sw sw-sm"><input type="checkbox" class="cli-credit" data-id="${x.id}" ${x.allow_credit ? 'checked' : ''}><i></i></label>`}</td>
          <td class="num">${x.is_internal ? '' : `
            <button class="btn-mini" data-pay="${x.id}" title="Qarz to'lovi qabul qilish">💳</button>
            <button class="btn-mini" data-edit="${x.id}" title="Tahrirlash">✏️</button>
            <button class="btn-mini danger" data-del="${x.id}" title="O'chirish">🗑</button>`}</td>
        </tr>`).join('')
        : `<tr><td colspan="8"><div class="chart-empty">Mijoz topilmadi</div></td></tr>`}</tbody>
    </table></div>`;

  const byId = (id) => (st._all || []).find((x) => x.id === Number(id));
  document.getElementById('cliNew').addEventListener('click', () => openClientModal(null, () => renderClients(c)));
  document.getElementById('cliSearch').addEventListener('input', (e) => { st._q = e.target.value; drawClients(c); });
  c.querySelectorAll('.rc-chip').forEach((b) => b.addEventListener('click', () => { st._filter = b.dataset.f; drawClients(c); }));
  // Nomi bosilsa — kartochka tab'i ochiladi
  c.querySelectorAll('.cli-name').forEach((td) => td.addEventListener('click', () => {
    const x = byId(td.closest('.cli-row').dataset.id);
    if (x) openClientCard(x.id, x.shop_name);
  }));
  // Turi: dona ⇄ optom (bir bosishda almashadi)
  c.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const x = byId(b.dataset.type);
    if (!x) return;
    const next = (x.client_type === 'optom') ? 'dona' : 'optom';
    const rr = await api.clientUpdate({ client_id: x.id, client_type: next });
    if (!rr.ok) { if (rr.authRequired) return doLogout(); toast(rr.error || 'Xatolik'); return; }
    x.client_type = next;
    toast(`✓ «${x.shop_name}» endi ${next === 'optom' ? 'OPTOM' : 'DONA'} mijoz`);
    drawClients(c);
  }));
  // Qarzga ruxsat switch'i
  c.querySelectorAll('.cli-credit').forEach((chk) => chk.addEventListener('change', async () => {
    const x = byId(chk.dataset.id);
    if (!x) return;
    chk.disabled = true;
    const rr = await api.clientUpdate({ client_id: x.id, allow_credit: chk.checked });
    chk.disabled = false;
    if (!rr.ok) { if (rr.authRequired) return doLogout(); chk.checked = !chk.checked; toast(rr.error || 'Xatolik'); return; }
    x.allow_credit = chk.checked ? 1 : 0;
    toast(chk.checked ? `✓ «${x.shop_name}» — qarzga savdo ochildi` : `✓ «${x.shop_name}» — qarzga savdo yopildi`);
  }));
  c.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const x = byId(b.dataset.pay);
    if (x) openClientPayModal(x, () => renderClients(c));
  }));
  c.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const x = byId(b.dataset.edit);
    if (x) openClientModal(x, () => renderClients(c));
  }));
  c.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const x = byId(b.dataset.del);
    if (!x) return;
    if ((x.debt_sum || 0) > 0) { toast(`«${x.shop_name}» qarzdor — avval qarzni yoping`); return; }
    if (!window.confirm(`«${x.shop_name}» o'chirilsinmi?\n\nXaridlar tarixi saqlanadi, lekin mijoz ro'yxatdan yo'qoladi.`)) return;
    const rr = await api.clientDelete(x.id);
    if (!rr.ok) { if (rr.authRequired) return doLogout(); toast(rr.error || 'Xatolik'); return; }
    toast(`✓ «${x.shop_name}» o'chirildi`);
    renderClients(c);
  }));
}

// Yangi mijoz / tahrirlash modal'i
function openClientModal(cli, onSaved) {
  const edit = !!cli;
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal">
      <div class="np-head"><span>${edit ? '✏️ Mijozni tahrirlash' : '➕ Yangi mijoz'}</span><button class="np-x" id="cmX">✕</button></div>
      <div class="np-body">
        <label class="np-l">Nomi (do'kon/ism) *</label>
        <input id="cmName" class="np-inp" type="text" placeholder="Masalan: Baraka do'koni" value="${edit ? esc(cli.shop_name) : ''}">
        <label class="np-l">Telefon *</label>
        <input id="cmPhone" class="np-inp" type="text" placeholder="+998 90 123 45 67" value="${edit ? esc(cli.phone) : ''}">
        <div class="np-2">
          <div><label class="np-l">Turi</label>
            <select id="cmType" class="np-inp">
              <option value="dona"${edit && cli.client_type === 'optom' ? '' : ' selected'}>Dona (chakana)</option>
              <option value="optom"${edit && cli.client_type === 'optom' ? ' selected' : ''}>Optom (ulgurji)</option>
            </select></div>
          <div><label class="np-l">Qarzga savdo</label>
            <label class="sw" style="margin-top:8px"><input type="checkbox" id="cmCredit" ${edit && cli.allow_credit ? 'checked' : ''}><i></i></label></div>
        </div>
        <div id="cmMsg" class="px-msg"></div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost" id="cmCancel">Bekor</button>
        <button class="btn-soft" id="cmSave">Saqlash</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('cmX').addEventListener('click', close);
  re('cmCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  re('cmName').focus();
  re('cmSave').addEventListener('click', async () => {
    const name = re('cmName').value.trim();
    const phone = re('cmPhone').value.trim();
    const msg = re('cmMsg');
    if (!name) { msg.className = 'px-msg err'; msg.textContent = 'Nomini kiriting'; return; }
    if (phone.replace(/\D/g, '').length < 7) { msg.className = 'px-msg err'; msg.textContent = 'Telefon raqami noto\'g\'ri'; return; }
    const btn = re('cmSave'); btn.disabled = true; btn.textContent = 'Saqlanyapti…';
    const payload = {
      shop_name: name, phone,
      client_type: re('cmType').value,
      allow_credit: re('cmCredit').checked,
    };
    const r = edit
      ? await api.clientUpdate({ client_id: cli.id, ...payload })
      : await api.clientSave(payload);
    btn.disabled = false; btn.textContent = 'Saqlash';
    if (!r.ok) { if (r.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = r.error || 'Xatolik'; return; }
    close();
    toast(edit ? '✓ Saqlandi' : `✓ «${name}» qo'shildi`);
    if (onSaved) onSaved();
  });
}

// Qarz to'lovi qabul qilish modal'i
function openClientPayModal(cli, onSaved) {
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal" style="max-width:420px">
      <div class="np-head"><span>💳 To'lov qabul qilish</span><button class="np-x" id="cpX">✕</button></div>
      <div class="np-body">
        <div class="pc-sum">
          <div><span>Mijoz</span><b>${esc(cli.shop_name)}</b></div>
          <div><span>Joriy qarz</span><b>${money(cli.debt_sum)} so'm</b></div>
        </div>
        <label class="np-l">Summa (so'm) *</label>
        <input id="cpAmount" class="np-inp" type="number" min="0" step="any" placeholder="0">
        <label class="np-l">To'lov usuli</label>
        <select id="cpMethod" class="np-inp">
          <option value="cash">💵 Naqd</option>
          <option value="card">💳 Karta</option>
          <option value="click">⚡ Click</option>
        </select>
        <label class="np-l">Izoh (ixtiyoriy)</label>
        <input id="cpNote" class="np-inp" type="text" placeholder="masalan: iyul uchun">
        <div id="cpMsg" class="px-msg"></div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost" id="cpCancel">Bekor</button>
        <button class="btn-soft" id="cpSave">✓ Qabul qilish</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('cpX').addEventListener('click', close);
  re('cpCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  re('cpAmount').focus();
  re('cpSave').addEventListener('click', async () => {
    const amount = parseFloat(re('cpAmount').value) || 0;
    const msg = re('cpMsg');
    if (amount <= 0) { msg.className = 'px-msg err'; msg.textContent = 'Musbat summa kiriting'; return; }
    const btn = re('cpSave'); btn.disabled = true; btn.textContent = 'Yozilyapti…';
    const r = await api.clientPayment({
      client_id: cli.id, amount,
      method: re('cpMethod').value, note: re('cpNote').value.trim(),
    });
    btn.disabled = false; btn.textContent = '✓ Qabul qilish';
    if (!r.ok) { if (r.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = r.error || 'Xatolik'; return; }
    close();
    const left = r.client ? r.client.debt_sum : Math.max(0, (cli.debt_sum || 0) - amount);
    toast(`✓ ${money(amount)} so'm qabul qilindi — qoldiq qarz: ${money(left)}`);
    if (onSaved) onSaved();
  });
}

// Bonus qo'shish/ishlatish modal'i
function openClientBonusModal(cli, onSaved) {
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal" style="max-width:420px">
      <div class="np-head"><span>🎁 Bonus</span><button class="np-x" id="cbX">✕</button></div>
      <div class="np-body">
        <div class="pc-sum">
          <div><span>Mijoz</span><b>${esc(cli.shop_name)}</b></div>
          <div><span>Joriy bonus</span><b>${money(cli.bonus_balance || 0)} so'm</b></div>
        </div>
        <div class="rc-chips" style="margin-top:10px">
          <button class="rc-chip active" id="cbAdd">➕ Qo'shish</button>
          <button class="rc-chip" id="cbUse">➖ Ishlatish</button>
        </div>
        <label class="np-l">Summa (so'm) *</label>
        <input id="cbAmount" class="np-inp" type="number" min="0" step="any" placeholder="0">
        <label class="np-l">Sabab (ixtiyoriy)</label>
        <input id="cbReason" class="np-inp" type="text" placeholder="masalan: aksiya sovg'asi / xariddan chegirma">
        <div id="cbMsg" class="px-msg"></div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost" id="cbCancel">Bekor</button>
        <button class="btn-soft" id="cbSave">Saqlash</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  let mode = 1; // +1 qo'shish, -1 ishlatish
  re('cbX').addEventListener('click', close);
  re('cbCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  re('cbAdd').addEventListener('click', () => { mode = 1; re('cbAdd').classList.add('active'); re('cbUse').classList.remove('active'); });
  re('cbUse').addEventListener('click', () => { mode = -1; re('cbUse').classList.add('active'); re('cbAdd').classList.remove('active'); });
  re('cbAmount').focus();
  re('cbSave').addEventListener('click', async () => {
    const amount = parseFloat(re('cbAmount').value) || 0;
    const msg = re('cbMsg');
    if (amount <= 0) { msg.className = 'px-msg err'; msg.textContent = 'Musbat summa kiriting'; return; }
    if (mode < 0 && amount > (cli.bonus_balance || 0)) {
      msg.className = 'px-msg err'; msg.textContent = `Bonusda faqat ${money(cli.bonus_balance || 0)} so'm bor`; return;
    }
    const btn = re('cbSave'); btn.disabled = true; btn.textContent = 'Saqlanyapti…';
    const r = await api.clientBonus({ client_id: cli.id, delta: mode * amount, reason: re('cbReason').value.trim() });
    btn.disabled = false; btn.textContent = 'Saqlash';
    if (!r.ok) { if (r.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = r.error || 'Xatolik'; return; }
    close();
    toast(`✓ Bonus ${mode > 0 ? 'qo\'shildi' : 'ishlatildi'} — yangi balans: ${money(r.bonus_balance)} so'm`);
    if (onSaved) onSaved();
  });
}

// ── Mijoz kartochkasi (alohida tab) ─────────────────────────────────────────
function openClientCard(cid, name) {
  openTab(`cli:card:${cid}`, `👤 ${name || 'Mijoz'}`, (c) => renderClientCard(c, cid));
}

async function renderClientCard(c, cid) {
  const stMap = renderClientCard._st || (renderClientCard._st = {});
  const st = stMap[cid] || (stMap[cid] = { sub: 'sales' });
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.clientDetail(cid);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  st.data = r;
  drawClientCard(c, cid);
}

function drawClientCard(c, cid) {
  const st = renderClientCard._st[cid];
  const d = st.data;
  const cli = d.client || {};
  const s = d.stats || {};
  const reload = () => renderClientCard(c, cid);
  const optom = (cli.client_type || 'dona') === 'optom';

  const subTabs = [['sales', `🧾 Xaridlar (${(d.sales || []).length})`],
                   ['pays', `💳 To'lovlar (${(d.payments || []).length})`],
                   ['bonus', `🎁 Bonus tarixi (${(d.bonus_log || []).length})`]];

  let body = '';
  if (st.sub === 'sales') {
    const rows = (d.sales || []).map((x, i) => {
      const pm = paymentMeta(x.payment);
      const det = (x.items || []).map((it) => `
        <tr class="cc-det cc-det-${i} hidden"><td></td>
          <td colspan="2" class="ph-det-name">${esc(it.name)}</td>
          <td class="num">${money(it.qty)}</td>
          <td class="num" colspan="2">${money(it.price_sum)} so'm</td></tr>`).join('');
      return `<tr class="cc-row" data-i="${i}" title="Tovarlarni ko'rish">
          <td>#${esc(x.receipt_no)}</td><td>${esc(x.created_at)}</td>
          <td><span class="pill ${pm.cls}">${pm.label}</span></td>
          <td class="num">${int(x.item_count)}</td>
          <td>${esc(x.cashier_name || '')}</td>
          <td class="num"><b>${money((x.is_return ? -1 : 1) * x.total_sum)}</b></td>
        </tr>${det}`;
    }).join('');
    body = `<div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>Chek</th><th>Sana</th><th>To'lov</th><th class="num">Tovar</th><th>Kassir</th><th class="num">Summa</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="6"><div class="chart-empty">Hali xarid yo'q</div></td></tr>`}</tbody>
    </table></div>`;
  } else if (st.sub === 'pays') {
    const rows = (d.payments || []).map((p) => `
      <tr><td>${esc(p.created_at)}</td><td class="num"><b>${money(p.amount)}</b></td><td>${esc(p.note || '—')}</td></tr>`).join('');
    body = `<div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>Sana</th><th class="num">Summa</th><th>Izoh</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="3"><div class="chart-empty">To'lovlar yo'q</div></td></tr>`}</tbody>
    </table></div>`;
  } else {
    const rows = (d.bonus_log || []).map((b) => `
      <tr><td>${esc(b.created_at)}</td>
        <td class="num ${b.delta >= 0 ? 'bonus-pos' : 'debt-pos'}"><b>${b.delta >= 0 ? '+' : ''}${money(b.delta)}</b></td>
        <td class="num">${money(b.balance_after)}</td>
        <td>${esc(b.reason || '—')}${b.sale_id ? ` <small class="muted">(chek #${b.sale_id})</small>` : ''}</td>
        <td>${esc(b.by_name || '—')}</td></tr>`).join('');
    body = `<div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>Sana</th><th class="num">O'zgarish</th><th class="num">Balans</th><th>Sabab</th><th>Kim</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="5"><div class="chart-empty">Bonus harakati yo'q. Sozlamalarda bonus tizimini yoqing yoki qo'lda qo'shing.</div></td></tr>`}</tbody>
    </table></div>`;
  }

  c.innerHTML = `
    <div class="cc-head">
      <div>
        <div class="cc-name">${esc(cli.shop_name || '—')} ${clientTypePill(cli)}
          ${cli.allow_credit ? '<span class="pill gold">🤝 Qarzga ruxsat</span>' : ''}</div>
        <div class="cc-meta">📞 ${esc(cli.phone || '—')} · Ro'yxatda: ${esc(cli.created_at || '—')}${cli.telegram_id ? ' · Telegram ulangan' : ''}</div>
      </div>
      ${cli.is_internal ? '' : `<div class="cc-actions">
        <button class="btn-soft" id="ccPay">💳 To'lov</button>
        <button class="btn-soft" id="ccBonus">🎁 Bonus</button>
        <button class="btn-soft ghost" id="ccType">${optom ? '→ Dona qilish' : '→ Optom qilish'}</button>
        <button class="btn-soft ghost" id="ccEdit">✏️ Tahrirlash</button>
      </div>`}
    </div>
    <div class="kpi-wrap"><div class="kpi-grid">
      <div class="kpi"><div class="kpi-val">${money(s.revenue_sum || 0)}</div><div class="kpi-lbl">Jami xarid</div></div>
      <div class="kpi"><div class="kpi-val">${int(s.sale_count || 0)}</div><div class="kpi-lbl">Cheklar</div></div>
      <div class="kpi"><div class="kpi-val">${money(s.avg_check || 0)}</div><div class="kpi-lbl">O'rtacha chek</div></div>
      <div class="kpi"><div class="kpi-val${(cli.debt_sum || 0) > 0 ? ' red' : ''}">${money(cli.debt_sum || 0)}</div><div class="kpi-lbl">Qarz</div></div>
      <div class="kpi"><div class="kpi-val green">${money(cli.bonus_balance || 0)}</div><div class="kpi-lbl">🎁 Bonus</div></div>
    </div></div>
    ${s.last_sale_at ? `<div class="cc-last">Oxirgi xarid: <b>${esc((s.last_sale_at || '').slice(0, 16))}</b> · Jami to'lovlar: <b>${money(s.paid_sum || 0)}</b> so'm (${int(s.payment_count || 0)} ta)</div>` : ''}
    <div class="rc-chips" style="margin-top:14px">${subTabs.map(([k, l]) =>
      `<button class="rc-chip${st.sub === k ? ' active' : ''}" data-sub="${k}">${l}</button>`).join('')}</div>
    <div style="margin-top:12px">${body}</div>`;

  c.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => { st.sub = b.dataset.sub; drawClientCard(c, cid); }));
  c.querySelectorAll('.cc-row').forEach((row) => row.addEventListener('click', () => {
    c.querySelectorAll(`.cc-det-${row.dataset.i}`).forEach((el) => el.classList.toggle('hidden'));
  }));
  if (!cli.is_internal) {
    const re = (id) => document.getElementById(id);
    re('ccPay').addEventListener('click', () => openClientPayModal(cli, reload));
    re('ccBonus').addEventListener('click', () => openClientBonusModal(cli, reload));
    re('ccEdit').addEventListener('click', () => openClientModal(cli, reload));
    re('ccType').addEventListener('click', async () => {
      const next = optom ? 'dona' : 'optom';
      const rr = await api.clientUpdate({ client_id: cli.id, client_type: next });
      if (!rr.ok) { if (rr.authRequired) return doLogout(); toast(rr.error || 'Xatolik'); return; }
      toast(`✓ Endi ${next === 'optom' ? 'OPTOM' : 'DONA'} mijoz`);
      reload();
    });
  }
}

// ── Mijozlar tahlili: YesPOS + Chinor + qarz daftari ─────────────────────────
// Ilgari faqat Chinor kassasi sotuvlarini sanardi (deyarli bo'sh edi). Endi
// asosiy savdo (YesPOS) va qarz harakati bilan: kim foydali, kim qarzini
// o'stiryapti, kim kelmay qo'ydi.
const SEG_PILL = { gold: 'gold', good: 'green', risk: 'red', watch: 'gold', sleep: 'gray', new: 'blue', idle: 'gray' };
const SEG_ORDER = ['gold', 'good', 'risk', 'watch', 'sleep', 'new', 'idle'];
async function renderTopClients(c) { return renderInsights(c, 'all'); }
async function renderDebtors(c) { return renderInsights(c, 'qarz'); }
// mode: 'all' — mijozlar tahlili; 'qarz' — faqat qarzi borlar, qarz bo'yicha
async function renderInsights(c, mode) {
  const st = renderInsights[mode] || (renderInsights[mode] = { _days: 90, _seg: '', _sel: new Set(), _open: new Set() });
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.clientsInsights(st._days);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  const seg = r.segments || {};
  const sm = r.summary || {};
  const y = (sm.yespos || {}).current || {};
  let all = r.items || [];
  if (mode === 'qarz') all = all.filter((x) => (x.debt_now || 0) > 0).sort((a, b) => b.debt_now - a.debt_now);
  const cnt = {};
  all.forEach((x) => { cnt[x.segment] = (cnt[x.segment] || 0) + 1; });
  let items = st._seg ? all.filter((x) => x.segment === st._seg) : all;
  if (mode !== 'qarz' && (st._seg === 'risk' || st._seg === 'watch')) items = [...items].sort((a, b) => b.debt_change - a.debt_change);
  const maxRev = Math.max(1, ...items.map((x) => x.revenue || 0));
  const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : 0);
  const dRev = pct(sm.total_revenue || 0, sm.total_revenue_prev || 0);
  const chips = [[30, '30 kun'], [90, '90 kun'], [180, '6 oy'], [365, '1 yil']];
  const change = (v) => v > 0 ? `<span class="debt-pos">+${money(v)}</span>`
    : v < 0 ? `<span style="color:var(--green)">−${money(-v)}</span>` : '<span class="muted">0</span>';
  const tm = r.top_month || [];
  const oy = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust',
    'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'][new Date().getMonth()];
  const medal = ['🥇', '🥈', '🥉'];
  const sumDebt = all.reduce((a, x) => a + (x.debt_now || 0), 0);

  const accRows = (x) => (x.accounts || []).map((a) => `
    <tr class="acc-row"><td></td>
      <td colspan="2" style="padding-left:26px">🏠 <b>${esc(a.name)}</b>
        <small class="muted"> · ochilgan ${esc(a.opened || '—')} · oxirgi ${esc(a.last_at || '—')}</small></td>
      <td class="num">${money(a.revenue)}</td><td class="num muted">—</td><td class="num">${int(a.checks)}</td>
      <td colspan="3"></td><td class="num">${change(a.debt_change)}</td>
      <td class="num${a.debt_now > 0 ? ' debt-pos' : ''}">${money(a.debt_now)}</td>
      <td><button class="btn-soft ghost" data-ungroup="${esc(a.name)}" title="Bu hisobni guruhdan chiqarish">Ajratish</button></td>
    </tr>`).join('');

  c.innerHTML = `
    <div class="rc-chips">${chips.map(([k, l]) =>
      `<button class="rc-chip${st._days === k ? ' active' : ''}" data-d="${k}">${l}</button>`).join('')}</div>
    ${tm.length ? `<div class="card" style="margin:14px 0 0"><div class="card-title">🏆 ${esc(oy)} oyining top mijozlari</div>
      <div class="sum-chips">${tm.map((t, i) => `<div class="sum-chip"><div class="v">${medal[i] || ''} ${esc(t.name)}</div>
        <div class="l">${money(t.revenue)} savdo · ${money(t.profit)} foyda · ${int(t.checks)} chek${t.accounts > 1 ? ` · ${t.accounts} hisob` : ''}${t.debt_now > 0 ? ` · qarz ${money(t.debt_now)}` : ''}</div></div>`).join('')}</div></div>` : ''}
    <div class="sum-chips" style="margin:14px 0">${mode === 'qarz' ? `
      <div class="sum-chip"><div class="v debt-pos">${money(sumDebt)}</div><div class="l">Jami qarz · ${int(all.length)} qarzdor</div></div>
      <div class="sum-chip"><div class="v">${money(y.debt)}</div><div class="l">Davrda qarzga sotilgan</div></div>
      <div class="sum-chip"><div class="v">${money(sm.debt_paid_period)}</div><div class="l">Davrda to'langan</div></div>` : `
      <div class="sum-chip"><div class="v">${money(sm.total_revenue)}</div>
        <div class="l">Savdo (YesPOS + Chinor) · ${dRev >= 0 ? '▲' : '▼'} ${Math.abs(dRev)}% oldingi davrga</div></div>
      <div class="sum-chip"><div class="v">${money(y.profit)}</div><div class="l">Taxminiy foyda (YesPOS)</div></div>
      <div class="sum-chip"><div class="v">${money(y.debt)}</div><div class="l">Qarzga sotilgan</div></div>
      <div class="sum-chip"><div class="v">${money(sm.debt_paid_period)}</div><div class="l">Qarz to'lovlari</div></div>
      <div class="sum-chip"><div class="v debt-pos">${money(sm.debt_total)}</div><div class="l">Hozirgi qarz · ${int(sm.debtors)} qarzdor</div></div>`}
    </div>
    <div class="rc-chips" style="margin-bottom:12px">
      <button class="rc-chip${!st._seg ? ' active' : ''}" data-s="">Hammasi (${int(all.length)})</button>
      ${SEG_ORDER.filter((k) => cnt[k]).map((k) =>
        `<button class="rc-chip${st._seg === k ? ' active' : ''}" data-s="${k}">${esc(seg[k] || k)} (${int(cnt[k])})</button>`).join('')}
    </div>
    <div class="filters" id="grpBar" style="margin-bottom:10px;${st._sel.size ? '' : 'display:none'}">
      <div class="filter" style="flex:1;min-width:260px"><label>Tanlangan ${st._sel.size} ta hisobni bitta mijozga birlashtirish (egasining ismi)</label>
        <input type="text" id="grpOwner" maxlength="80" placeholder="Masalan: Elbek aka prorab"></div>
      <button class="btn-soft" id="grpGo">Birlashtirish</button>
      <button class="btn-soft ghost" id="grpClear">Bekor qilish</button>
    </div>
    <div class="np-hint" style="margin-bottom:10px">Bir odamning bir nechta hisobi bo'lsa (har uy/obyekt alohida) — ularni belgilab
      birlashtiring: hisoblar alohida yuritiladi, bu yerda bitta mijoz bo'lib ko'rinadi, bot xabari esa hisob nomi va
      ochilgan sanasi bilan egasiga boradi. 📁 qatorni bosing — hisoblari ochiladi.</div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th style="width:34px"></th><th>Mijoz</th><th>Holat</th><th style="min-width:170px">Savdo</th><th class="num">Foyda</th>
        <th class="num">Cheklar</th><th class="num">O'rtacha chek</th><th class="num">Qarzga olgan</th>
        <th class="num">To'lagan</th><th class="num">Qarz o'zgarishi</th><th class="num">Hozirgi qarz</th><th>Oxirgi xarid</th></tr></thead>
      <tbody>${items.length ? items.map((x) => {
        const grp = (x.accounts || []).length > 0;
        const open = grp && st._open.has(x.name);
        return `
        <tr${grp ? ` class="grp-row" data-grp="${esc(x.name)}" style="cursor:pointer"` : ''}>
          <td>${grp ? '' : `<input type="checkbox" data-sel="${esc(x.name)}"${st._sel.has(x.name) ? ' checked' : ''}>`}</td>
          <td><b>${grp ? (open ? '📂 ' : '📁 ') : ''}${esc(x.name || '—')}</b>${grp ? ` <span class="pill blue">${x.accounts.length} hisob</span>` : ''}
            <br><small class="muted">${esc((x.sources || []).join(' + '))}</small></td>
          <td><span class="pill ${SEG_PILL[x.segment] || 'gray'}">${esc(x.segment_label || '')}</span></td>
          <td><div class="paybar-track"><div class="paybar-fill" style="width:${Math.max(0, (x.revenue / maxRev) * 100)}%"></div></div>
            <b>${money(x.revenue)}</b></td>
          <td class="num">${money(x.profit)}</td>
          <td class="num">${int(x.checks)}</td>
          <td class="num">${money(x.avg_check)}</td>
          <td class="num">${money(x.debt_taken)}</td>
          <td class="num">${money(x.debt_paid)}</td>
          <td class="num">${change(x.debt_change)}</td>
          <td class="num${(x.debt_now || 0) > 0 ? ' debt-pos' : ''}"><b>${money(x.debt_now)}</b></td>
          <td>${esc(x.last_at || '')}</td>
        </tr>${open ? accRows(x) : ''}`;
      }).join('')
        : `<tr><td colspan="12"><div class="chart-empty">${mode === 'qarz' ? 'Qarzdor yo\'q' : 'Bu davrda mijozli savdo yo\'q.'}</div></td></tr>`}</tbody>
    </table></div>`;

  const again = () => renderInsights(c, mode);
  c.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => { st._days = Number(b.dataset.d); again(); }));
  c.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => { st._seg = b.dataset.s; again(); }));
  c.querySelectorAll('[data-sel]').forEach((cb) => cb.addEventListener('change', () => {
    if (cb.checked) st._sel.add(cb.dataset.sel); else st._sel.delete(cb.dataset.sel);
    const bar = document.getElementById('grpBar');
    bar.style.display = st._sel.size ? '' : 'none';
    bar.querySelector('label').textContent = `Tanlangan ${st._sel.size} ta hisobni bitta mijozga birlashtirish (egasining ismi)`;
  }));
  c.querySelectorAll('.grp-row').forEach((row) => row.addEventListener('click', () => {
    const n = row.dataset.grp;
    if (st._open.has(n)) st._open.delete(n); else st._open.add(n);
    again();
  }));
  c.querySelectorAll('[data-ungroup]').forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const res = await api.debtGroup([b.dataset.ungroup], '');
    if (!res.ok) return toast('⚠️ ' + (res.error || 'Xato'), 4000);
    toast(`«${b.dataset.ungroup}» guruhdan chiqarildi`); again();
  }));
  const go = document.getElementById('grpGo');
  if (go) go.addEventListener('click', async () => {
    const owner = document.getElementById('grpOwner').value.trim();
    if (!owner) return toast('⚠️ Egasining ismini yozing', 4000);
    const res = await api.debtGroup([...st._sel], owner);
    if (!res.ok) return toast('⚠️ ' + (res.error || 'Xato'), 4000);
    toast(`${res.names.length} ta hisob «${owner}» ga birlashtirildi`);
    st._sel.clear(); again();
  });
  const clr = document.getElementById('grpClear');
  if (clr) clr.addEventListener('click', () => { st._sel.clear(); again(); });
}

// ── XODIMLAR: boshqaruv + CRM (KPI) ─────────────────────────────────────────
const ROLE_META = {
  full:     { label: "👑 To'liq admin", cls: 'blue' },
  products: { label: '📦 Mahsulotchi', cls: 'gold' },
  cashier:  { label: '🧾 Kassir', cls: 'green' },
  stats:    { label: '📊 Statistikachi', cls: 'gray' },
  custom:   { label: '⚙️ Maxsus', cls: 'gray' },
};
const ROLE_CHOICES = [['full', "👑 To'liq admin"], ['products', '📦 Mahsulotchi'],
                      ['cashier', '🧾 Kassir'], ['stats', '📊 Statistikachi']];

async function renderStaff(c) {
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.getStaff();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  const items = r.items || [];
  const canManage = !!r.can_manage;
  const active = items.filter((x) => !x.pending);
  const pending = items.filter((x) => x.pending);

  const roleCell = (a) => {
    const meta = ROLE_META[a.role] || ROLE_META.full;
    if (!canManage || a.is_glavniy || a.pending || a.role === 'custom') {
      return `<span class="pill ${meta.cls}">${a.is_glavniy ? '⭐ Glavniy' : meta.label}</span>`;
    }
    return `<select class="stf-role" data-tg="${a.telegram_id}">
      ${ROLE_CHOICES.map(([k, l]) => `<option value="${k}"${a.role === k ? ' selected' : ''}>${l}</option>`).join('')}
    </select>`;
  };
  const rowHtml = (a) => `
    <tr${a.pending ? ' class="stf-pending"' : ''}>
      <td><b>${esc(a.full_name || '—')}</b>${a.pending ? ' <span class="pill gold">⏳ Kutilmoqda</span>' : ''}</td>
      <td>${esc(a.phone || '—')}</td>
      <td>${a.username ? '@' + esc(a.username) : '—'}</td>
      <td>${roleCell(a)}</td>
      <td>${esc(a.created_at || '')}</td>
      <td class="num">${(canManage && !a.is_glavniy)
        ? `<button class="btn-mini danger" data-rm="${a.pending ? 'p' + a.pending_id : 't' + a.telegram_id}" data-name="${esc(a.full_name || a.phone || '')}" title="O'chirish">🗑</button>` : ''}</td>
    </tr>`;

  c.innerHTML = `
    <div class="bar-row">
      <div class="sum-chips">
        <div class="sum-chip"><div class="v">${int(active.length)}</div><div class="l">Faol xodimlar</div></div>
        ${pending.length ? `<div class="sum-chip"><div class="v">${int(pending.length)}</div><div class="l">Kutilmoqda</div></div>` : ''}
      </div>
      ${canManage ? `<button class="btn-soft" id="stfNew">➕ Yangi xodim</button>` : ''}
    </div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>Ism</th><th>Telefon</th><th>Username</th><th>Rol</th><th>Qo'shilgan</th><th class="num">Amal</th></tr></thead>
      <tbody>${(active.length + pending.length)
        ? active.map(rowHtml).join('') + pending.map(rowHtml).join('')
        : `<tr><td colspan="6"><div class="chart-empty">Xodimlar yo'q</div></td></tr>`}</tbody>
    </table></div>
    <div class="set-hint" style="margin-top:10px">⏳ «Kutilmoqda» — xodim hali botga kirmagan: u botda /start bosib, telefon raqamini (kontakt) yuborsa avtomatik faollashadi.</div>`;

  if (canManage) {
    const newBtn = document.getElementById('stfNew');
    if (newBtn) newBtn.addEventListener('click', () => openStaffModal(() => renderStaff(c)));
  }
  c.querySelectorAll('.stf-role').forEach((sel) => sel.addEventListener('change', async () => {
    const tg = Number(sel.dataset.tg);
    sel.disabled = true;
    const rr = await api.staffRole(tg, sel.value);
    sel.disabled = false;
    if (!rr.ok) { if (rr.authRequired) return doLogout(); toast(rr.error || 'Xatolik'); renderStaff(c); return; }
    toast(`✓ Rol o'zgartirildi: ${(ROLE_META[sel.value] || {}).label || sel.value}`);
  }));
  c.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', async () => {
    const key = b.dataset.rm;
    const name = b.dataset.name || 'xodim';
    if (!window.confirm(`«${name}» xodimlardan o'chirilsinmi?\n\nU admin panelga va botga kira olmay qoladi.`)) return;
    const payload = key.startsWith('p') ? { pending_id: Number(key.slice(1)) } : { telegram_id: Number(key.slice(1)) };
    const rr = await api.staffRemove(payload);
    if (!rr.ok) { if (rr.authRequired) return doLogout(); toast(rr.error || 'Xatolik'); return; }
    toast(`✓ «${name}» o'chirildi`);
    renderStaff(c);
  }));
}

// Yangi xodim qo'shish (telefon orqali — bot oqimi bilan bir xil)
function openStaffModal(onSaved) {
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal" style="max-width:440px">
      <div class="np-head"><span>➕ Yangi xodim</span><button class="np-x" id="sfX">✕</button></div>
      <div class="np-body">
        <label class="np-l">Telefon raqami *</label>
        <input id="sfPhone" class="np-inp" type="text" placeholder="+998 90 123 45 67">
        <label class="np-l">Ismi (ixtiyoriy)</label>
        <input id="sfName" class="np-inp" type="text" placeholder="Xodim ismi">
        <label class="np-l">Rol</label>
        <select id="sfRole" class="np-inp">
          ${ROLE_CHOICES.map(([k, l]) => `<option value="${k}"${k === 'cashier' ? ' selected' : ''}>${l}</option>`).join('')}
        </select>
        <div class="set-hint" style="margin-top:10px">Xodim botga kirib /start bosadi va telefon raqamini (kontakt) yuboradi — shunda avtomatik faollashadi.</div>
        <div id="sfMsg" class="px-msg"></div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost" id="sfCancel">Bekor</button>
        <button class="btn-soft" id="sfSave">Qo'shish</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('sfX').addEventListener('click', close);
  re('sfCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  re('sfPhone').focus();
  re('sfSave').addEventListener('click', async () => {
    const phone = re('sfPhone').value.trim();
    const msg = re('sfMsg');
    if (phone.replace(/\D/g, '').length < 7) { msg.className = 'px-msg err'; msg.textContent = 'Telefon raqami noto\'g\'ri'; return; }
    const btn = re('sfSave'); btn.disabled = true; btn.textContent = 'Qo\'shilyapti…';
    const r = await api.staffAdd({ phone, full_name: re('sfName').value.trim(), role: re('sfRole').value });
    btn.disabled = false; btn.textContent = 'Qo\'shish';
    if (!r.ok) { if (r.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = r.error || 'Xatolik'; return; }
    close();
    toast('✓ Xodim qo\'shildi — botga kirib kontakt yuborishi kutilmoqda');
    if (onSaved) onSaved();
  });
}

// ── Xodimlar KPI (CRM): davr bo'yicha sotuv natijalari ───────────────────────
async function renderStaffKpi(c) {
  const st = renderStaffKpi;
  if (st._days == null) st._days = 30;
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.staffStats(st._days);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  st._items = r.items || [];
  if (st._sel != null && !st._items.some((x) => x.cashier_id === st._sel)) st._sel = null;
  drawStaffKpi(c);
}

function drawStaffKpi(c) {
  const st = renderStaffKpi;
  const items = st._items || [];
  const chips = [[7, '7 kun'], [30, '30 kun'], [90, '90 kun'], [0, 'Barcha davr']];
  const totRev = items.reduce((a, x) => a + (x.revenue || 0), 0);
  const totProfit = items.reduce((a, x) => a + (x.profit || 0), 0);
  const totChecks = items.reduce((a, x) => a + (x.checks || 0), 0);
  const medal = (i) => (['🥇', '🥈', '🥉'][i] || `${i + 1}.`);
  const sel = items.find((x) => x.cashier_id === st._sel);

  c.innerHTML = `
    <div class="rc-chips">${chips.map(([k, l]) =>
      `<button class="rc-chip${st._days === k ? ' active' : ''}" data-d="${k}">${l}</button>`).join('')}</div>
    <div class="kpi-wrap" style="margin-top:12px"><div class="kpi-grid">
      <div class="kpi"><div class="kpi-val">${money(totRev)}</div><div class="kpi-lbl">Umumiy tushum</div></div>
      <div class="kpi"><div class="kpi-val green">${money(totProfit)}</div><div class="kpi-lbl">Umumiy foyda</div></div>
      <div class="kpi"><div class="kpi-val">${int(totChecks)}</div><div class="kpi-lbl">Cheklar</div></div>
      <div class="kpi"><div class="kpi-val">${int(items.length)}</div><div class="kpi-lbl">Sotgan xodimlar</div></div>
    </div></div>
    ${items.length ? `<div class="card"><div class="card-title">Xodimlar bo'yicha tushum</div>
      ${barChart(items.map((x) => ({ label: x.cashier_name || ('#' + x.cashier_id), value: x.revenue })), { width: 920, height: 240 })}</div>` : ''}
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th style="width:52px">O'rin</th><th>Xodim</th><th class="num">Tushum</th><th class="num">Foyda</th>
        <th class="num">Cheklar</th><th class="num">O'rtacha chek</th><th class="num">Qaytarish</th>
        <th class="num">Nasiya</th><th>Oxirgi sotuv</th></tr></thead>
      <tbody>${items.length ? items.map((x, i) => `
        <tr class="kpi-row${x.cashier_id === st._sel ? ' active' : ''}" data-id="${x.cashier_id}" title="Kunlik grafikni ko'rish">
          <td class="top-medal">${medal(i)}</td>
          <td><b>${esc(x.cashier_name || ('#' + x.cashier_id))}</b></td>
          <td class="num"><b>${money(x.revenue)}</b></td>
          <td class="num green-txt">${money(x.profit)}</td>
          <td class="num">${int(x.checks)}</td>
          <td class="num">${money(x.avg_check)}</td>
          <td class="num">${x.returns ? `<span class="badge-low">${int(x.returns)}</span>` : '0'}</td>
          <td class="num">${money(x.nasiya_sum)}</td>
          <td>${esc((x.last_sale_at || '').slice(0, 16))}</td>
        </tr>`).join('')
        : `<tr><td colspan="9"><div class="chart-empty">Bu davrda sotuv yo'q</div></td></tr>`}</tbody>
    </table></div>
    ${sel ? `<div class="card" style="margin-top:14px">
      <div class="card-title">📈 ${esc(sel.cashier_name || '#' + sel.cashier_id)} — kunlik tushum</div>
      ${multiLineChart((sel.daily || []).map((p) => p.day.slice(5)), [
        { name: 'Tushum', color: '#2d9142', values: (sel.daily || []).map((p) => p.revenue), fill: 'rgba(45,145,66,.12)' },
      ])}
    </div>` : (items.length ? `<div class="set-hint" style="margin-top:10px">Xodim qatorini bossangiz — kunlik tushum grafigi chiqadi.</div>` : '')}`;
  bindCharts(c);

  c.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
    st._days = Number(b.dataset.d); renderStaffKpi(c);
  }));
  c.querySelectorAll('.kpi-row').forEach((row) => row.addEventListener('click', () => {
    const id = Number(row.dataset.id);
    st._sel = (st._sel === id) ? null : id;
    drawStaffKpi(c);
  }));
}

// ── Sozlamalar (kurs + funksiya bayroqlari — jonli tahrirlanadi) ─────────────
// Har bir bayroq serverdagi POST /api/settings ga darhol yoziladi. Kurs esa
// tasdiq bilan — u BARCHA narxlarning so'mdagi ko'rinishiga ta'sir qiladi.
const SETTING_FLAGS = [
  ['dona_enabled', 'Dona (chakana) narx', "Sotuv dona narxda. Optom bilan birga yoqilsa — mijoz turiga qarab avtomatik tanlanadi"],
  ['wholesale_enabled', 'Ulgurji (optom) narx', 'Optomchi mijozlarga alohida narx (kassa va Mini App)'],
  ['nasiya_enabled', 'Nasiya (qarz)', "Mijozga qarzga sotish va qarzlar hisobi"],
  ['barcode_enabled', 'Shtrix-kod', "Tovarlarni barcode bilan qidirish/sotish"],
  ['categories_enabled', 'Kategoriyalar', "Tovarlarni bo'limlarga ajratish"],
  ['suppliers_enabled', 'Yetkazib beruvchilar', "Ombor bo'limidagi yetkazib beruvchilar hisobi"],
  ['mini_app_enabled', 'Mini App', "Telegram Mini App (mijoz katalogi va admin panel)"],
  ['client_orders_enabled', 'Mijoz buyurtmalari', "Mijozlar Mini App orqali buyurtma bera oladi"],
  ['channel_enabled', 'Kanal postlari', "Yangi/tahrirlangan tovarlarni Telegram kanalga joylash"],
  ['ai_consult_enabled', 'AI maslahatchi', "Mijoz savollariga AI javob beradi (Mini App)"],
  ['ai_analytics_enabled', 'AI analitika', "Savdo bo'yicha AI tahlillar (bot)"],
];

async function renderSettings(c) {
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.getSettings();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  const s = r.settings || {};
  const st = await api.getState();

  c.innerHTML = `
    <div class="set-wrap">
      <div class="card">
        <div class="card-title">💱 Valyuta kursi</div>
        <div class="set-rate">
          <span>1 $ =</span>
          <input id="setRate" class="np-inp" type="number" min="1" step="any" value="${Number(s.usd_rate) || 0}" style="width:140px">
          <span>so'm</span>
          <button class="btn-soft" id="setRateSave">Saqlash</button>
        </div>
        <div class="set-hint">Narxlar bazada SO'MDA saqlanadi — kurs o'zgarsa so'mdagi narxlar O'ZGARMAYDI. Kurs faqat prixodda dollar bilan kiritish va $ ko'rsatkichlar uchun ishlatiladi.</div>
        <div id="setRateMsg" class="px-msg"></div>
      </div>

      <div class="card">
        <div class="card-title">⚙️ Funksiyalar</div>
        <div id="setFlagWarn" class="set-warn hidden">⚠️ Dona va optom narx ikkalasi ham o'chiq — tizim dona narxga qaytadi. Kamida bittasini yoqing.</div>
        ${SETTING_FLAGS.map(([key, label, desc]) => `
          <div class="set-row">
            <div class="set-txt"><b>${esc(label)}</b><small>${esc(desc)}</small></div>
            <label class="sw"><input type="checkbox" class="set-flag" data-k="${key}" ${s[key] ? 'checked' : ''}><i></i></label>
          </div>`).join('')}
      </div>

      <div class="card">
        <div class="card-title">🎁 Mijoz bonusi</div>
        <div class="set-row">
          <div class="set-txt"><b>Bonus tizimi</b><small>Mijozga biriktirilgan har bir sotuvdan quyidagi foizda bonus yig'iladi — mijoz kartochkasida ko'rinadi va kuzatiladi</small></div>
          <label class="sw"><input type="checkbox" id="setBonusOn" ${s.bonus_enabled ? 'checked' : ''}><i></i></label>
        </div>
        <div class="set-rate">
          <span>Har xariddan</span>
          <input id="setBonusPct" class="np-inp" type="number" min="0" max="100" step="any" value="${Number(s.bonus_percent) || 0}" style="width:90px">
          <span>% bonus</span>
          <button class="btn-soft" id="setBonusSave">Saqlash</button>
        </div>
        <div id="setBonusMsg" class="px-msg"></div>
      </div>

      <div class="card">
        <div class="card-title">🖥 Ilova</div>
        <div class="set-row"><div class="set-txt"><b>Server manzili</b><small>${esc(S.serverUrl)}</small></div></div>
        <div class="set-row"><div class="set-txt"><b>Versiya</b><small>v ${esc(st.version || '')}</small></div>
          <button class="btn-soft ghost" id="setUpdCheck">🔄 Yangilanishni tekshirish</button></div>
        <div class="set-hint">Yangilanish topilsa chap pastda banner chiqadi.</div>
      </div>
    </div>`;

  const re = (id) => document.getElementById(id);

  // Dona/optom ikkalasi o'chiq bo'lsa ogohlantirish
  const flagState = {}; SETTING_FLAGS.forEach(([k]) => { flagState[k] = !!s[k]; });
  const updWarn = () => {
    re('setFlagWarn').classList.toggle('hidden',
      !!(flagState.dona_enabled || flagState.wholesale_enabled));
  };
  updWarn();

  // Kursni saqlash — tasdiq bilan
  re('setRateSave').addEventListener('click', async () => {
    const msg = re('setRateMsg');
    const oldRate = Number(s.usd_rate) || 0;
    const newRate = parseFloat(re('setRate').value) || 0;
    if (newRate < 1) { msg.className = 'px-msg err'; msg.textContent = 'Kurs noto\'g\'ri'; return; }
    if (Math.round(newRate) === Math.round(oldRate)) { msg.className = 'px-msg'; msg.textContent = 'Kurs o\'zgarmadi'; return; }
    const ok = window.confirm(
      `USD kursi o'zgartirilsinmi?\n\n` +
      `Eski: 1$ = ${money(oldRate)} so'm\nYangi: 1$ = ${money(newRate)} so'm\n\n` +
      `So'mdagi narxlar O'ZGARMAYDI — kurs faqat dollar bilan kiritish/ko'rsatishga ta'sir qiladi.`);
    if (!ok) return;
    const btn = re('setRateSave'); btn.disabled = true; btn.textContent = 'Saqlanyapti…';
    const rr = await api.saveSettings({ usd_rate: newRate });
    btn.disabled = false; btn.textContent = 'Saqlash';
    if (!rr.ok) { if (rr.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = rr.error || 'Xatolik'; return; }
    s.usd_rate = newRate; S.usdRate = newRate;
    invalidateProducts();               // so'mdagi narxlar o'zgardi
    msg.className = 'px-msg'; msg.textContent = '';
    toast(`✓ Kurs saqlandi: 1$ = ${money(newRate)} so'm`);
  });

  // 🎁 Bonus sozlamalari
  re('setBonusOn').addEventListener('change', async () => {
    const chk = re('setBonusOn');
    chk.disabled = true;
    const rr = await api.saveSettings({ bonus_enabled: chk.checked });
    chk.disabled = false;
    if (!rr.ok) { if (rr.authRequired) return doLogout(); chk.checked = !chk.checked; toast('⚠️ ' + (rr.error || 'Saqlanmadi')); return; }
    s.bonus_enabled = chk.checked;
    toast(chk.checked ? '✓ Bonus tizimi yoqildi' : '✓ Bonus tizimi o\'chirildi');
  });
  re('setBonusSave').addEventListener('click', async () => {
    const msg = re('setBonusMsg');
    const pct = parseFloat(re('setBonusPct').value);
    if (isNaN(pct) || pct < 0 || pct > 100) { msg.className = 'px-msg err'; msg.textContent = 'Foiz 0–100 orasida bo\'lsin'; return; }
    const btn = re('setBonusSave'); btn.disabled = true; btn.textContent = 'Saqlanyapti…';
    const rr = await api.saveSettings({ bonus_percent: pct });
    btn.disabled = false; btn.textContent = 'Saqlash';
    if (!rr.ok) { if (rr.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = rr.error || 'Xatolik'; return; }
    s.bonus_percent = pct; msg.className = 'px-msg'; msg.textContent = '';
    toast(`✓ Bonus foizi saqlandi: ${pct}%`);
  });

  // Funksiya bayroqlari — darhol saqlanadi, xatoda qaytariladi
  c.querySelectorAll('.set-flag').forEach((chk) => chk.addEventListener('change', async () => {
    const key = chk.dataset.k;
    const val = chk.checked;
    chk.disabled = true;
    const rr = await api.saveSettings({ [key]: val });
    chk.disabled = false;
    if (!rr.ok) {
      if (rr.authRequired) return doLogout();
      chk.checked = !val;
      toast('⚠️ ' + (rr.error || 'Saqlanmadi'));
      return;
    }
    flagState[key] = val; s[key] = val;
    updWarn();
    const label = (SETTING_FLAGS.find(([k]) => k === key) || [])[1] || key;
    toast(`✓ ${label}: ${val ? 'yoqildi' : "o'chirildi"}`);
  }));

  // Yangilanishni qo'lda tekshirish
  re('setUpdCheck').addEventListener('click', async () => {
    const b = re('setUpdCheck');
    b.disabled = true; b.textContent = 'Tekshirilmoqda…';
    try { await api.checkUpdate(); } catch (_) {}
    setTimeout(async () => {
      b.disabled = false; b.textContent = '🔄 Yangilanishni tekshirish';
      try {
        const u = await api.getUpdate();
        if (!u || (!u.available && !u.downloaded && !u.downloading)) toast('✓ Eng so\'nggi versiya o\'rnatilgan');
      } catch (_) {}
    }, 3000);
  });
}

// ── Umumiy: barcha mahsulotlarni yuklash (tez: katta sahifa + parallel) ──────
// Yangi server `limit=500` ni qo'llaydi — katalog 1-2 so'rovda keladi.
// Eski server 20 talik qaytaradi — qolgan sahifalarni PARALLEL olamiz
// (avvalgi ketma-ket usul yuzlab so'rov bilan sahifani sekinlashtirardi).
// Natija qisqa muddat keshlanadi: Tovarlar/Prixod/Sennik tablari almashganda
// har safar qayta yuklamaydi. Saqlash/prixoddan keyin kesh tozalanadi.
let _prodCache = null;               // { items, ts }
const PROD_CACHE_MS = 60 * 1000;
function invalidateProducts() { _prodCache = null; }

async function fetchAllProducts(force) {
  if (!force && _prodCache && (Date.now() - _prodCache.ts) < PROD_CACHE_MS) {
    return { ok: true, items: _prodCache.items };
  }
  const first = await api.getProducts(0, 500);
  if (!first.ok) return { ok: false, error: first.error, authRequired: first.authRequired };
  // Server «keyingi SKU» ni aniq biladi (nofaol tovarlar ham hisobda) —
  // yangi tovar modalida ko'rsatish uchun saqlab qo'yamiz.
  if (Number(first.next_sku) > 0) S.nextSku = Number(first.next_sku);
  let all = first.items || [];
  const ps = Number(first.page_size) || all.length || 20;
  const total = Number(first.total) || all.length;
  if (first.has_more && ps > 0) {
    const pages = [];
    for (let p = 1; p * ps < total; p++) pages.push(p);
    for (let i = 0; i < pages.length; i += 8) {          // 8 taliklarda parallel
      const chunk = pages.slice(i, i + 8);
      const rs = await Promise.all(chunk.map((p) => api.getProducts(p, 500)));
      for (const r of rs) {
        if (!r.ok) return { ok: false, error: r.error, authRequired: r.authRequired };
        all = all.concat(r.items || []);
      }
    }
    // Parallel yuklashda ro'yxat o'zgargan bo'lsa — dublikatni tozalab, tartiblaymiz
    const seen = new Set();
    all = all.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
    all.sort((a, b) => (a.id || 0) - (b.id || 0));
  }
  _prodCache = { items: all, ts: Date.now() };
  return { ok: true, items: all };
}

function paymentMeta(pay) {
  return ({
    cash: { label: '💵 Naqd', cls: 'green' },
    card: { label: '💳 Karta', cls: 'blue' },
    click: { label: '⚡ Click', cls: 'blue' },
    qarz: { label: '🤝 Qarz', cls: 'gold' },
    split: { label: '💵💳 Aralash', cls: 'blue' },
    rasxod: { label: '📦 Rasxod', cls: 'gray' },
    qaytarish: { label: '↩️ Qaytarish', cls: 'red' },
  })[pay] || { label: esc(pay || ''), cls: 'gray' };
}

// ── HISOBOT: Cheklar (barcha cheklar ro'yxati + detal) ───────────────────────
async function renderReceipts(c) {
  const st = renderReceipts;
  if (st._pay == null) st._pay = '';
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const since = st._date ? `${st._date} 00:00:00` : '';
  const r = await api.getRecentSales(since);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  let sales = r.sales || [];
  if (st._date) sales = sales.filter((s) => (s.created_at || '').slice(0, 10) === st._date);
  st._all = sales;
  if (st._selId && !sales.some((s) => s.id === st._selId)) st._selId = null;
  drawReceipts(c);
}

function drawReceipts(c) {
  const st = renderReceipts;
  const q = (st._q || '').toLowerCase();
  let list = st._all || [];
  if (st._pay) list = list.filter((s) => s.payment === st._pay);
  if (q) list = list.filter((s) =>
    (s.receipt_no || '').toLowerCase().includes(q) ||
    (s.client_name || '').toLowerCase().includes(q) ||
    (s.items || []).some((it) => (it.name || '').toLowerCase().includes(q)));

  const total = list.reduce((a, s) => a + (s.is_return ? -1 : 1) * (s.total_sum || 0), 0);
  const sel = list.find((s) => s.id === st._selId) || null;
  const chips = [['', 'Hammasi'], ['cash', 'Naqd'], ['card', 'Karta'], ['click', 'Click'], ['split', 'Aralash'], ['qarz', 'Qarz'], ['qaytarish', 'Qaytarish']];

  c.innerHTML = `
    <div class="filters">
      <div class="filter"><label>Sana</label><input id="rcDate" type="date" value="${st._date || ''}"></div>
      <div class="filter" style="flex:1; min-width:220px"><label>Qidiruv</label>
        <input id="rcSearch" type="text" placeholder="Chek № · mijoz · tovar nomi" value="${esc(st._q || '')}"></div>
      <button class="btn-soft ghost" id="rcClear">Tozalash</button>
    </div>
    <div class="rc-chips">${chips.map(([k, l]) =>
      `<button class="rc-chip${st._pay === k ? ' active' : ''}" data-pay="${k}">${l}</button>`).join('')}</div>
    <div class="sum-chips" style="margin:14px 0">
      <div class="sum-chip"><div class="v">${int(list.length)}</div><div class="l">Cheklar</div></div>
      <div class="sum-chip"><div class="v">${money(total)}</div><div class="l">Jami summa</div></div>
    </div>
    <div class="master-detail">
      <div class="md-list">
        ${list.length ? list.map((s) => {
          const pm = paymentMeta(s.payment);
          return `<div class="md-row${s.id === st._selId ? ' active' : ''}" data-id="${s.id}">
            <div class="md-row-top"><b>#${esc(s.receipt_no || s.id)}</b><span class="pill ${pm.cls}">${pm.label}</span></div>
            <div class="md-row-sub"><span>${esc((s.created_at || '').slice(0, 16))}</span><b class="num">${money((s.is_return ? -1 : 1) * (s.total_sum || 0))}</b></div>
            ${s.client_name ? `<div class="md-row-cli">👤 ${esc(s.client_name)}</div>` : ''}
          </div>`;
        }).join('') : `<div class="chart-empty">Chek topilmadi</div>`}
      </div>
      <div class="md-detail">${sel ? receiptDetailHtml(sel) : `<div class="chart-empty">Chap tomondan chekni tanlang</div>`}</div>
    </div>`;

  const re = (id) => document.getElementById(id);
  re('rcDate').addEventListener('change', (e) => { st._date = e.target.value; st._selId = null; renderReceipts(c); });
  re('rcSearch').addEventListener('input', (e) => { st._q = e.target.value; drawReceipts(c); });
  re('rcClear').addEventListener('click', () => { st._date = ''; st._q = ''; st._pay = ''; st._selId = null; renderReceipts(c); });
  c.querySelectorAll('.rc-chip').forEach((b) => b.addEventListener('click', () => { st._pay = b.dataset.pay; drawReceipts(c); }));
  c.querySelectorAll('.md-row').forEach((row) => row.addEventListener('click', () => { st._selId = Number(row.dataset.id); drawReceipts(c); }));
}

function receiptDetailHtml(s) {
  const pm = paymentMeta(s.payment);
  const items = s.items || [];
  return `
    <div class="rc-d-head">
      <div><div class="rc-d-no">Chek #${esc(s.receipt_no || s.id)}</div>
        <div class="rc-d-meta">${esc((s.created_at || '').slice(0, 16))} · ${esc(s.cashier_name || '')}</div></div>
      <span class="pill ${pm.cls}">${pm.label}</span>
    </div>
    ${s.client_name ? `<div class="rc-d-cli">👤 ${esc(s.client_name)}</div>` : ''}
    <table class="tbl" style="margin-top:10px">
      <thead><tr><th>Nomi</th><th class="num">Miqdor</th><th class="num">Narx</th><th class="num">Summa</th></tr></thead>
      <tbody>${items.map((it) => `<tr>
        <td>${esc(it.name)}</td>
        <td class="num">${money(it.qty)}</td>
        <td class="num">${money(it.price_sum)}</td>
        <td class="num">${money((it.qty || 0) * (it.price_sum || 0))}</td>
      </tr>`).join('') || `<tr><td colspan="4"><div class="chart-empty">Tovarlar yo'q</div></td></tr>`}</tbody>
    </table>
    <div class="rc-d-tot">
      ${s.discount_sum ? `<div><span>Chegirma</span><b>${money(s.discount_sum)}</b></div>` : ''}
      <div class="rc-d-grand"><span>Jami</span><b>${money(s.total_sum)} so'm</b></div>
    </div>`;
}

// ── TOVARLAR: Sennik (narx teglari) chop etish ───────────────────────────────
async function renderPriceTags(c) {
  const st = renderPriceTags;
  if (!st._sel) st._sel = new Map();   // id → count
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await fetchAllProducts();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  st._items = r.items;
  // Printerlar ro'yxati + saqlangan sennik sozlamasi (bir marta, tab ochilganda)
  if (!st._cfg) {
    try { st._printers = await api.getPrinters(); } catch (_) { st._printers = []; }
    if (!Array.isArray(st._printers)) st._printers = [];
    const S = await api.getState();
    st._cfg = { printer: S.labelPrinter || '', w: S.labelW || 30, h: S.labelH || 20 };
  }
  drawPriceTags(c);
}

function drawPriceTags(c) {
  const st = renderPriceTags;
  const q = (st._q || '').toLowerCase();
  let items = st._items || [];
  if (q) items = items.filter((p) =>
    (p.name || '').toLowerCase().includes(q) ||
    String(p.id).includes(q) ||
    (p.barcode || '').includes(q));
  items = items.slice(0, 300);
  const totalTags = [...st._sel.values()].reduce((a, n) => a + n, 0);

  const cfg = st._cfg || { printer: '', w: 30, h: 20 };
  const printers = st._printers || [];
  const prOpts = ['<option value="">Tizim oynasi (tanlash)</option>']
    .concat(printers.map((p) =>
      `<option value="${esc(p.name)}" ${p.name === cfg.printer ? 'selected' : ''}>${esc(p.display || p.name)}</option>`))
    .join('');

  c.innerHTML = `
    <div class="filters">
      <div class="filter" style="flex:1; min-width:200px"><label>Tovar qidirish</label>
        <input id="ptSearch" type="text" placeholder="Nomi · SKU · barcode" value="${esc(st._q || '')}"></div>
      <div class="filter" style="min-width:180px"><label>Printer</label>
        <select id="ptPrinter">${prOpts}</select></div>
      <div class="filter" style="width:84px"><label>En (mm)</label>
        <input id="ptW" type="number" min="10" step="1" value="${esc(cfg.w)}"></div>
      <div class="filter" style="width:84px"><label>Bo'yi (mm)</label>
        <input id="ptH" type="number" min="10" step="1" value="${esc(cfg.h)}"></div>
      <button class="btn-soft" id="ptPrint">🖨 Chop etish (${int(totalTags)} ta)</button>
      <button class="btn-soft ghost" id="ptClear">Tozalash</button>
    </div>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead><tr><th style="width:42px"></th><th>SKU</th><th>Nomi</th><th class="num">Narx</th><th class="num" style="width:120px">Nusxa</th></tr></thead>
        <tbody>
          ${items.map((p) => {
            const cnt = st._sel.get(p.id) || 0;
            const price = p.sell_price_sum || p.price_sum || 0;
            return `<tr data-id="${p.id}">
              <td><input type="checkbox" class="pt-chk" data-id="${p.id}" ${cnt ? 'checked' : ''}></td>
              <td>${esc(p.id)}</td>
              <td>${esc(p.name)}</td>
              <td class="num">${money(price)}</td>
              <td class="num"><input type="number" min="0" step="1" class="pt-cnt qty-inp" data-id="${p.id}" value="${cnt || 1}"></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;

  const re = (id) => document.getElementById(id);
  re('ptSearch').addEventListener('input', (e) => { st._q = e.target.value; drawPriceTags(c); });
  re('ptClear').addEventListener('click', () => { st._sel.clear(); drawPriceTags(c); });
  re('ptPrint').addEventListener('click', () => doPrintTags(c));
  // Printer / yorliq o'lchami — o'zgarsa saqlaymiz (qayta render shart emas)
  const saveCfg = () => { try { api.saveLabelCfg(st._cfg); } catch (_) {} };
  re('ptPrinter').addEventListener('change', (e) => { st._cfg.printer = e.target.value; saveCfg(); });
  re('ptW').addEventListener('change', (e) => { st._cfg.w = Math.max(10, parseInt(e.target.value, 10) || 30); saveCfg(); });
  re('ptH').addEventListener('change', (e) => { st._cfg.h = Math.max(10, parseInt(e.target.value, 10) || 20); saveCfg(); });
  c.querySelectorAll('.pt-chk').forEach((chk) => chk.addEventListener('change', (e) => {
    const id = Number(chk.dataset.id);
    if (e.target.checked) {
      const inp = c.querySelector(`.pt-cnt[data-id="${id}"]`);
      st._sel.set(id, Math.max(1, parseInt(inp && inp.value, 10) || 1));
    } else st._sel.delete(id);
    // faqat hisoblagichni yangilaymiz (fokus yo'qolmasin)
    re('ptPrint').textContent = `🖨 Chop etish (${int([...st._sel.values()].reduce((a, n) => a + n, 0))} ta)`;
  }));
  c.querySelectorAll('.pt-cnt').forEach((inp) => inp.addEventListener('input', () => {
    const id = Number(inp.dataset.id);
    const n = Math.max(0, parseInt(inp.value, 10) || 0);
    if (n > 0) { st._sel.set(id, n); const chk = c.querySelector(`.pt-chk[data-id="${id}"]`); if (chk) chk.checked = true; }
    else st._sel.delete(id);
    re('ptPrint').textContent = `🖨 Chop etish (${int([...st._sel.values()].reduce((a, n2) => a + n2, 0))} ta)`;
  }));
}

// Narxni faqat raqam qilib formatlaydi (probel = mingliklar), "so'm" YO'Q.
// TSPL ichki shrifti ASCII bo'lgani uchun oddiy probel ishlatamiz (nbsp emas).
function priceFmt(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

async function doPrintTags(c) {
  const st = renderPriceTags;
  const cfg = st._cfg || { printer: '', w: 30, h: 20 };
  if (!cfg.printer) { toast('Avval printer tanlang'); return; }

  // Har bir tovar — bitta yozuv (count = nusxa soni). SKU = tovar id si.
  const tags = [];
  for (const [id, cnt] of st._sel) {
    const p = (st._items || []).find((x) => x.id === id);
    if (!p) continue;
    const price = p.sell_price_sum || p.price_sum || 0;
    tags.push({ sku: String(p.id), priceText: priceFmt(price), count: cnt });
  }
  if (!tags.length) { toast('Avval tovar belgilang'); return; }
  const total = tags.reduce((a, t) => a + t.count, 0);

  const r = await api.printLabels({ printer: cfg.printer, w: cfg.w, h: cfg.h, tags });
  if (r && r.ok) {
    toast(`✓ ${total} ta sennik chop etildi`);
    st._sel.clear();
    if (c) drawPriceTags(c);
  } else {
    toast(`Chop etishda xato${r && r.error ? ': ' + r.error : ''}`);
  }
}

// ── Prixod tovarlaridan sennik chop etish (modal: o'chirish + nusxa soni) ────
// Joriy prixod ro'yxatidagi (_lines) tovarlarni tayyor spiska qilib ochadi:
// keraksizini o'chirish, har biriga nusxa sonini tanlash, so'ng printerga chiqarish.
async function openPxLabelPrint() {
  const lines = (renderPrixod._lines || []).filter((l) => l && l.id != null);
  if (!lines.length) { toast('Avval ro\'yxatga tovar qo\'shing'); return; }
  const rows = lines.map((l) => ({
    sku: String(l.id),
    name: l.name || '',
    price: Number(l.narx) || 0,
    count: Math.max(1, Math.round(Number(l.miqdori) || 1)),
  }));
  return openLabelPrintModal(rows);
}

// Tarixdagi saqlangan prixod hujjatidan sennik chop etish (items: {id,name,sell,qty})
function openLabelPrintModalFromPurchase(p) {
  const rows = ((p && p.items) || [])
    .filter((it) => it && it.id != null)
    .map((it) => ({
      sku: String(it.id),
      name: it.name || '',
      price: Number(it.sell) || 0,
      count: Math.max(1, Math.round(Number(it.qty) || 1)),
    }));
  if (!rows.length) { toast('Bu prixodda SKU li tovar yo\'q'); return; }
  return openLabelPrintModal(rows);
}

// Umumiy chop-modal: rows = [{sku,name,price,count}] — o'chirish + nusxa soni + chop etish
async function openLabelPrintModal(rows) {
  if (!rows || !rows.length) { toast('Ro\'yxat bo\'sh'); return; }

  let printers = [];
  try { printers = await api.getPrinters(); } catch (_) {}
  if (!Array.isArray(printers)) printers = [];
  const S = await api.getState();
  const cfg = { printer: S.labelPrinter || '', w: S.labelW || 30, h: S.labelH || 20 };

  const old = document.getElementById('plOverlay');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'plOverlay';
  ov.className = 'np-overlay';

  const draw = () => {
    const total = rows.reduce((a, r) => a + (Number(r.count) || 0), 0);
    const prOpts = ['<option value="">— Printer tanlang —</option>'].concat(
      printers.map((p) => `<option value="${esc(p.name)}" ${p.name === cfg.printer ? 'selected' : ''}>${esc(p.display || p.name)}</option>`)
    ).join('');
    ov.innerHTML = `
      <div class="np-modal" style="max-width:700px">
        <div class="np-head"><span>🖨 Sennik chop etish — prixod tovarlari</span><button class="np-x" id="plClose">✕</button></div>
        <div class="np-body">
          <div class="filters" style="align-items:flex-end;margin-bottom:10px">
            <div class="filter" style="min-width:200px"><label>Printer</label><select id="plPrinter">${prOpts}</select></div>
            <div class="filter" style="width:84px"><label>En (mm)</label><input id="plW" type="number" min="10" step="1" value="${esc(cfg.w)}"></div>
            <div class="filter" style="width:84px"><label>Bo'yi (mm)</label><input id="plH" type="number" min="10" step="1" value="${esc(cfg.h)}"></div>
          </div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead><tr><th>№</th><th>SKU</th><th>Nomi</th><th class="num">Narx</th><th class="num" style="width:110px">Nusxa</th><th style="width:40px"></th></tr></thead>
              <tbody>
                ${rows.map((r, i) => `<tr data-i="${i}">
                  <td>${i + 1}</td><td>${esc(r.sku)}</td><td>${esc(r.name)}</td>
                  <td class="num">${money(r.price)}</td>
                  <td class="num"><input type="number" min="0" step="1" class="qty-inp pl-cnt" data-i="${i}" value="${r.count}"></td>
                  <td><button class="px-del pl-del" data-i="${i}" title="Ro'yxatdan o'chirish">✕</button></td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="np-foot">
          <button class="btn-soft ghost" id="plCancel">Bekor</button>
          <button class="btn-soft" id="plPrint">🖨 Chop etish (${int(total)} ta)</button>
        </div>
      </div>`;

    const re = (id) => document.getElementById(id);
    const close = () => ov.remove();
    re('plClose').addEventListener('click', close);
    re('plCancel').addEventListener('click', close);
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });

    const saveCfg = () => { try { api.saveLabelCfg(cfg); } catch (_) {} };
    re('plPrinter').addEventListener('change', (e) => { cfg.printer = e.target.value; saveCfg(); });
    re('plW').addEventListener('change', (e) => { cfg.w = Math.max(10, parseInt(e.target.value, 10) || 30); saveCfg(); });
    re('plH').addEventListener('change', (e) => { cfg.h = Math.max(10, parseInt(e.target.value, 10) || 20); saveCfg(); });

    ov.querySelectorAll('.pl-cnt').forEach((inp) => inp.addEventListener('input', () => {
      const i = Number(inp.dataset.i);
      rows[i].count = Math.max(0, parseInt(inp.value, 10) || 0);
      const t = rows.reduce((a, r) => a + (Number(r.count) || 0), 0);
      const btn = re('plPrint'); if (btn) btn.textContent = `🖨 Chop etish (${int(t)} ta)`;
    }));
    ov.querySelectorAll('.pl-del').forEach((b) => b.addEventListener('click', () => {
      rows.splice(Number(b.dataset.i), 1);
      if (!rows.length) { close(); toast('Ro\'yxat bo\'sh'); return; }
      draw();
    }));

    re('plPrint').addEventListener('click', async () => {
      if (!cfg.printer) { toast('Avval printer tanlang'); return; }
      const tags = rows
        .filter((r) => (Number(r.count) || 0) > 0)
        .map((r) => ({ sku: r.sku, priceText: priceFmt(r.price), count: r.count }));
      if (!tags.length) { toast('Nusxa soni 0 — hech narsa tanlanmagan'); return; }
      const total = tags.reduce((a, t) => a + t.count, 0);
      const btn = re('plPrint'); btn.disabled = true; btn.textContent = 'Chop etilmoqda…';
      const rr = await api.printLabels({ printer: cfg.printer, w: cfg.w, h: cfg.h, tags });
      if (rr && rr.ok) { toast(`✓ ${total} ta sennik chop etildi`); close(); }
      else { toast(`Xato: ${rr && rr.error ? rr.error : 'chop etilmadi'}`); btn.disabled = false; btn.textContent = `🖨 Chop etish (${int(total)} ta)`; }
    });
  };

  // Avval DOM ga qo'shamiz, KEYIN draw() — draw ichida getElementById ishlashi uchun
  document.body.appendChild(ov);
  draw();
}

// ── OMBOR: Tovar qabul qilish (prixod — bir hujjatda ko'p tovar) ─────────────
async function renderPrixod(c) {
  const st = renderPrixod;
  if (!st._lines) st._lines = [];
  if (!st._view) st._view = 'history';     // default: oldingi prixodlar tarixi
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await fetchAllProducts();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  st._items = r.items;
  if (st._view === 'create') drawPrixod(c);
  else drawPrixodHistory(c);
}

// ── Oldingi prixodlar tarixi (purchases jurnali) ─────────────────────────────
async function drawPrixodHistory(c) {
  const st = renderPrixod;
  c.innerHTML = `<div class="loading">Tarix yuklanyapti…</div>`;
  const from = st._histFrom || '', to = st._histTo || '';
  const r = await api.prixodList(from, to);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">${esc(r.error || '')}</div>`;
    return;
  }
  const list = r.items || [], s = r.summary || {};
  c.innerHTML = `
    <div class="filters" style="align-items:center">
      <div class="filter"><label>Dan</label><input type="date" id="phFrom" value="${esc(from)}"></div>
      <div class="filter"><label>Gacha</label><input type="date" id="phTo" value="${esc(to)}"></div>
      <button class="btn-soft ghost" id="phClear">Tozalash</button>
      <div style="flex:1"></div>
      <button class="btn-soft" id="phNew">➕ Yangi qabul (prixod)</button>
    </div>
    <div class="ph-sum">📦 <b>${int(s.count || 0)}</b> ta prixod · Umumiy tannarx: <b>${money(s.total_cost || 0)}</b> · Umumiy narx: <b>${money(s.total_sell || 0)}</b> · Natsenka: <b>${s.markup || 0}%</b></div>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead><tr><th>№</th><th>Sana</th><th>Xodim</th><th class="num">Tovar</th><th class="num">Umumiy tannarx</th><th class="num">Umumiy narx</th><th class="num">Natsenka</th></tr></thead>
        <tbody>
          ${list.length ? list.map((p) => phRowHtml(p)).join('')
            : `<tr><td colspan="7"><div class="chart-empty">Hali prixod yo'q — «Yangi qabul» bilan boshlang. Saqlangan har prixod shu yerda ko'rinadi.</div></td></tr>`}
        </tbody>
      </table>
    </div>`;
  const re = (id) => document.getElementById(id);
  re('phNew').addEventListener('click', () => { st._view = 'create'; drawPrixod(c); });
  re('phClear').addEventListener('click', () => { st._histFrom = ''; st._histTo = ''; drawPrixodHistory(c); });
  re('phFrom').addEventListener('change', (e) => { st._histFrom = e.target.value; drawPrixodHistory(c); });
  re('phTo').addEventListener('change', (e) => { st._histTo = e.target.value; drawPrixodHistory(c); });
  c.querySelectorAll('.ph-row').forEach((row) => row.addEventListener('click', () => {
    c.querySelectorAll('.ph-det-' + row.dataset.id).forEach((el) => el.classList.toggle('hidden'));
    row.classList.toggle('open');
  }));
  // Tarixdagi prixod tovarlaridan sennik chop etish
  c.querySelectorAll('.ph-print').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const p = list.find((x) => String(x.id) === String(b.dataset.pid));
    if (p) openLabelPrintModalFromPurchase(p);
  }));
}

function phRowHtml(p) {
  const markup = (p.total_cost > 0) ? Math.round((p.total_sell - p.total_cost) / p.total_cost * 100) : 0;
  const det = (p.items || []).map((it) => `<tr class="ph-det ph-det-${p.id} hidden">
      <td></td><td colspan="2" class="ph-det-name">${esc(it.name || '')}</td>
      <td class="num">${money(it.qty)} ${esc(it.unit || '')}</td>
      <td class="num">${money(it.cost)}</td><td class="num">${money(it.sell)}</td><td></td></tr>`).join('');
  // Kengaytirilgan detalda — shu prixod tovarlaridan sennik chop etish tugmasi
  const printRow = `<tr class="ph-det ph-det-${p.id} hidden ph-print-row">
      <td colspan="7" style="text-align:right">
        <button class="btn-soft ph-print" data-pid="${p.id}">🖨 Sennik chop et</button></td></tr>`;
  return `<tr class="ph-row" data-id="${p.id}" title="Tovarlarni ko'rish">
      <td>#${p.id}</td><td>${esc(p.created_at || '')}</td><td>${esc(p.employee_name || '')}</td>
      <td class="num">${int(p.item_count || 0)}</td><td class="num">${money(p.total_cost || 0)}</td>
      <td class="num">${money(p.total_sell || 0)}</td><td class="num">${markup}%</td>
    </tr>${det}${printRow}`;
}

function pxNextSku() {
  // Server aytgan aniq qiymat (nofaol tovarlar ham hisobda) — birinchi navbatda
  if (Number(S.nextSku) > 0) return Number(S.nextSku);
  // Eski server bilan fallback: keshdan taxminiy (faqat 5 xonali idlar)
  const items = renderPrixod._items || [];
  const max = items.reduce((m, p) => {
    const id = Number(p.id) || 0;
    return (id <= 99999) ? Math.max(m, id) : m;
  }, 9999);
  return max + 1;
}

function drawPrixod(c) {
  const st = renderPrixod;
  if (!st._currency) st._currency = 'sum';
  if (st._rate == null) st._rate = Number(S.usdRate) || 12500;
  const usd = st._currency === 'usd';
  const lines = st._lines;
  const totalQty = lines.reduce((a, l) => a + (Number(l.miqdori) || 0), 0);
  const totalCost = lines.reduce((a, l) => a + (Number(l.miqdori) || 0) * (Number(l.tannarx) || 0), 0);

  c.innerHTML = `
    <div class="filters" style="align-items:center">
      <div class="filter"><label>Sana</label><span>${esc(ymd(tashkentNow()))}</span></div>
      <div class="filter"><label>Valyuta (kiritish)</label>
        <button class="btn-soft px-cur${usd ? ' usd' : ''}" id="pxCur" title="So'm ⇄ Dollar — bossangiz almashadi">${usd ? '💲 Dollar' : "💵 So'm"}</button></div>
      ${usd ? `<div class="filter" style="width:140px"><label>Kurs (1$ = so'm)</label>
        <input id="pxRate" type="number" min="1" step="any" value="${esc(st._rate)}"></div>` : ''}
      <div class="filter" style="min-width:210px"><label>Yetkazib beruvchi *</label>
        <select id="pxSupplier" class="px-sup-sel"><option value="0">— tanlang —</option></select></div>
      <div class="filter" style="flex:1; min-width:260px; position:relative">
        <label>Tovar qidirib qo'shish</label>
        <input id="pxSearch" type="text" placeholder="Nomi · SKU · barcode bo'yicha qidiring" autocomplete="off">
        <div id="pxResults" class="px-results hidden"></div>
      </div>
      <button class="btn-soft ghost" id="pxBack">← Tarix</button>
      <input type="file" id="pxPhoto" accept="image/*" hidden>
      <button class="btn-soft px-ai" id="pxScan">📷 Rasmdan to'ldirish (AI)</button>
      <button class="btn-soft ghost" id="pxNew">➕ Yangi tovar</button>
      <button class="btn-soft ghost" id="pxPrintLbl">🖨 Sennik chop et</button>
      <button class="btn-soft" id="pxSave">💾 Saqlash (${int(lines.length)} tovar)</button>
    </div>

    ${pxScanSummaryHtml()}
    ${pxReviewHtml()}

    <div class="tbl-wrap">
      <table class="tbl px-tbl">
        <thead><tr>
          <th>№</th><th>Artikul</th><th>Nomi</th><th class="num">Qoldiq</th><th>O'lchov</th>
          <th class="num">Miqdori</th><th class="num">Eski tannarx</th><th class="num">Tannarxi${usd ? ' ($)' : " (so'm)"}</th><th class="num">Narxi</th><th class="num">Jami</th><th></th>
        </tr></thead>
        <tbody id="pxBody">
          ${lines.length ? lines.map((l, i) => pxRowHtml(l, i)).join('')
            : `<tr><td colspan="11"><div class="chart-empty">Qabul qilish uchun tovarlarni yuqoridan qidirib qo'shing</div></td></tr>`}
        </tbody>
        ${lines.length ? `<tfoot><tr class="px-foot">
          <td colspan="5" class="num"><b>Jami:</b></td>
          <td class="num"><b>${money(totalQty)}</b></td>
          <td></td><td></td><td></td>
          <td class="num"><b id="pxTotCost">${money(totalCost)}</b></td><td></td>
        </tr></tfoot>` : ''}
      </table>
    </div>
    <div id="pxMsg" class="px-msg" style="margin-top:12px"></div>`;

  const re = (id) => document.getElementById(id);

  // Yetkazib beruvchi (majburiy) — saqlashda qabul qilingan tovarlarga biriktiriladi
  const pxSup = re('pxSupplier');
  if (pxSup) {
    loadSuppliers().then(() => {
      pxSup.innerHTML = '<option value="0">— tanlang —</option>' + supOptions(st._supplierId || 0);
      pxSup.value = String(st._supplierId || 0);
    });
    pxSup.addEventListener('change', () => {
      st._supplierId = Number(pxSup.value) || 0;
      pxSup.classList.remove('need');
    });
  }

  // Qidiruv → natijalar ro'yxati
  const search = re('pxSearch');
  const results = re('pxResults');
  const renderResults = () => {
    const q = (search.value || '').trim().toLowerCase();
    if (!q) { results.classList.add('hidden'); results.innerHTML = ''; return; }
    const hits = (st._items || []).filter((p) =>
      (p.name || '').toLowerCase().includes(q) || String(p.id).includes(q)
      || prodCodes(p).some((cd) => cd.includes(q))
    ).slice(0, 8);
    results.innerHTML = hits.length
      ? hits.map((p) => `<div class="px-res" data-id="${p.id}">
          <span><b>${esc(p.name)}</b> <small>SKU ${esc(p.id)}</small></span>
          <span class="num">${money(p.qty)} ${esc(p.unit || '')}</span></div>`).join('')
      : `<div class="px-res-empty">Topilmadi — «Yangi tovar» tugmasidan qo'shing</div>`;
    results.classList.remove('hidden');
    results.querySelectorAll('.px-res').forEach((row) => row.addEventListener('click', () => {
      pxAddLine(Number(row.dataset.id), c); search.value = ''; results.classList.add('hidden'); search.focus();
    }));
  };
  search.addEventListener('input', renderResults);
  search.addEventListener('focus', renderResults);
  // Doimiy bitta global tinglovchi: tashqariga bosilsa natijalar yopiladi.
  // (Avval { once:true } edi — birinchi bosishdan keyin ishlamay qolardi.)
  if (!drawPrixod._outsideClickBound) {
    drawPrixod._outsideClickBound = true;
    document.addEventListener('click', (e) => {
      const res = document.getElementById('pxResults');
      const inp = document.getElementById('pxSearch');
      if (res && !res.contains(e.target) && e.target !== inp) res.classList.add('hidden');
    });
  }

  // Qator inputlari (miqdor/tannarx/narx) → modelni yangilab Jami/footerni qayta hisoblash
  c.querySelectorAll('.px-inp').forEach((inp) => inp.addEventListener('input', () => {
    const i = Number(inp.dataset.i), field = inp.dataset.f;
    if (field === 'tannarx' && st._currency === 'usd') {
      // Input USD da kiritiladi — modelga so'mga aylantirib saqlaymiz
      // (kursga ko'paytirib, BUTUN so'mga: narx kasrli bo'lib qolmasin)
      const rate = Number(st._rate) || 12500;
      st._lines[i].tannarx = Math.round((parseFloat(inp.value) || 0) * rate);
    } else {
      st._lines[i][field] = inp.value;
    }
    const ln = st._lines[i];
    const rowJami = c.querySelector(`#pxJami-${i}`);
    if (rowJami) rowJami.textContent = money((Number(ln.miqdori) || 0) * (Number(ln.tannarx) || 0));
    if (field === 'tannarx') {
      // USD rejimidagi "= … so'm" maslahatini va eski↔yangi farq rangini yangilaymiz
      const hint = document.getElementById(`pxCurHint-${i}`);
      if (hint) hint.textContent = `= ${money(Number(ln.tannarx) || 0)} so'm`;
      const dd = document.getElementById(`pxDiff-${i}`);
      if (dd && ln._oldCost != null) dd.innerHTML = pxDiffHtml(ln._oldCost, Number(ln.tannarx) || 0);
    }
    const tot = st._lines.reduce((a, l) => a + (Number(l.miqdori) || 0) * (Number(l.tannarx) || 0), 0);
    const tc = re('pxTotCost'); if (tc) tc.textContent = money(tot);
  }));
  c.querySelectorAll('.px-del').forEach((b) => b.addEventListener('click', () => { st._lines.splice(Number(b.dataset.i), 1); drawPrixod(c); }));

  re('pxBack').addEventListener('click', () => { renderPrixod._view = 'history'; renderPrixod(c); });
  re('pxNew').addEventListener('click', () => openNewProductModal(c));
  re('pxPrintLbl').addEventListener('click', () => openPxLabelPrint());
  re('pxSave').addEventListener('click', () => pxConfirmSave(c));

  // Valyuta tugmasi (So'm ⇄ Dollar) va kurs
  re('pxCur').addEventListener('click', () => {
    st._currency = (st._currency === 'usd') ? 'sum' : 'usd';
    drawPrixod(c);
  });
  const pxRateInp = re('pxRate');
  if (pxRateInp) pxRateInp.addEventListener('change', () => {
    st._rate = Math.max(1, parseFloat(pxRateInp.value) || st._rate);
    drawPrixod(c);
  });

  // AI: rasmdan to'ldirish
  re('pxScan').addEventListener('click', () => re('pxPhoto').click());
  re('pxPhoto').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) pxScanFile(f, c);
  });
  // Tekshirish (review) qatorlari
  c.querySelectorAll('.px-rv-ok').forEach((b) => b.addEventListener('click', () => pxReviewConfirm(Number(b.dataset.i), c)));
  c.querySelectorAll('.px-rv-skip').forEach((b) => b.addEventListener('click', () => {
    renderPrixod._review.splice(Number(b.dataset.i), 1); drawPrixod(c);
  }));
}

function pxNorm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

function pxDiffHtml(oldC, newC) {
  oldC = Number(oldC) || 0; newC = Number(newC) || 0;
  if (!oldC) return newC ? `<div class="px-diff new">yangi tovar</div>` : '';
  if (newC === oldC) return `<div class="px-diff same">narx o'zgarmadi</div>`;
  const pct = Math.round((newC - oldC) / oldC * 100);
  const up = newC > oldC;            // qimmatladi → qizil, arzonladi → yashil
  return `<div class="px-diff ${up ? 'up' : 'down'}">${up ? '▲ qimmatladi +' + pct : '▼ arzonladi ' + pct}%</div>`;
}

function pxRowHtml(l, i) {
  const st = renderPrixod;
  const usd = st._currency === 'usd';
  const rate = Number(st._rate) || 12500;
  const jami = (Number(l.miqdori) || 0) * (Number(l.tannarx) || 0);
  const conf = (l._conf != null)
    ? `<span class="px-conf ${l._conf >= 0.8 ? 'ok' : 'mid'}" title="AI moslik ishonchi">${Math.round(l._conf * 100)}%</span> `
    : '';
  const rawHint = (l._rawName && pxNorm(l._rawName) !== pxNorm(l.name))
    ? `<div class="px-raw" title="Nakladnoyda shunday yozilgan">🧾 ${esc(l._rawName)}</div>` : '';
  const diff = (l._oldCost != null) ? pxDiffHtml(l._oldCost, Number(l.tannarx) || 0) : '';
  // Eski tannarx (o'zgarmas, ma'lumot uchun); yangi tovar bo'lsa "—"
  const eski = (Number(l._oldCost) > 0) ? money(l._oldCost) : '—';
  // Tannarx inputi joriy valyutada ko'rsatiladi; model esa har doim so'mda saqlanadi
  const tannarxVal = usd
    ? (Number(l.tannarx) ? +(Number(l.tannarx) / rate).toFixed(4) : '')
    : l.tannarx;
  const sumHint = usd
    ? `<div class="px-cur-hint" id="pxCurHint-${i}">= ${money(Number(l.tannarx) || 0)} so'm</div>` : '';
  return `<tr${l._conf != null ? ' class="px-scanned"' : ''}>
    <td>${i + 1}</td>
    <td>${esc(l.id)}</td>
    <td>${conf}${esc(l.name)}${rawHint}</td>
    <td class="num">${money(l.qty)}</td>
    <td>${esc(l.unit || 'dona')}</td>
    <td class="num"><input class="qty-inp px-inp" type="number" min="0" step="any" data-i="${i}" data-f="miqdori" value="${l.miqdori}"></td>
    <td class="num px-eski">${eski}</td>
    <td class="num"><input class="qty-inp px-inp" type="number" min="0" step="any" data-i="${i}" data-f="tannarx" value="${tannarxVal}">${sumHint}<span id="pxDiff-${i}">${diff}</span></td>
    <td class="num"><input class="qty-inp px-inp" type="number" min="0" step="any" data-i="${i}" data-f="narx" value="${l.narx}"></td>
    <td class="num"><b id="pxJami-${i}">${money(jami)}</b></td>
    <td><button class="px-del" data-i="${i}" title="O'chirish">✕</button></td>
  </tr>`;
}

function pxAddLine(id, c) {
  const st = renderPrixod;
  if (st._lines.some((l) => l.id === id)) { toast('Bu tovar allaqachon qo\'shilgan'); return; }
  const p = (st._items || []).find((x) => x.id === id);
  if (!p) return;
  st._lines.push({
    id: p.id, name: p.name, unit: p.unit || 'dona', qty: p.qty || 0,
    barcode: p.barcode || '', wholesale: p.wholesale_sum || 0,
    miqdori: 1, tannarx: p.cost_price_sum || 0, narx: p.sell_price_sum || p.price_sum || 0,
    _oldCost: Number(p.cost_price_sum) || 0,   // shu prixoddan OLDINGI tannarx (o'zgarmas)
  });
  drawPrixod(c);
}

// ── AI: nakladnoy rasmidan to'ldirish ────────────────────────────────────────
async function pxScanFile(file, c) {
  const ov = document.createElement('div');
  ov.className = 'px-scan-ov';
  ov.innerHTML = `<div class="px-scan-box"><div class="px-spin"></div>
    <div>🧾 AI nakladnoyni o'qiyapti…<br><small>${esc(file.name || '')} — biroz kuting</small></div></div>`;
  document.body.appendChild(ov);
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    const r = await api.prixodScan(buf, file.name || 'nakladnoy.jpg');
    ov.remove();
    if (!r.ok) {
      if (r.authRequired) return doLogout();
      toast('⚠️ ' + (r.error || 'AI nakladnoyni o\'qiy olmadi'));
      return;
    }
    applyScanResult(r, c);
  } catch (e) {
    ov.remove();
    toast('⚠️ Xato: ' + String(e && e.message || e));
  }
}

function applyScanResult(r, c) {
  const st = renderPrixod;
  if (!st._lines) st._lines = [];
  if (!st._review) st._review = [];
  let added = 0, dup = 0;
  (r.items || []).forEach((it) => {
    if (it.match) {
      const m = it.match;
      if (st._lines.some((l) => l.id === m.id)) { dup++; return; }
      st._lines.push({
        id: m.id, name: m.name, unit: m.unit || it.unit || 'dona', qty: m.qty || 0,
        barcode: m.barcode || '', wholesale: m.wholesale_sum || 0,
        miqdori: it.qty || 0, tannarx: it.new_price || m.cost_price_sum || 0,
        narx: m.sell_price_sum || 0,
        _oldCost: m.cost_price_sum || 0, _conf: m.confidence, _rawName: it.raw_name,
      });
      added++;
    } else {
      st._review.push({
        raw_name: it.raw_name, qty: it.qty, unit: it.unit,
        new_price: it.new_price, candidates: it.candidates || [],
      });
    }
  });
  st._scanInfo = { count: r.count || 0, matched: r.matched || 0, unmatched: r.unmatched || 0 };
  drawPrixod(c);
  toast(`🧾 ${added} ta avtomat qo'shildi` +
    (st._review.length ? `, ${st._review.length} ta tekshirish kerak` : '') +
    (dup ? ` (${dup} ta avval bor edi)` : ''));
}

function pxScanSummaryHtml() {
  const s = renderPrixod._scanInfo;
  if (!s) return '';
  return `<div class="px-scan-sum">🧾 AI o'qidi: <b>${int(s.count)}</b> qator ·
    <b class="ok">${int(s.matched)}</b> mos keldi ·
    <b class="mid">${int(s.unmatched)}</b> tekshirish kerak</div>`;
}

function pxReviewHtml() {
  const rv = renderPrixod._review || [];
  if (!rv.length) return '';
  return `<div class="px-review">
    <div class="px-review-h">⚠️ Tekshirish kerak — bular katalogdan aniq topilmadi. Tanlang yoki «Yangi tovar» qiling:</div>
    ${rv.map((it, i) => pxReviewRow(it, i)).join('')}
  </div>`;
}

function pxReviewRow(it, i) {
  const opts = (it.candidates || []).map((cnd, k) =>
    `<option value="${k}">${esc(cnd.name)} — ${Math.round((cnd.confidence || 0) * 100)}%</option>`).join('');
  return `<div class="px-rv-row">
    <div class="px-rv-name">🧾 <b>${esc(it.raw_name)}</b>
      <small>${money(it.qty)} ${esc(it.unit || '')} · ${money(it.new_price)} so'm</small></div>
    <select class="px-rv-sel" data-i="${i}">
      <option value="">— katalogdan tanlang —</option>
      ${opts}
      <option value="new">➕ Yangi tovar sifatida</option>
    </select>
    <button class="btn-soft px-rv-ok" data-i="${i}">✓ Qo'shish</button>
    <button class="px-del px-rv-skip" data-i="${i}" title="Tashlab ketish">✕</button>
  </div>`;
}

function pxReviewConfirm(i, c) {
  const st = renderPrixod;
  const it = st._review[i];
  if (!it) return;
  const sel = c.querySelector(`.px-rv-sel[data-i="${i}"]`);
  const val = sel ? sel.value : '';
  if (val === '') { toast('Avval katalogdan tanlang yoki «Yangi tovar»'); return; }
  if (val === 'new') {
    st._review.splice(i, 1);
    drawPrixod(c);
    openNewProductModal(c, { name: it.raw_name, cost: it.new_price, sell: it.new_price, unit: it.unit, qty: it.qty });
    return;
  }
  const cnd = (it.candidates || [])[Number(val)];
  if (!cnd) return;
  if (!st._lines.some((l) => l.id === cnd.id)) {
    st._lines.push({
      id: cnd.id, name: cnd.name, unit: cnd.unit || it.unit || 'dona', qty: cnd.qty || 0,
      barcode: cnd.barcode || '', wholesale: cnd.wholesale_sum || 0,
      miqdori: it.qty || 0, tannarx: it.new_price || cnd.cost_price_sum || 0,
      narx: cnd.sell_price_sum || 0,
      _oldCost: cnd.cost_price_sum || 0, _conf: cnd.confidence, _rawName: it.raw_name,
    });
  } else {
    toast('Bu tovar allaqachon qatorda bor');
  }
  st._review.splice(i, 1);
  drawPrixod(c);
}

// Saqlashdan oldin tasdiqlash: xulosa (tovar soni, umumiy miqdor/tannarx/narx) + izoh
function pxConfirmSave(c) {
  const st = renderPrixod;
  const lines = st._lines.filter((l) => (Number(l.miqdori) || 0) > 0);
  if (!lines.length) { toast('Kamida bitta tovarga miqdor kiriting'); return; }
  if (!st._supplierId) {
    toast('Avval yetkazib beruvchini tanlang');
    const sel = document.getElementById('pxSupplier');
    if (sel) { sel.classList.add('need'); sel.focus(); }
    return;
  }
  const totalQty = lines.reduce((a, l) => a + (Number(l.miqdori) || 0), 0);
  const totalCost = lines.reduce((a, l) => a + (Number(l.miqdori) || 0) * (Number(l.tannarx) || 0), 0);
  const totalSell = lines.reduce((a, l) => a + (Number(l.miqdori) || 0) * (Number(l.narx) || 0), 0);

  const old = document.getElementById('pcOverlay');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'pcOverlay';
  ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal" style="max-width:460px">
      <div class="np-head"><span>📦 Prixodni saqlash</span><button class="np-x" id="pcClose">✕</button></div>
      <div class="np-body">
        <div class="pc-sum">
          <div><span>Yetkazib beruvchi</span><b>${esc(supName(st._supplierId))}</b></div>
          <div><span>Tovar turlari</span><b>${int(lines.length)} xil</b></div>
          <div><span>Umumiy miqdor</span><b>${money(totalQty)}</b></div>
          <div><span>Umumiy tannarx</span><b>${money(totalCost)} so'm</b></div>
          <div><span>Umumiy sotuv narxi</span><b>${money(totalSell)} so'm</b></div>
        </div>
        <label class="np-l">Izoh (ixtiyoriy)</label>
        <input id="pcNote" class="np-inp" type="text" placeholder="masalan: yetkazib beruvchi nomi" value="${esc(st._note || '')}">
        <div class="pc-warn">⚠️ Saqlangach tovarlar qoldig'iga qo'shiladi va tannarx/narxlar yangilanadi.</div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost" id="pcCancel">Bekor</button>
        <button class="btn-soft" id="pcOk">✓ Ha, saqlash</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('pcClose').addEventListener('click', close);
  re('pcCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  const confirm = () => { st._note = re('pcNote').value.trim(); close(); pxSave(c); };
  re('pcOk').addEventListener('click', confirm);
  re('pcNote').addEventListener('keydown', (e) => { if (e.key === 'Enter') confirm(); });
  re('pcNote').focus();
}

async function pxSave(c) {
  const st = renderPrixod;
  const msg = document.getElementById('pxMsg');
  const lines = st._lines.filter((l) => (Number(l.miqdori) || 0) > 0);
  if (!lines.length) { msg.className = 'px-msg err'; msg.textContent = 'Kamida bitta tovarga miqdor kiriting'; return; }
  const btn = document.getElementById('pxSave');
  btn.disabled = true; btn.textContent = 'Saqlanyapti…';
  // Butun hujjatni bitta endpointga yuboramiz — qoldiq+narx yangilanadi VA tarixga yoziladi.
  const payload = {
    note: (st._note || ''),
    source: 'desktop-admin',
    supplier_id: st._supplierId || 0,
    lines: lines.map((l) => ({
      id: l.id, name: l.name, unit: l.unit,
      qty: Number(l.miqdori) || 0, cost: Number(l.tannarx) || 0,
      sell: Number(l.narx) || 0, wholesale: Number(l.wholesale) || 0,
    })),
  };
  const r = await api.prixodSave(payload);
  btn.disabled = false;
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    msg.className = 'px-msg err'; msg.textContent = r.error || 'Xatolik';
    return;
  }
  toast(`✓ Prixod #${r.id} saqlandi (${r.saved} tovar qabul qilindi)`);
  invalidateProducts();            // qoldiq/narx o'zgardi — katalog keshi eskirdi
  st._lines = [];
  st._review = [];
  st._scanInfo = null;
  st._view = 'history';          // saqlangach tarixga qaytamiz (yangi prixod ro'yxatda ko'rinadi)
  await renderPrixod(c);
}

// Yangi tovar yaratish modal'i (avtomat SKU, kerakmas maydonlarsiz)
// prefill — AI prixod review'dan keladi: { name, cost, sell, unit, qty }
function openNewProductModal(c, prefill, onCreated) {
  prefill = prefill || {};
  const old = document.getElementById('npOverlay');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay';
  ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal">
      <div class="np-head"><span>➕ Yangi tovar</span><button class="np-x" id="npClose">✕</button></div>
      <div class="np-body">
        <div class="np-sku">Artikul (SKU): <b>${int(pxNextSku())}</b> <small>— saqlaganda avtomat beriladi</small></div>
        <label class="np-l">Nomi *</label>
        <input id="npName" class="np-inp" type="text" placeholder="Tovar nomi" autofocus>
        <div class="np-2">
          <div><label class="np-l">O'lchov</label>
            <select id="npUnit" class="np-inp">
              <option value="dona">Dona</option><option value="kg">Kilogramm</option>
              <option value="litr">Litr</option><option value="metr">Metr</option><option value="upak">Upakovka</option>
            </select></div>
          <div><label class="np-l">Barkodlar <small>— yozib Enter (bir nechta bo'lishi mumkin)</small></label>
            <div class="bc-wrap" id="npBcWrap"><input id="npBarcode" class="bc-inp" type="text" placeholder="ixtiyoriy — skanerlang yoki yozing"></div></div>
        </div>
        <div class="np-3">
          <div><label class="np-l">Tannarx (so'm)</label><input id="npCost" class="np-inp" type="number" min="0" step="any" placeholder="0"></div>
          <div><label class="np-l">Sotuv narxi (so'm)</label><input id="npSell" class="np-inp" type="number" min="0" step="any" placeholder="0"></div>
          <div><label class="np-l">Ulgurji (so'm)</label><input id="npWhs" class="np-inp" type="number" min="0" step="any" placeholder="0"></div>
        </div>
        <label class="np-l">Yetkazib beruvchi</label>
        <select id="npSupplier" class="np-inp"><option value="0">— biriktirilmagan —</option></select>
        <div id="npMsg" class="px-msg"></div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost" id="npCancel">Bekor</button>
        <button class="btn-soft" id="npSave">Saqlash va qo'shish</button>
      </div>
    </div>`;
  document.body.appendChild(ov);

  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('npClose').addEventListener('click', close);
  re('npCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  // AI prixoddan kelgan qiymatlarni oldindan to'ldiramiz
  if (prefill.name) re('npName').value = prefill.name;
  if (prefill.unit) re('npUnit').value = prefill.unit;
  if (prefill.cost) re('npCost').value = prefill.cost;
  if (prefill.sell) re('npSell').value = prefill.sell;
  const npBc = bcChips('npBcWrap', 'npBarcode', []);
  re('npName').focus();
  // Yetkazib beruvchilar ro'yxatini dropdownga yuklaymiz (async)
  loadSuppliers().then(() => {
    const sel = re('npSupplier');
    if (sel) sel.innerHTML = '<option value="0">— biriktirilmagan —</option>' + supOptions(prefill.supplier_id || 0);
  });

  re('npSave').addEventListener('click', async () => {
    const name = re('npName').value.trim();
    const msg = re('npMsg');
    if (!name) { msg.className = 'px-msg err'; msg.textContent = 'Nomini kiriting'; return; }
    const btn = re('npSave'); btn.disabled = true; btn.textContent = 'Saqlanyapti…';
    const codes = npBc.get();
    const prod = {
      id: 0, name, unit: re('npUnit').value,
      barcode: codes[0] || '', barcodes: codes,
      cost_price_sum: parseFloat(re('npCost').value) || 0,
      sell_price_sum: parseFloat(re('npSell').value) || 0,
      wholesale_sum: parseFloat(re('npWhs').value) || 0,
      supplier_id: parseInt(re('npSupplier').value, 10) || 0,
      qty: 0,
    };
    const r = await api.productSave(prod);
    btn.disabled = false; btn.textContent = 'Saqlash va qo\'shish';
    if (!r.ok) { if (r.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = r.error || 'Xatolik'; return; }
    const np = r.product || { id: r.id, name, unit: prod.unit, qty: 0, barcode: prod.barcode, barcodes: codes,
      cost_price_sum: prod.cost_price_sum, sell_price_sum: prod.sell_price_sum, wholesale_sum: prod.wholesale_sum };
    if (Number(np.id) > 0) S.nextSku = Number(np.id) + 1;   // keyingi modal to'g'ri raqam ko'rsatsin
    if (Array.isArray(renderPrixod._items)) renderPrixod._items.push(np);
    invalidateProducts();             // umumiy katalog keshi ham yangilansin
    close();
    // Tovarlar ekranidan chaqirilgan bo'lsa — prixod jadvaliga tegmaymiz
    if (onCreated) { toast(`✓ «${name}» yaratildi (SKU ${np.id})`); onCreated(np); return; }
    pxAddLine(np.id, c);              // qabul qilish jadvaliga qator sifatida qo'shamiz
    const newLn = renderPrixod._lines.find((l) => l.id === np.id);
    if (newLn) {
      newLn._oldCost = 0;             // yangi tovar — eski narx yo'q (diff "yangi tovar")
      if (prefill.qty) newLn.miqdori = prefill.qty;
      if (prefill.cost) newLn.tannarx = prefill.cost;
      if (prefill.name) newLn._rawName = prefill.name;
      drawPrixod(c);
    }
    toast(`✓ «${name}» yaratildi (SKU ${np.id})`);
  });
}

// ── Hodisalar ────────────────────────────────────────────────────────────────
$('loginBtn').addEventListener('click', doLogin);
if ($('camsOfflineBtn')) $('camsOfflineBtn').addEventListener('click', camsOffline);
$('passInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
$('loginInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('passInput').focus(); });
$('logoutBtn').addEventListener('click', doLogout);

// ⌘R / Ctrl+R — ochiq bo'limni serverdan qayta yuklaydi (to'liq reload emas).
api.onRefresh(() => {
  if (!S.admin || !S.activeTab) return;
  renderActive();
  toast('Yangilandi');
});

// ── Avtomatik yangilanish banneri (sidebar) ──────────────────────────────────
function renderUpdateBox(u) {
  const box = $('updateBox');
  if (!box) return;
  if (!u || (!u.available && !u.downloaded && !u.downloading)) {
    box.classList.add('hidden'); box.innerHTML = ''; return;
  }
  let inner = `<div class="ub-title">⬆️ Yangilanish bor${u.version ? ' — v' + esc(u.version) : ''}</div>`;
  if (u.downloaded) {
    inner += `<div class="ub-sub">Tayyor — eskisini almashtirib qayta ochadi.</div>
      <button class="ub-btn" data-uact="install">Qayta ishga tushirish</button>`;
  } else if (u.downloading) {
    inner += `<div class="ub-sub">Yuklanmoqda… ${int(u.progress || 0)}%</div>
      <div class="ub-bar"><i style="width:${int(u.progress || 0)}%"></i></div>`;
  } else {
    inner += `<div class="ub-sub">${u.error ? '⚠ ' + esc(u.error) : 'Yangi versiyani yuklab oling.'}</div>
      <button class="ub-btn" data-uact="download">${u.error ? 'Qayta urinish' : 'Yuklab olish'}</button>`;
  }
  box.innerHTML = inner;
  box.classList.remove('hidden');
  const btn = box.querySelector('[data-uact]');
  if (btn) btn.addEventListener('click', () => {
    if (btn.dataset.uact === 'download') { api.downloadUpdate(); btn.disabled = true; btn.textContent = 'Yuklanmoqda…'; }
    else { api.installUpdate(); btn.disabled = true; btn.textContent = 'Ishga tushmoqda…'; }
  });
}

if (api.onUpdateState) api.onUpdateState(renderUpdateBox);
if (api.getUpdate) api.getUpdate().then(renderUpdateBox).catch(() => {});
if (api.checkUpdate) setTimeout(() => { api.checkUpdate(); }, 2500);

// Logo'ni asset bridge orqali ham yuklaymiz (build'da yo'l o'zgarsa)
api.getLogo().then((d) => {
  if (!d) return;
  document.querySelectorAll('img[src="logo.png"]').forEach((img) => { img.src = d; });
});

// ════════════════════════════════════════════════════════════════════════════
// 🖼 RASMSIZ TOVARLAR — Mini App'dagi bo'limning kompyuter varianti
// ════════════════════════════════════════════════════════════════════════════
// Qoida SERVERDA (bot/api_photos.py): surat fayl nomida tovar id si bo'lsa —
// o'zimizniki, aks holda "umumiy" (internetdan olingan, o'nta tovarda
// takrorlanadigan) rasm. Mijoz ilovasi va sayt faqat o'z suratlilarini
// ko'rsatadi, bu ro'yxat esa navbat bo'lib turadi.
// Kompyuterda ikki qulaylik bor: suratni fayldan tanlab yoki ustiga TASHLAB
// (drag & drop) yuklash mumkin va bir ekranda 100 tovar ko'rinadi.

function srvUrl(u) {
  if (!u) return '';
  return /^https?:/i.test(u) ? u : (String(S.serverUrl || '').replace(/\/+$/, '') + u);
}

async function renderNoPhoto(c) {
  const st = renderNoPhoto;
  if (st._q === undefined) { st._q = ''; st._stock = true; }
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const [sum, r] = await Promise.all([
    api.photosSummary(),
    api.noPhoto(0, st._q, st._stock, 100),
  ]);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  st._sum = sum.ok ? sum : null;
  st._items = r.items || [];
  st._total = r.total || 0;
  st._more = !!r.has_more;
  st._page = 0;
  drawNoPhoto(c);
}

function drawNoPhoto(c) {
  const st = renderNoPhoto;
  const x = st._sum;
  const rows = st._items;
  c.innerHTML = `
    ${x ? `<div class="sum-chips" style="margin-bottom:14px">
      <div class="sum-chip"><div class="v" id="npOwn">${int(x.own)}</div><div class="l">O'z surati bor</div></div>
      <div class="sum-chip"><div class="v" id="npGen">${int(x.generic)}</div><div class="l">Umumiy rasm</div></div>
      <div class="sum-chip"><div class="v" id="npMiss">${int(x.missing)}</div><div class="l">Rasmsiz</div></div>
    </div>
    <div class="card np-head">
      <label class="np-check"><input type="checkbox" id="npMode"${x.client_photo_only ? ' checked' : ''}>
        <span>Mijoz ilovasi va saytda faqat <b>o'z suratli</b> tovarlar ko'rinsin</span></label>
      ${x.generic ? `<button class="btn-soft" id="npClean">🧹 Umumiy rasmlarni tozalash (${int(x.generic)} ta)</button>
        <div class="np-hint">Takrorlanadigan va internetdan olingan rasmlar tovarlardan uziladi,
        fayllari serverdan o'chadi. Tovarning o'zi, narxi va qoldig'i tegilmaydi.</div>` : ''}
    </div>` : ''}
    <div class="filters" style="align-items:flex-end">
      <div class="filter" style="flex:1; min-width:220px"><label>Qidiruv</label>
        <input id="npSearch" type="text" placeholder="Tovar nomi yoki barcode" value="${esc(st._q || '')}"></div>
      <button class="btn-soft${st._stock ? '' : ' ghost'}" id="npStock">Faqat qoldig'i borlari</button>
      <button class="btn-soft ghost" id="npReload" title="Serverdan qayta yuklash">🔄 Yangilash</button>
    </div>
    <div class="np-tip">📷 tugmasini bosing yoki suratni to'g'ridan-to'g'ri qatorning ustiga tashlang.
      Server fonni kesib, do'kon uslubiga keltiradi — bu 10–60 soniya oladi.</div>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead><tr><th style="width:62px">Rasm</th><th>SKU</th><th>Nomi</th>
          <th class="num">Qoldiq</th><th class="num">Sotilgan</th><th class="num">Narxi</th>
          <th style="width:130px"></th></tr></thead>
        <tbody id="npBody">
          ${rows.length ? rows.map(npRowHtml).join('')
            : `<tr><td colspan="7"><div class="chart-empty">✅ Ro'yxat bo'sh — hamma tovarning o'z surati bor</div></td></tr>`}
        </tbody>
      </table>
    </div>
    <div class="np-foot">
      <span id="npCount">${int(st._total)} ta tovarda o'z surati yo'q</span>
      ${st._more ? `<button class="btn-soft ghost" id="npMore">Yana 100 ta ko'rsatish ↓</button>` : ''}
    </div>`;

  const re = (id) => document.getElementById(id);
  const srch = re('npSearch');
  srch.addEventListener('input', (e) => {
    st._q = e.target.value;
    clearTimeout(drawNoPhoto._t);
    drawNoPhoto._t = setTimeout(() => renderNoPhoto(c), 300);
  });
  re('npStock').addEventListener('click', () => { st._stock = !st._stock; renderNoPhoto(c); });
  re('npReload').addEventListener('click', () => renderNoPhoto(c));
  if (re('npMore')) re('npMore').addEventListener('click', () => npMore(c));
  if (re('npMode')) re('npMode').addEventListener('change', async (e) => {
    const r = await api.photosMode(e.target.checked);
    toast(r.ok ? (e.target.checked
      ? '✅ Mijozga faqat o\'z suratli tovarlar ko\'rinadi'
      : '✅ Mijozga barcha tovarlar ko\'rinadi')
      : ('⚠️ ' + (r.error || 'Saqlanmadi')));
  });
  if (re('npClean')) re('npClean').addEventListener('click', () => npClean(c));
  npBindRows(c);
}

function npRowHtml(p) {
  const rasm = p.generic_image
    ? `<img class="np-th" src="${esc(srvUrl(p.generic_image))}" alt="" loading="lazy"
            title="Hozirgi umumiy rasm" onerror="this.style.visibility='hidden'">`
    : `<span class="np-th np-no">📷</span>`;
  return `<tr data-pid="${p.id}">
      <td>${rasm}</td>
      <td>${esc(p.id)}</td>
      <td>${esc(p.name)}${p.generic_image ? ` <span class="np-tag">umumiy rasm</span>` : ''}</td>
      <td class="num">${nf.format(Number(p.qty) || 0)} ${esc(p.unit || '')}</td>
      <td class="num">${p.sold > 0 ? '🔥 ' + int(p.sold) : '<span class="muted">—</span>'}</td>
      <td class="num">${money(p.price_sum)}</td>
      <td class="num"><button class="btn-mini np-up" data-up="${p.id}">📷 Surat qo'yish</button></td>
    </tr>`;
}

// Qatorlarga tugma va "faylni tashlash" (drag & drop) ulanadi.
function npBindRows(c) {
  c.querySelectorAll('[data-up]').forEach((b) =>
    b.addEventListener('click', () => npPick(Number(b.dataset.up), c)));
  c.querySelectorAll('#npBody tr[data-pid]').forEach((tr) => {
    const pid = Number(tr.dataset.pid);
    tr.addEventListener('dragover', (e) => { e.preventDefault(); tr.classList.add('np-drop'); });
    tr.addEventListener('dragleave', () => tr.classList.remove('np-drop'));
    tr.addEventListener('drop', (e) => {
      e.preventDefault(); tr.classList.remove('np-drop');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) npUpload(pid, f, c);
    });
  });
}

function npPick(pid, c) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.addEventListener('change', () => {
    const f = inp.files && inp.files[0];
    if (f) npUpload(pid, f, c);
  });
  inp.click();
}

async function npUpload(pid, file, c) {
  const st = renderNoPhoto;
  const tr = c.querySelector(`#npBody tr[data-pid="${pid}"]`);
  const btn = tr && tr.querySelector('.np-up');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Yuklanmoqda…'; }
  let buf;
  try { buf = new Uint8Array(await file.arrayBuffer()); }
  catch (e) { toast('⚠️ Faylni o\'qib bo\'lmadi'); return; }
  const r = await api.productImage(pid, buf, file.name || 'photo.jpg');
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    toast('⚠️ ' + (r.error || 'Surat yuklanmadi'));
    if (btn) { btn.disabled = false; btn.textContent = '📷 Surat qo\'yish'; }
    return;
  }
  toast('✅ Surat qo\'yildi');
  st._items = (st._items || []).filter((p) => p.id !== pid);
  st._total = Math.max(0, st._total - 1);
  if (tr) tr.remove();
  const cnt = document.getElementById('npCount');
  if (cnt) cnt.textContent = int(st._total) + ' ta tovarda o\'z surati yo\'q';
  // Tepadagi raqamlar ham jonli bo'lsin
  const sum = await api.photosSummary();
  if (sum.ok) {
    st._sum = sum;
    const o = document.getElementById('npOwn'), g = document.getElementById('npGen'),
          m = document.getElementById('npMiss');
    if (o) o.textContent = int(sum.own);
    if (g) g.textContent = int(sum.generic);
    if (m) m.textContent = int(sum.missing);
  }
}

async function npMore(c) {
  const st = renderNoPhoto;
  const btn = document.getElementById('npMore');
  if (btn) { btn.disabled = true; btn.textContent = 'Yuklanmoqda…'; }
  st._page = (st._page || 0) + 1;
  const r = await api.noPhoto(st._page, st._q, st._stock, 100);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    toast('⚠️ ' + (r.error || 'Yuklanmadi'));
    if (btn) { btn.disabled = false; btn.textContent = 'Yana 100 ta ko\'rsatish ↓'; }
    return;
  }
  st._items = st._items.concat(r.items || []);
  st._more = !!r.has_more;
  const body = document.getElementById('npBody');
  if (body) body.insertAdjacentHTML('beforeend', (r.items || []).map(npRowHtml).join(''));
  npBindRows(c);
  if (btn) {
    if (st._more) { btn.disabled = false; btn.textContent = 'Yana 100 ta ko\'rsatish ↓'; }
    else btn.remove();
  }
}

async function npClean(c) {
  if (!confirm('Takrorlanadigan va internetdan olingan rasmlar tovarlardan uzilib, ' +
               'fayllari serverdan o\'chiriladi.\n\nTovarning o\'zi, narxi va qoldig\'i ' +
               'tegilmaydi. Davom etamizmi?')) return;
  const btn = document.getElementById('npClean');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Tozalanmoqda… (bir necha daqiqa)'; }
  const r = await api.photosClean();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    toast('⚠️ ' + (r.error || 'Tozalanmadi'));
    if (btn) { btn.disabled = false; btn.textContent = '🧹 Umumiy rasmlarni tozalash'; }
    return;
  }
  toast(`✅ ${int(r.products)} ta tovardan rasm uzildi, ${int(r.files)} ta fayl o'chirildi`);
  renderNoPhoto(c);
}

// ════════════════════════════════════════════════════════════════════════════
// 📹 KAMERALAR — kamera KOMPYUTERNING O'ZIDAN ochiladi (internetsiz)
// ════════════════════════════════════════════════════════════════════════════
// Ilgari tasvir internetdagi server orqali kelardi — internet uzilsa kamera
// ham ko'rinmay qolardi. Endi main process (lib/cams-local.js) kamerani
// lokal tarmoqdan, RTSP orqali o'zi ochadi va 127.0.0.1 da beradi:
//   • internet kerak emas — switch/kabel ishlasa bas;
//   • kamera o'chib-yonsa, kabel chiqib-tushsa — o'zi qayta ulanadi;
//   • kameralar ro'yxati shu kompyuterda: xohlagancha qo'shish, tahrirlash,
//     tarmoqdan izlab topish, Mini App'dagilarini ko'chirib olish mumkin.
// To'rda har kamera kichik oqimda (3 kadr/s), to'liq ekranda asosiy oqim
// (12 kadr/s), yaqinlashtirilganda — to'liq aniqlik.
const CAMS = { list: [], base: '', token: '', timer: null, full: 0, profile: 'full',
               z: { k: 1, x: 0, y: 0 }, audio: null, hiT: null, st: {}, ff: '',
               imgs: new Set(), cols: (() => { try { return Number(localStorage.getItem('camCols')) || 0; } catch (_) { return 0; } })() };

function camUrl(id, file, profile) {
  if (CAMS.remote) {   // do'kondan tashqarida — tasvirni server beradi (bot/api_cams.py)
    return srvUrl('/api/cams/' + id + '/' + file) +
           '?t=' + encodeURIComponent(CAMS.token) + '&p=' + (profile || 'grid');
  }
  // Har kamera o'z portidan: Chromium bitta portga 6 tadan ortiq ulanish ochmaydi.
  return ((CAMS.bases && CAMS.bases[id]) || CAMS.base) + '/cam/' + id + '/' + file +
         '?t=' + encodeURIComponent(CAMS.token) + '&p=' + (profile || 'grid');
}

function camKorinadi(x) { return x.enabled && x.ready; }

async function renderCams(c) {
  camGridStop();
  c.innerHTML = `<div class="loading">Kameralar yuklanyapti…</div>`;
  const r = await api.camsInfo();
  if (!r || !r.ok) {
    c.innerHTML = `<div class="err-box">Kamera moduli ishga tushmadi: ${esc((r && r.error) || '')}</div>`;
    return;
  }
  CAMS.base = r.base; CAMS.bases = r.bases || {}; CAMS.token = r.token; CAMS.ff = r.ffmpeg || '';
  CAMS.all = r.cams || [];
  CAMS.remote = false;
  if (!r.local) {
    // Kameralar shu tarmoqda emas (do'kondan tashqarida) — server orqali ko'rsatamiz.
    const s = await api.getCams().catch(() => null);
    if (s && s.ok && (s.cams || []).length) {
      CAMS.remote = true;
      CAMS.token = s.token || '';
      CAMS.ff = s.ffmpeg === false ? '' : 'server';
      CAMS.all = s.cams.map((x) => ({ ...x, ready: !!(x.main_path || x.sub_path) }));
    }
  }
  CAMS.list = CAMS.all.filter(camKorinadi);
  CAMS.subnets = r.subnets || [];
  const tarmoq = CAMS.subnets.length
    ? CAMS.subnets.map((s) => esc(s.ip)).join(', ')
    : 'tarmoq topilmadi';

  const ffBox = CAMS.ff ? '' : `
    <div class="err-box cam-ff">
      <div><b>⚠️ ffmpeg topilmadi.</b> Kamerani ochish uchun shu kichik dastur kerak (bir marta).</div>
      <div class="cam-ff-acts">
        <button class="btn-soft" id="ffDl">⬇ Yuklab olish (~30 MB, internet kerak)</button>
        <button class="btn-soft ghost" id="ffPick">📂 Kompyuterdan tanlash</button>
        <span id="ffMsg"></span>
      </div>
    </div>`;

  const faqatKor = !!S.camsViewOnly || CAMS.remote;
  const sozlanmagan = faqatKor ? [] : CAMS.all.filter((x) => !x.ready || !x.enabled);
  const cols = CAMS.cols;
  c.innerHTML = ffBox + `
    <div class="cam-bar">
      <div class="cam-bar-l">
        <div class="cam-count">${int(CAMS.list.length)} ta kamera</div>
        ${CAMS.remote ? `<div class="cam-net" title="Kameralar shu tarmoqda emas — tasvir server orqali, internetdan keladi">
          <span class="cam-dot"></span> 🌐 Internet orqali (server)</div>` : `
        <div class="cam-net" title="Tasvir shu kompyuterning lokal tarmog'idan olinadi — internet kerak emas">
          <span class="cam-dot"></span> Lokal tarmoq · ${tarmoq}</div>`}
      </div>
      <div class="cam-bar-r">
        <select id="camCols" class="np-inp cam-cols" title="Bir qatorda nechta">
          ${[[0, 'Avto'], [1, '1×'], [2, '2×'], [3, '3×'], [4, '4×'], [5, '5×'], [6, '6×']].map(([v, l]) =>
            `<option value="${v}"${v === cols ? ' selected' : ''}>${l}</option>`).join('')}
        </select>
        ${faqatKor ? `<span class="cam-tag" title="${CAMS.remote ? "Kamera qo'shish va sozlash do'kon tarmog'ida" : "Kamera qo'shish va sozlash uchun login qiling"}">🔒 Faqat ko'rish</span>` : `
        <button class="btn-soft" id="camAdd">➕ Kamera qo'shish</button>
        <button class="btn-soft ghost" id="camScan">🔍 Tarmoqdan izlash</button>
        <button class="btn-soft ghost" id="camImp" title="Mini App'da qo'shilgan kameralarni shu kompyuterga ko'chirish">⇩ Serverdan</button>`}
        <button class="btn-soft ghost" id="camReload">🔄</button>
      </div>
    </div>
    ${CAMS.list.length ? `
    <div class="cam-grid" id="camGrid"${cols ? ` style="grid-template-columns:repeat(${cols},1fr)"` : ''}>
      ${CAMS.list.map((x) => `
        <div class="cam-card" data-cam="${x.id}">
          <div class="cam-shot"><img id="camShot${x.id}" alt="">
            <div class="cam-state" id="camSt${x.id}">ulanmoqda…</div>
            ${faqatKor ? '' : `<button class="cam-edit" data-edit="${x.id}" title="Sozlash">⚙️</button>`}</div>
          <div class="cam-name"><span class="cam-dot" id="camDot${x.id}"></span>${esc(x.name)}
            <small>${esc(x.host)}</small></div>
        </div>`).join('')}
    </div>` : `
    <div class="card"><div class="card-title">Kamera yo'q</div>
      ${faqatKor ? `<div class="chart-empty">Bu kompyuterga hali kamera qo'shilmagan. Admin login qilib
      «Kameralar» bo'limidan qo'shadi — keyin bu yerda ko'rinadi.</div>` : `<div class="chart-empty">«🔍 Tarmoqdan izlash» ni bosing — switch'ga ulangan kameralar
      o'zi topiladi. Yoki «➕ Kamera qo'shish» bilan IP manzilini qo'lda kiriting.
      Mini App'da kameralar qo'shilgan bo'lsa — «⇩ Serverdan» bilan ko'chirib oling.</div>`}</div>`}
    ${sozlanmagan.length ? `
    <div class="card cam-off">
      <div class="card-title">O'chirilgan / sozlanmagan (${sozlanmagan.length})</div>
      ${sozlanmagan.map((x) => `
        <div class="cam-off-row">
          <span><b>${esc(x.name)}</b> <small>${esc(x.host)}</small>
            ${!x.ready ? '<span class="cam-tag">oqim yo\'li aniqlanmagan</span>' : ''}
            ${!x.enabled ? '<span class="cam-tag">o\'chirilgan</span>' : ''}</span>
          <button class="btn-soft ghost" data-edit="${x.id}">Sozlash</button>
        </div>`).join('')}
    </div>` : ''}`;

  const re = (id) => document.getElementById(id);
  re('camReload').addEventListener('click', () => renderCams(c));
  if (re('camAdd')) re('camAdd').addEventListener('click', () => camForm(null, c));
  if (re('camScan')) re('camScan').addEventListener('click', () => camScan(c));
  if (re('camImp')) re('camImp').addEventListener('click', () => camImport(c));
  re('camCols').addEventListener('change', (e) => {
    CAMS.cols = Number(e.target.value) || 0;
    try { localStorage.setItem('camCols', String(CAMS.cols)); } catch (_) {}
    const g = re('camGrid');
    if (g) g.style.gridTemplateColumns = CAMS.cols ? `repeat(${CAMS.cols},1fr)` : '';
  });
  if (re('ffDl')) re('ffDl').addEventListener('click', () => camFfDownload(c));
  if (re('ffPick')) re('ffPick').addEventListener('click', async () => {
    const p = await api.ffPick();
    if (p.ok) { toast('✓ ffmpeg ulandi'); renderCams(c); }
    else if (!p.canceled) re('ffMsg').textContent = p.error || '';
  });
  c.querySelectorAll('[data-edit]').forEach((el) => el.addEventListener('click', (e) => {
    e.stopPropagation();
    camForm(CAMS.all.find((x) => x.id === Number(el.dataset.edit)), c);
  }));
  c.querySelectorAll('[data-cam]').forEach((el) =>
    el.addEventListener('click', () => camOpen(Number(el.dataset.cam))));
  if (!CAMS.ff || !CAMS.list.length) return;
  camGridStart();
}

// To'r: har kamera uzluksiz MJPEG. Holatni main process aytib turadi —
// kamera uzilib qayta ulansa, <img> ham yangidan ochiladi.
function camGridStart() {
  CAMS.list.forEach((x) => camGridImg(x.id));
  clearInterval(CAMS.timer);
  CAMS.timer = setInterval(camTick, 2000);
}

function camGridImg(id) {
  const img = document.getElementById('camShot' + id);
  if (!img) return;
  img.onload = () => {
    img.classList.add('on');
    if (CAMS.remote) {   // serverda holat so'rovi yo'q — kadr kelgani yetarli
      const lbl = document.getElementById('camSt' + id); if (lbl) lbl.style.display = 'none';
    }
  };
  img.src = camUrl(id, 'live.mjpg', 'grid') + '&_=' + Date.now();
  CAMS.imgs.add(img);
}

// Boshqa bo'limga o'tilganda oqimlar YOPILADI — <img> DOM'dan olib
// tashlansa ham ulanish ochiq qolishi mumkin, shuning uchun src tozalanadi.
function camGridStop() {
  clearInterval(CAMS.timer); CAMS.timer = null;
  CAMS.imgs.forEach((img) => { img.src = ''; });
  CAMS.imgs.clear();
}

async function camTick() {
  const grid = document.getElementById('camGrid');
  if (!grid || !grid.isConnected) { camGridStop(); return; }
  if (CAMS.full || CAMS.remote) return;
  let st;
  try { st = await api.camsStatus(); } catch (_) { return; }
  CAMS.list.forEach((x) => {
    const s = st[x.id] || {};
    const old = CAMS.st[x.id] || {};
    const lbl = document.getElementById('camSt' + x.id);
    const dot = document.getElementById('camDot' + x.id);
    if (dot) dot.className = 'cam-dot' + (s.live ? '' : ' off');
    if (lbl) {
      lbl.style.display = s.live ? 'none' : 'flex';
      if (!s.live) lbl.textContent = s.error ? '⚠ ' + s.error : 'ulanmoqda…';
    }
    // Kamera qaytib keldi — rasm "muzlab" qolmasin, oqimni yangidan ochamiz.
    if (s.live && old.live === false) camGridImg(x.id);
    CAMS.st[x.id] = s;
  });
}

async function camFfDownload(c) {
  const btn = document.getElementById('ffDl');
  const msg = document.getElementById('ffMsg');
  btn.disabled = true; btn.textContent = 'Yuklanmoqda…';
  api.onFfProgress((p) => { if (btn.isConnected) btn.textContent = `Yuklanmoqda… ${p}%`; });
  const r = await api.ffDownload();
  if (r.ok) { toast('✓ ffmpeg o\'rnatildi — endi internet kerak emas'); renderCams(c); return; }
  btn.disabled = false; btn.textContent = '⬇ Qayta urinish';
  msg.textContent = r.error || 'Xatolik';
}

// ── Kamera qo'shish / tahrirlash ────────────────────────────────────────────
function camForm(cam, c, prefill) {
  const edit = !!cam;
  const v = Object.assign({ name: '', host: '', port: 554, username: 'admin', channel: 1,
                            main_path: '', sub_path: '', url: '', enabled: true }, prefill || {}, cam || {});
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal wide">
      <div class="np-head"><span>${edit ? '⚙️ Kamerani sozlash' : '➕ Yangi kamera'}</span><button class="np-x" id="cfX">✕</button></div>
      <div class="np-body cf-body">
        <div class="cf-main">
          <label class="np-l">Nomi</label>
          <input id="cfName" class="np-inp" type="text" placeholder="Masalan: Kassa, Ombor, Kirish" value="${esc(v.name)}">
          <div class="np-3">
            <div><label class="np-l">IP manzil *</label>
              <input id="cfHost" class="np-inp" type="text" placeholder="192.168.1.64" value="${esc(v.host)}"></div>
            <div><label class="np-l">RTSP port</label>
              <input id="cfPort" class="np-inp" type="number" min="1" max="65535" value="${int(v.port) || 554}"></div>
            <div><label class="np-l" title="NVR/registrator bo'lsa — kamera raqami">Kanal (NVR)</label>
              <input id="cfCh" class="np-inp" type="number" min="1" max="64" value="${int(v.channel) || 1}"></div>
          </div>
          <div class="np-2">
            <div><label class="np-l">Login</label>
              <input id="cfUser" class="np-inp" type="text" value="${esc(v.username)}" autocomplete="off"></div>
            <div><label class="np-l">Parol</label>
              <input id="cfPass" class="np-inp" type="password" autocomplete="new-password"
                placeholder="${edit && cam.has_password ? '•••••• (o\'zgarmaydi)' : 'kamera paroli'}"></div>
          </div>
          <details class="cf-adv"${v.url || (v.main_path && !edit) ? ' open' : ''}>
            <summary>Qo'shimcha: oqim yo'li / to'liq RTSP manzil</summary>
            <div class="np-2">
              <div><label class="np-l">Asosiy oqim yo'li</label>
                <input id="cfMain" class="np-inp" type="text" placeholder="avtomatik aniqlanadi" value="${esc(v.main_path)}"></div>
              <div><label class="np-l">Kichik oqim yo'li</label>
                <input id="cfSub" class="np-inp" type="text" placeholder="ixtiyoriy" value="${esc(v.sub_path)}"></div>
            </div>
            <label class="np-l">yoki to'liq manzil (shunda yuqoridagilar e'tiborsiz)</label>
            <input id="cfUrl" class="np-inp" type="text" placeholder="rtsp://admin:parol@192.168.1.64:554/..." value="${esc(v.url)}">
          </details>
          <label class="cf-chk"><input type="checkbox" id="cfOn"${v.enabled ? ' checked' : ''}> Ko'rsatilsin</label>
          <div id="cfMsg" class="px-msg"></div>
        </div>
        <div class="cf-prev">
          <div class="cf-prev-img" id="cfPrev">${edit && v.ready ? `<img src="${esc(camUrl(v.id, 'snap.jpg', 'grid'))}&_=${Date.now()}" alt="">` : '<span>Tekshirilgach shu yerda<br>kamera tasviri chiqadi</span>'}</div>
          <button class="btn-soft ghost" id="cfTest">🔎 Aniqlash va tekshirish</button>
        </div>
      </div>
      <div class="np-foot">
        ${edit ? '<button class="btn-soft danger-txt" id="cfDel">O\'chirish</button><span style="flex:1"></span>' : ''}
        <button class="btn-soft ghost" id="cfCancel">Bekor</button>
        <button class="btn-soft" id="cfSave">Saqlash</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('cfX').addEventListener('click', close);
  re('cfCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  (edit ? re('cfName') : (v.host ? re('cfPass') : re('cfHost'))).focus();
  const msg = (t, err) => { const m = re('cfMsg'); m.className = 'px-msg' + (err ? ' err' : ' ok'); m.textContent = t; };
  const form = () => ({
    id: edit ? cam.id : 0,
    name: re('cfName').value.trim(), host: re('cfHost').value.trim(),
    port: Number(re('cfPort').value) || 554, channel: Number(re('cfCh').value) || 1,
    username: re('cfUser').value.trim(), password: re('cfPass').value,
    main_path: re('cfMain').value.trim(), sub_path: re('cfSub').value.trim(),
    url: re('cfUrl').value.trim(), enabled: re('cfOn').checked,
  });
  let topildi = false;   // yo'l shu oynada aniqlandimi

  async function tekshir() {
    const f = form();
    if (!f.host && !f.url) { msg('IP manzilni kiriting', true); return false; }
    const btn = re('cfTest'); btn.disabled = true; btn.textContent = '⏳ Tekshirilmoqda…';
    msg(f.url ? 'Manzil tekshirilmoqda…' : 'Kamera brendi aniqlanmoqda (10-40 soniya)…');
    const r = await api.camProbe(f);
    btn.disabled = false; btn.textContent = '🔎 Aniqlash va tekshirish';
    if (!r.ok) { msg('❌ ' + (r.error || 'ulanmadi'), true); return false; }
    if (r.main_path) { re('cfMain').value = r.main_path; re('cfSub').value = r.sub_path || ''; }
    if (r.jpeg) re('cfPrev').innerHTML = `<img src="data:image/jpeg;base64,${r.jpeg}" alt="">`;
    topildi = true;
    msg('✅ Kamera ishlayapti' + (r.main_path ? ` · ${r.main_path}${r.sub_path ? ' (+ kichik oqim)' : ''}` : ''));
    return true;
  }
  re('cfTest').addEventListener('click', tekshir);

  re('cfSave').addEventListener('click', async () => {
    let f = form();
    if (!f.host && !f.url) { msg('IP manzilni kiriting', true); return; }
    // Yangi kamera, yo'li noma'lum — avval o'zimiz aniqlaymiz.
    if (!f.url && !f.main_path && !topildi) {
      if (!(await tekshir())) return;
      f = form();
    }
    const btn = re('cfSave'); btn.disabled = true;
    const r = await api.camSave(f);
    btn.disabled = false;
    if (!r.ok) { msg(r.error || 'Xatolik', true); return; }
    close();
    toast(edit ? '✓ Saqlandi' : `✓ «${r.cam.name}» qo'shildi`);
    renderCams(c);
  });
  if (edit) re('cfDel').addEventListener('click', async () => {
    if (!window.confirm(`«${cam.name}» kamerasi ro'yxatdan o'chirilsinmi?`)) return;
    await api.camDelete(cam.id);
    close();
    toast('✓ O\'chirildi');
    renderCams(c);
  });
}

// ── Tarmoqdan izlash ────────────────────────────────────────────────────────
async function camScan(c) {
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  const def = (CAMS.subnets && CAMS.subnets[0] && CAMS.subnets[0].prefix) || '192.168.1';
  ov.innerHTML = `
    <div class="np-modal">
      <div class="np-head"><span>🔍 Tarmoqdan kamera izlash</span><button class="np-x" id="csX">✕</button></div>
      <div class="np-body">
        <div class="np-2" style="align-items:end">
          <div><label class="np-l">Tarmoq (oxirgi raqamsiz)</label>
            <input id="csNet" class="np-inp" type="text" value="${esc(def)}"></div>
          <div><button class="btn-soft" id="csGo" style="width:100%">Izlash</button></div>
        </div>
        <div class="cs-hint">Switch'ga ulangan, 554-port (RTSP) ochiq qurilmalar qidiriladi. Bu 5-10 soniya oladi.</div>
        <div class="np-2">
          <div><label class="np-l">Kamera logini</label>
            <input id="csUser" class="np-inp" type="text" value="admin" autocomplete="off"></div>
          <div><label class="np-l">Kamera paroli</label>
            <input id="csPass" class="np-inp" type="password" autocomplete="new-password" placeholder="kameraning o'z paroli"></div>
        </div>
        <div class="cs-hint">Bu — kameraning (registratorning) paroli, Chinor paroli emas. Odatda hamma kamerada bir xil.</div>
        <div id="csRes"></div>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('csX').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  const go = async () => {
    const res = re('csRes');
    res.innerHTML = '<div class="loading">Izlanmoqda…</div>';
    re('csGo').disabled = true;
    const r = await api.camsDiscover(re('csNet').value.trim());
    re('csGo').disabled = false;
    if (!r.ok) { res.innerHTML = `<div class="err-box">${esc(r.error || 'Xatolik')}</div>`; return; }
    if (!r.found.length) {
      res.innerHTML = `<div class="chart-empty">Kamera topilmadi. Kabel/switch'ni va tarmoq raqamini tekshiring
        (kamera boshqa tarmoqda bo'lishi mumkin, masalan 192.168.0 yoki 192.168.1).</div>`;
      return;
    }
    const yangi = r.found.filter((f) => !f.added);
    res.innerHTML = `
      <div class="cs-top"><span>Topildi: <b>${r.found.length}</b>${yangi.length < r.found.length ? `, qo'shilgan: ${r.found.length - yangi.length}` : ''}</span>
        ${yangi.length ? `<button class="btn-soft" id="csAll">✓ Hammasini qo'shish (${yangi.length})</button>` : ''}</div>
      <div class="cs-list">${r.found.map((f) => `
      <div class="cam-off-row${f.added ? ' cs-ok' : ''}" data-row="${esc(f.host)}">
        <span class="cs-thumb"></span>
        <span class="cs-name"><b>${esc(f.host)}</b> <span class="cs-st">${f.added ? '<span class="cam-tag ok">✓ qo\'shilgan</span>' : ''}</span></span>
        <button class="btn-soft ghost" data-host="${esc(f.host)}">${f.added ? 'Yana' : 'Qo\'lda'}</button></div>`).join('')}</div>`;
    res.querySelectorAll('[data-host]').forEach((b) => b.addEventListener('click', () => {
      const h = b.dataset.host;
      camForm(null, c, { host: h, name: 'Kamera ' + h.split('.').pop(), username: re('csUser').value.trim() });
    }));
    if (re('csAll')) re('csAll').addEventListener('click', () => addAll(yangi.map((f) => f.host)));
  };
  // Bitta login/parol bilan hamma topilganini tekshirib qo'shadi:
  // ishlagani yashil (rasmi bilan), ishlamagani qizil (sababi bilan).
  const addAll = async (hosts) => {
    const username = re('csUser').value.trim(), password = re('csPass').value;
    if (!password) { re('csPass').focus(); toast('Kamera parolini yozing'); return; }
    const btn = re('csAll'); btn.disabled = true;
    let ok = 0, done = 0, q = hosts.slice();
    const res = re('csRes');
    const row = (h) => res.querySelector(`[data-row="${CSS.escape(h)}"]`);
    const one = async () => {
      while (q.length) {
        const host = q.shift(), el = row(host);
        el.querySelector('.cs-st').innerHTML = '<span class="cam-tag">⏳ tekshirilmoqda…</span>';
        const p = await api.camProbe({ host, port: 554, username, password });
        let err = p.ok ? '' : (p.error || 'ulanmadi');
        if (p.ok) {
          const s = await api.camSave({ name: 'Kamera ' + host.split('.').pop(), host, port: 554, username, password,
                                         main_path: p.main_path || '', sub_path: p.sub_path || '', enabled: true });
          if (!s.ok) err = s.error || 'saqlanmadi';
        }
        if (!err) {
          ok++;
          el.classList.add('cs-ok');
          if (p.jpeg) el.querySelector('.cs-thumb').innerHTML = `<img src="data:image/jpeg;base64,${p.jpeg}" alt="">`;
          el.querySelector('.cs-st').innerHTML = '<span class="cam-tag ok">✓ qo\'shildi</span>';
        } else {
          el.classList.add('cs-bad');
          el.querySelector('.cs-st').innerHTML = `<span class="cam-tag bad">✕ ${esc(err)}</span>`;
        }
        btn.textContent = `⏳ ${++done}/${hosts.length}`;
      }
    };
    await Promise.all(Array.from({ length: 4 }, one));
    btn.textContent = `✓ ${ok} ta qo'shildi`;
    if (ok) renderCams(c);   // orqadagi to'r yangilansin, oyna ochiq qoladi
  };
  re('csGo').addEventListener('click', go);
  go();
}

// ── Serverdan (Mini App'dan) ko'chirib olish ────────────────────────────────
function camImport(c) {
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal">
      <div class="np-head"><span>⇩ Mini App'dagi kameralarni ko'chirish</span><button class="np-x" id="ciX">✕</button></div>
      <div class="np-body">
        <div class="cs-hint">Telefondagi Mini App'da qo'shilgan kameralar shu kompyuterga bir marta ko'chiriladi
          (internet faqat shu daqiqada kerak). Keyin ular serverga bog'liq bo'lmaydi.</div>
        <label class="np-l">Kamera paroli (server bermasa — hammasiga shu qo'yiladi, ixtiyoriy)</label>
        <input id="ciPass" class="np-inp" type="password" autocomplete="new-password">
        <div id="ciMsg" class="px-msg"></div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost" id="ciCancel">Bekor</button>
        <button class="btn-soft" id="ciGo">Ko'chirish</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('ciX').addEventListener('click', close);
  re('ciCancel').addEventListener('click', close);
  re('ciGo').addEventListener('click', async () => {
    re('ciGo').disabled = true;
    const r = await api.camsImport(re('ciPass').value);
    re('ciGo').disabled = false;
    const m = re('ciMsg');
    if (!r.ok) {
      m.className = 'px-msg err';
      m.textContent = r.authRequired ? 'Serverga kirilmagan — avval login qiling (internet kerak)'
        : (r.error || 'Server bilan aloqa yo\'q');
      return;
    }
    close();
    toast(`✓ ${int(r.added)} ta kamera ko'chirildi${r.updated ? `, ${int(r.updated)} tasiga parol qo'yildi` : ''}${r.skipped ? `, ${int(r.skipped)} tasi avvaldan bor` : ''}`);
    renderCams(c);
  });
}

// ── To'liq ekran ────────────────────────────────────────────────────────────
function camOpen(id) {
  const cam = CAMS.list.find((x) => x.id === id);
  if (!cam) return;
  // To'rdagi oqimlar to'xtaydi — kompyuter bekorga 20 kamerani dekodlamasin.
  const ph = camPlaceholder(id);   // to'rdagi oxirgi kadr — oqim ulanguncha
  if (!CAMS.full) CAMS.imgs.forEach((img) => { img.src = ''; });
  camSwapAbort();
  CAMS.full = id;
  CAMS.profile = 'full';
  CAMS.z = { k: 1, x: 0, y: 0 };
  camAudioStop();
  let ov = document.getElementById('camOv');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'camOv';
    ov.className = 'cam-ov';
    document.body.appendChild(ov);
  }
  const i = CAMS.list.findIndex((x) => x.id === id);
  const kop = CAMS.list.length > 1;
  ov.innerHTML = `
    <div class="cam-ov-bar">
      <b>${esc(cam.name)}${kop ? ` <span class="cam-ov-num">${i + 1}/${CAMS.list.length}</span>` : ''}</b>
      <div class="cam-ov-acts">
        <button id="camShotSave" title="Rasmga olish">📷</button>
        <button id="camSnd" title="Ovoz">🔇</button>
        <button id="camZOut" title="Uzoqlashtirish">−</button>
        <span class="cam-ov-zk" id="camZk">1.0×</span>
        <button id="camZIn" title="Yaqinlashtirish">+</button>
        <button id="camX" title="Yopish (Esc)">✕</button>
      </div>
    </div>
    <div class="cam-ov-body" id="camOvBody">
      ${kop ? `<button class="cam-ov-nav chap" id="camPrev">‹</button>` : ''}
      <img id="camOvImg" alt="">
      ${kop ? `<button class="cam-ov-nav ong" id="camNext">›</button>` : ''}
      <div class="cam-ov-wait" id="camWait">Ulanmoqda…</div>
    </div>
    <div class="cam-ov-foot" id="camFoot">
      G'ildirak yoki ± bilan yaqinlashtiring · sichqoncha bilan suring${kop ? ' · ← → qo\'shni kamera' : ''}
    </div>`;
  ov.style.display = 'flex';
  const img = document.getElementById('camOvImg');
  if (ph) {
    img.style.visibility = 'hidden';
    const body = document.getElementById('camOvBody');
    body.insertBefore(ph, body.firstChild);
  }
  img.onload = () => {
    const w = document.getElementById('camWait'); if (w) w.style.display = 'none';
    img.style.visibility = '';
    if (ph) ph.remove();
  };
  img.src = camUrl(id, 'live.mjpg', CAMS.profile);
  camFocus();
  document.getElementById('camX').addEventListener('click', camClose);
  document.getElementById('camSnd').addEventListener('click', camSound);
  document.getElementById('camShotSave').addEventListener('click', camSnapSave);
  document.getElementById('camZIn').addEventListener('click', () => camZoom(1));
  document.getElementById('camZOut').addEventListener('click', () => camZoom(-1));
  if (kop) {
    document.getElementById('camPrev').addEventListener('click', () => camGoto(-1));
    document.getElementById('camNext').addEventListener('click', () => camGoto(1));
  }
  camBindZoom();
  document.removeEventListener('keydown', camKey);
  document.addEventListener('keydown', camKey);
  camZApply();
  camFullWatch(id);
}

// Kamera bosilganda to'rdagi kichik rasm darhol katta oynada turadi, tiniq oqim
// birinchi kadri kelishi bilan almashadi (bo'sh qora ekran ko'rinmaydi).
function camPlaceholder(id) {
  const t = document.getElementById('camShot' + id);
  if (CAMS.full || !t || !t.naturalWidth) return null;
  try {
    const cv = document.createElement('canvas');
    cv.width = t.naturalWidth; cv.height = t.naturalHeight;
    cv.getContext('2d').drawImage(t, 0, 0);
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;';
    return cv;
  } catch (_) { return null; }
}

// Sifat almashganda (yaqinlashtirish) eski rasm yangi oqimning birinchi kadri
// kelguncha ekranda turadi — ilgari 3-4 soniya kulrang bo'sh joy ko'rinardi.
function camSwapAbort() {
  if (CAMS.swap) { CAMS.swap.onload = null; CAMS.swap.src = ''; CAMS.swap = null; }
}

function camSwapSrc(url) {
  camSwapAbort();
  const yangi = document.createElement('img');
  yangi.id = 'camOvImg';
  yangi.alt = '';
  CAMS.swap = yangi;
  yangi.onload = () => {
    yangi.onload = null;
    if (CAMS.swap === yangi) CAMS.swap = null;
    const cur = document.getElementById('camOvImg');
    if (!cur || !CAMS.full) { yangi.src = ''; return; }
    yangi.className = cur.className;
    yangi.style.cssText = cur.style.cssText;
    cur.replaceWith(yangi);
    cur.src = '';
    const w = document.getElementById('camWait'); if (w) w.style.display = 'none';
  };
  yangi.src = url;
}

// Butun e'tibor ochilgan kameraga: boshqa kameralar oqimi darhol to'xtatiladi.
function camFocus() {
  if (!CAMS.full || !api.camFocus) return;
  Promise.resolve(api.camFocus(CAMS.full, CAMS.profile)).catch(() => {});
}

// To'liq ekranda ham holatni kuzatamiz: kamera uzilsa — sababi ko'rinadi,
// qaytsa — oqim yangidan ochiladi (rasm muzlab qolmaydi).
function camFullWatch(id) {
  clearInterval(CAMS.fullT);
  if (CAMS.remote) return;   // lokal dvigatel holati server oqimiga taalluqli emas
  let was = true;
  CAMS.fullT = setInterval(async () => {
    if (CAMS.full !== id) { clearInterval(CAMS.fullT); return; }
    const st = (await api.camsStatus())[id] || {};
    const w = document.getElementById('camWait');
    if (w) {
      w.style.display = st.live ? 'none' : 'block';
      if (!st.live) w.textContent = st.error ? '⚠ ' + st.error + ' — qayta ulanmoqda…' : 'Ulanmoqda…';
    }
    if (st.live && !was) {
      const img = document.getElementById('camOvImg');
      if (img) img.src = camUrl(id, 'live.mjpg', CAMS.profile) + '&_=' + Date.now();
    }
    was = !!st.live;
  }, 2000);
}

function camSnapSave() {
  const img = document.getElementById('camOvImg');
  if (!img || !img.naturalWidth) return;
  const cv = document.createElement('canvas');
  cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  cv.getContext('2d').drawImage(img, 0, 0);
  const cam = CAMS.list.find((x) => x.id === CAMS.full) || { name: 'kamera' };
  const a = document.createElement('a');
  const t = new Date();
  const p = (n) => String(n).padStart(2, '0');
  a.download = `${cam.name}_${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}_${p(t.getHours())}-${p(t.getMinutes())}-${p(t.getSeconds())}.jpg`;
  a.href = cv.toDataURL('image/jpeg', 0.92);
  a.click();
}

function camKey(e) {
  if (!CAMS.full) return;
  if (e.key === 'Escape') { camClose(); e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { camGoto(-1); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { camGoto(1); e.preventDefault(); }
  else if (e.key === '+' || e.key === '=') { camZoom(1); e.preventDefault(); }
  else if (e.key === '-') { camZoom(-1); e.preventDefault(); }
}

function camGoto(yon) {
  if (CAMS.list.length < 2 || !CAMS.full) return;
  const i = CAMS.list.findIndex((x) => x.id === CAMS.full);
  const keyingi = CAMS.list[(i + yon + CAMS.list.length) % CAMS.list.length];
  const eski = document.getElementById('camOvImg');
  if (eski) eski.src = '';
  camOpen(keyingi.id);
}

function camClose() {
  CAMS.full = 0;
  camSwapAbort();
  camAudioStop();
  clearTimeout(CAMS.hiT);
  clearInterval(CAMS.fullT);
  document.removeEventListener('keydown', camKey);
  const img = document.getElementById('camOvImg');
  if (img) img.src = '';
  const ov = document.getElementById('camOv');
  if (ov) { ov.style.display = 'none'; ov.innerHTML = ''; }
  // To'r qaytadan jonlanadi
  if (document.getElementById('camGrid')) CAMS.list.forEach((x) => camGridImg(x.id));
}

// ── Yaqinlashtirish ─────────────────────────────────────────────────────────
// Raqamli zoom: 1.5× dan oshsa to'liq aniqlikdagi oqimga o'tiladi.
function camZApply() {
  const img = document.getElementById('camOvImg');
  if (!img) return;
  const z = CAMS.z;
  if (z.k <= 1.001) { z.k = 1; z.x = 0; z.y = 0; }
  const w = img.clientWidth, h = img.clientHeight;
  const mx = (w * z.k - w) / 2, my = (h * z.k - h) / 2;
  z.x = Math.max(-mx, Math.min(mx, z.x));
  z.y = Math.max(-my, Math.min(my, z.y));
  img.style.transform = `translate(${z.x.toFixed(1)}px, ${z.y.toFixed(1)}px) scale(${z.k.toFixed(3)})`;
  const lbl = document.getElementById('camZk');
  if (lbl) lbl.textContent = z.k.toFixed(1) + '×';
  const body = document.getElementById('camOvBody');
  if (body) body.classList.toggle('kattalashgan', z.k > 1.02);
  camSifat();
}

function camZoom(yon) {
  const z = CAMS.z, eski = z.k;
  z.k = Math.max(1, Math.min(4, Math.round((eski + yon * 0.5) * 100) / 100));
  z.x *= z.k / eski; z.y *= z.k / eski;
  camZApply();
}

function camSifat() {
  if (!CAMS.full) return;
  const kerak = CAMS.z.k > 1.5 ? 'hi' : 'full';
  if (kerak === CAMS.profile) return;
  clearTimeout(CAMS.hiT);
  CAMS.hiT = setTimeout(() => {
    const yangi = CAMS.z.k > 1.5 ? 'hi' : 'full';
    if (!CAMS.full || yangi === CAMS.profile) return;
    CAMS.profile = yangi;
    const img = document.getElementById('camOvImg');
    if (img) camSwapSrc(camUrl(CAMS.full, 'live.mjpg', CAMS.profile));
    camFocus();   // eski sifatdagi oqim 20 soniya bekorga ishlamasin
    const f = document.getElementById('camFoot');
    if (f) f.textContent = yangi === 'hi'
      ? 'Yaqin ko\'rinish — to\'liq aniqlik'
      : 'G\'ildirak yoki ± bilan yaqinlashtiring · sichqoncha bilan suring';
  }, 450);
}

function camBindZoom() {
  const body = document.getElementById('camOvBody');
  if (!body) return;
  body.addEventListener('wheel', (e) => { e.preventDefault(); camZoom(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  body.addEventListener('dblclick', () => {
    CAMS.z = CAMS.z.k > 1.02 ? { k: 1, x: 0, y: 0 } : { k: 2.5, x: 0, y: 0 };
    camZApply();
  });
  body.addEventListener('mousedown', (e) => {
    if (CAMS.z.k <= 1.02) return;
    const ax = e.clientX, ay = e.clientY, px = CAMS.z.x, py = CAMS.z.y;
    const yur = (ev) => { CAMS.z.x = px + ev.clientX - ax; CAMS.z.y = py + ev.clientY - ay; camZApply(); };
    const tin = () => { document.removeEventListener('mousemove', yur); document.removeEventListener('mouseup', tin); };
    document.addEventListener('mousemove', yur);
    document.addEventListener('mouseup', tin);
    e.preventDefault();
  });
}

// ── Ovoz ────────────────────────────────────────────────────────────────────
function camAudioStop() {
  if (CAMS.audio) {
    try { CAMS.audio.pause(); } catch (_) {}
    try { CAMS.audio.src = ''; CAMS.audio.load(); } catch (_) {}
    CAMS.audio = null;
  }
  const b = document.getElementById('camSnd');
  if (b) { b.textContent = '🔇'; b.classList.remove('on'); }
}

async function camSound() {
  const btn = document.getElementById('camSnd');
  if (CAMS.audio) { camAudioStop(); return; }
  if (!CAMS.full) return;
  if (btn) btn.textContent = '⏳';
  const url = camUrl(CAMS.full, 'audio', 'full');
  const a = new Audio(url);
  a.preload = 'none';
  CAMS.audio = a;
  a.onerror = () => { if (CAMS.audio === a) camAudioXato(url); };
  try {
    await a.play();
    if (CAMS.audio === a && btn) { btn.textContent = '🔊'; btn.classList.add('on'); }
  } catch (e) {
    if (CAMS.audio === a) camAudioXato(url);
  }
}

async function camAudioXato(url) {
  camAudioStop();
  let sabab = 'ovozni ochib bo\'lmadi';
  try {
    const r = await fetch(url);
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      sabab = d.error || ('xato ' + r.status);
    }
  } catch (_) {}
  const f = document.getElementById('camFoot');
  if (f) f.textContent = '🔇 ' + sabab;
}

// ════════════════════════════════════════════════════════════════════════════
// MINI APP'DAN KO'CHIRILGAN BO'LIMLAR (moliya, ombor, kategoriya, AI, eksport)
// ════════════════════════════════════════════════════════════════════════════
// Hammasi server endpointlarini ishlatadi — telefonda ham, kompyuterda ham
// bir xil raqam chiqadi. Kompyuterda jadval kengroq: filtrlar yonma-yon,
// ustunlar ko'proq, eksport esa faylni to'g'ridan-to'g'ri diskka saqlaydi.

function kunOldin(n) {
  const d = tashkentNow();
  d.setUTCDate(d.getUTCDate() - n);
  return ymd(d);
}

// ── 💸 Kassa harakati (naqd kirim/chiqim) ───────────────────────────────────
async function renderCashMoves(c) {
  const st = renderCashMoves;
  if (!st._from) { st._from = kunOldin(30); st._to = ymd(tashkentNow()); }
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.cashMovements(st._from, st._to, 400);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  const items = r.items || [];
  const sm = r.summary || {};
  c.innerHTML = `
    <div class="filters">
      <div class="filter"><label>Dan</label><input type="date" id="cmFrom" value="${esc(st._from)}"></div>
      <div class="filter"><label>Gacha</label><input type="date" id="cmTo" value="${esc(st._to)}"></div>
      <button class="btn-soft" id="cmGo">Ko'rsatish</button>
      <button class="btn-soft ghost" id="cm30">Oxirgi 30 kun</button>
    </div>
    <div class="sum-chips" style="margin-bottom:14px">
      <div class="sum-chip"><div class="v" style="color:var(--green)">${money(sm.in_total)}</div><div class="l">Kirim (naqd)</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--red)">${money(sm.out_total)}</div><div class="l">Chiqim (rasxod)</div></div>
      <div class="sum-chip"><div class="v">${money(sm.net)}</div><div class="l">Farq</div></div>
      <div class="sum-chip"><div class="v">${int(sm.count)}</div><div class="l">Yozuv</div></div>
    </div>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead><tr><th>Sana</th><th>Turi</th><th class="num">Summa</th><th>Kategoriya</th>
          <th>Izoh</th><th>Kim</th><th>Manba</th></tr></thead>
        <tbody>
          ${items.length ? items.map((x) => {
            const kir = x.direction !== 'out';
            return `<tr>
              <td>${esc((x.created_at || '').slice(0, 16))}</td>
              <td><span class="cm-dir ${kir ? 'in' : 'out'}">${kir ? '↓ kirim' : '↑ chiqim'}</span></td>
              <td class="num" style="color:${kir ? 'var(--green)' : 'var(--red)'}">${money(x.amount)}</td>
              <td>${esc(x.category || '—')}</td>
              <td>${esc(x.note || x.recipient || '')}</td>
              <td>${esc(x.cashier_name || '—')}</td>
              <td><span class="muted">${esc(x.source || '')}</span></td>
            </tr>`; }).join('')
            : `<tr><td colspan="7"><div class="chart-empty">Bu oraliqda naqd harakat yo'q</div></td></tr>`}
        </tbody>
      </table>
    </div>`;
  document.getElementById('cmGo').addEventListener('click', () => {
    st._from = document.getElementById('cmFrom').value || st._from;
    st._to = document.getElementById('cmTo').value || st._to;
    renderCashMoves(c);
  });
  document.getElementById('cm30').addEventListener('click', () => {
    st._from = kunOldin(30); st._to = ymd(tashkentNow()); renderCashMoves(c);
  });
}

// ── 💰 Aylanma va foyda ─────────────────────────────────────────────────────
async function renderTurnover(c) {
  const st = renderTurnover;
  st._days = st._days || 30;
  c.innerHTML = `<div class="loading">Hisoblanyapti…</div>`;
  const r = await api.getSalesSummary(st._days);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  const t = r.today || {}, p = r.period || {};
  const kun = (d) => `<button class="btn-soft${st._days === d ? '' : ' ghost'}" data-days="${d}">${d} kun</button>`;
  c.innerHTML = `
    <div class="filters">${kun(7)}${kun(30)}${kun(90)}</div>
    <div class="sum-chips" style="margin-bottom:14px">
      <div class="sum-chip"><div class="v">${money(t.revenue)}</div><div class="l">Bugungi aylanma (${esc(t.day || '')})</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--green)">${money(t.profit)}</div><div class="l">Bugungi foyda</div></div>
      <div class="sum-chip"><div class="v">${int(t.count)}</div><div class="l">Bugungi cheklar</div></div>
    </div>
    <div class="sum-chips" style="margin-bottom:14px">
      <div class="sum-chip"><div class="v">${money(p.revenue)}</div><div class="l">${st._days} kunlik aylanma</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--green)">${money(p.profit)}</div><div class="l">${st._days} kunlik foyda</div></div>
      <div class="sum-chip"><div class="v">${int(p.count)}</div><div class="l">Cheklar</div></div>
      <div class="sum-chip"><div class="v">${money(p.avg_check)}</div><div class="l">O'rtacha chek</div></div>
    </div>
    ${r.profit_coverage < 100 ? `<div class="np-hint" style="margin-bottom:14px">
      ⚠️ Foyda savdoning <b>${int(r.profit_coverage)}%</b> i bo'yicha hisoblandi —
      qolgan tovarlarning tannarxi kiritilmagan yoki ular katalogga bog'lanmagan.</div>` : ''}
    <div class="card-row">
      <div class="card"><div class="card-title">Eng ko'p sotilganlar</div>
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>Tovar</th><th class="num">Miqdor</th><th class="num">Summa</th></tr></thead>
          <tbody>${(r.top_products || []).map((x) => `<tr><td>${esc(x.name)}</td>
            <td class="num">${nf.format(x.qty)}</td><td class="num">${money(x.sum)}</td></tr>`).join('')
            || `<tr><td colspan="3"><div class="chart-empty">Ma'lumot yo'q</div></td></tr>`}</tbody>
        </table></div>
      </div>
      <div class="card"><div class="card-title">Kassirlar</div>
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>Kassir</th><th class="num">Chek</th><th class="num">Summa</th></tr></thead>
          <tbody>${(r.cashiers || []).map((x) => `<tr><td>${esc(x.name)}</td>
            <td class="num">${int(x.count)}</td><td class="num">${money(x.sum)}</td></tr>`).join('')
            || `<tr><td colspan="3"><div class="chart-empty">Ma'lumot yo'q</div></td></tr>`}</tbody>
        </table></div>
      </div>
    </div>`;
  c.querySelectorAll('[data-days]').forEach((b) => b.addEventListener('click', () => {
    st._days = Number(b.dataset.days); renderTurnover(c);
  }));
}

// ── ⚠️ Past qoldiq ──────────────────────────────────────────────────────────
async function renderLowStock(c) {
  const st = renderLowStock;
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.lowStock(st._th || 0);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  const rows = r.products || [];
  c.innerHTML = `
    <div class="filters">
      <div class="filter"><label>Ostona (shu sondan kam qolganlar)</label>
        <input type="number" id="lsTh" min="0" step="any" value="${Number(st._th) || 0}" style="width:140px"></div>
      <button class="btn-soft" id="lsGo">Ko'rsatish</button>
    </div>
    <div class="sum-chips" style="margin-bottom:14px">
      <div class="sum-chip"><div class="v">${int(r.count)}</div><div class="l">Tovar</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--red)">${int(rows.filter((x) => (x.qty || 0) <= 0).length)}</div><div class="l">Butunlay tugagan</div></div>
    </div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>SKU</th><th>Nomi</th><th class="num">Qoldiq</th><th>Birlik</th><th class="num">Narxi</th></tr></thead>
      <tbody>${rows.length ? rows.map((x) => `<tr>
          <td>${esc(x.id)}</td><td>${esc(x.name)}</td>
          <td class="num">${(x.qty || 0) <= 0 ? '<span class="badge-low">0</span>' : nf.format(x.qty)}</td>
          <td>${esc(x.unit || '')}</td><td class="num">${money(x.sell_price)}</td>
        </tr>`).join('')
        : `<tr><td colspan="5"><div class="chart-empty">✅ Hammasi yetarli</div></td></tr>`}</tbody>
    </table></div>`;
  document.getElementById('lsGo').addEventListener('click', () => {
    st._th = Number(document.getElementById('lsTh').value) || 0;
    renderLowStock(c);
  });
}

// ── 🗂 Kategoriyalar ────────────────────────────────────────────────────────
async function renderCategories(c) {
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.getCategories();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  const rows = r.categories || [];
  c.innerHTML = `
    <div class="sum-chips" style="margin-bottom:14px">
      <div class="sum-chip"><div class="v">${int(rows.length)}</div><div class="l">Bo'limlar</div></div>
      <div class="sum-chip"><div class="v">${int(r.total_products)}</div><div class="l">Jami tovar</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--gold)">${int(r.uncategorized)}</div><div class="l">Bo'limsiz tovar</div></div>
    </div>
    <div class="filters">
      <div class="filter" style="flex:1;min-width:240px"><label>Yangi bo'lim</label>
        <input type="text" id="catNew" placeholder="Masalan: Santexnika" maxlength="64"></div>
      <button class="btn-soft" id="catAdd">➕ Qo'shish</button>
    </div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>Nomi</th><th class="num">Tovar</th><th class="num">Qoldig'i bor</th><th style="width:90px"></th></tr></thead>
      <tbody>${rows.length ? rows.map((x) => `<tr data-cid="${x.id}">
          <td><input class="qty-inp cat-name" data-cid="${x.id}" value="${esc(x.name)}" style="width:100%;text-align:left"></td>
          <td class="num">${int(x.count)}</td>
          <td class="num">${int(x.in_stock)}</td>
          <td class="num"><button class="btn-mini danger" data-del="${x.id}" title="O'chirish">🗑</button></td>
        </tr>`).join('')
        : `<tr><td colspan="4"><div class="chart-empty">Bo'lim yo'q</div></td></tr>`}</tbody>
    </table></div>`;
  const add = async () => {
    const inp = document.getElementById('catNew');
    const name = inp.value.trim();
    if (!name) return;
    const res = await api.categorySave({ id: 0, name });
    if (!res.ok) { if (res.authRequired) return doLogout(); toast('⚠️ ' + (res.error || 'Saqlanmadi')); return; }
    toast('✅ Qo\'shildi'); _catCache = null; renderCategories(c);
  };
  document.getElementById('catAdd').addEventListener('click', add);
  document.getElementById('catNew').addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  c.querySelectorAll('.cat-name').forEach((inp) => {
    const asl = inp.value;
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    inp.addEventListener('change', async () => {
      const name = inp.value.trim();
      if (!name || name === asl) { inp.value = asl; return; }
      const res = await api.categorySave({ id: Number(inp.dataset.cid), name });
      toast(res.ok ? '✅ Nomi o\'zgardi' : ('⚠️ ' + (res.error || 'Saqlanmadi')));
      if (!res.ok) inp.value = asl;
    });
  });
  c.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const tr = b.closest('tr');
    const nom = tr.querySelector('.cat-name').value;
    if (!confirm(`«${nom}» bo'limi o'chirilsinmi?\n\nTovarlar o'chmaydi — ular bo'limsiz qoladi.`)) return;
    const res = await api.categoryDelete(Number(b.dataset.del));
    if (!res.ok) { if (res.authRequired) return doLogout(); toast('⚠️ ' + (res.error || 'O\'chmadi')); return; }
    toast('🗑 O\'chirildi'); renderCategories(c);
  }));
}

// ── 📋 Buyurtma ro'yxati (kimdan nima, qanchadan) ───────────────────────────
// Hisob OG'IR: ketish tezligi qoldiq tarixidan olinadi, shuning uchun
// birinchi yuklash yarim daqiqagacha cho'zilishi mumkin.
async function renderReorder(c) {
  const st = renderReorder;
  if (st._sid) return reorderItems(c, st._sid, st._sname);
  c.innerHTML = `<div class="loading">Hisoblanyapti… (bu biroz vaqt oladi)</div>`;
  const r = await api.reorderSuppliers();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Hisob bajarilmadi: ${esc(r.error || '')}</div>`;
    return;
  }
  const sup = r.suppliers || [];
  c.innerHTML = `
    ${r.warning ? `<div class="np-hint" style="margin-bottom:12px">⚠️ ${esc(r.warning)}</div>` : ''}
    <div class="sum-chips" style="margin-bottom:14px">
      <div class="sum-chip"><div class="v">${int(sup.length)}</div><div class="l">Yetkazib beruvchi</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--red)">${int(sup.reduce((a, x) => a + (x.urgent || 0), 0))}</div><div class="l">Shoshilinch pozitsiya</div></div>
      <div class="sum-chip"><div class="v">${money(sup.reduce((a, x) => a + (x.amount || 0), 0))}</div><div class="l">Umumiy buyurtma summasi</div></div>
      ${r.unassigned ? `<div class="sum-chip"><div class="v" style="color:var(--gold)">${int(r.unassigned)}</div><div class="l">Biriktirilmagan tovar</div></div>` : ''}
    </div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>Yetkazib beruvchi</th><th class="num">Buyurtmaga</th><th class="num">Shoshilinch</th>
        <th class="num">Qoldiq 0</th><th class="num">Summa</th><th class="num">Kunlik yo'qotish</th><th></th></tr></thead>
      <tbody>${sup.length ? sup.map((x) => `<tr>
          <td>${esc(x.name)}<div class="muted" style="font-size:12px">yetkazish ${int(x.lead)} kun · davr ${int(x.cycle)} kun</div></td>
          <td class="num">${int(x.to_order)} / ${int(x.products)}</td>
          <td class="num">${x.urgent ? `<span class="badge-low">${int(x.urgent)}</span>` : '0'}</td>
          <td class="num">${int(x.zero_stock)}</td>
          <td class="num">${money(x.amount)}</td>
          <td class="num">${x.lost_per_day ? money(x.lost_per_day) : '<span class="muted">—</span>'}</td>
          <td class="num"><button class="btn-mini" data-sid="${x.id}" data-sname="${esc(x.name)}">Ro'yxat ›</button></td>
        </tr>`).join('')
        : `<tr><td colspan="7"><div class="chart-empty">Buyurtma kerak emas</div></td></tr>`}</tbody>
    </table></div>`;
  c.querySelectorAll('[data-sid]').forEach((b) => b.addEventListener('click', () => {
    st._sid = Number(b.dataset.sid); st._sname = b.dataset.sname;
    reorderItems(c, st._sid, st._sname);
  }));
}

async function reorderItems(c, sid, nom) {
  c.innerHTML = `<div class="loading">Ro'yxat hisoblanyapti…</div>`;
  const r = await api.reorder(sid);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Hisob bajarilmadi: ${esc(r.error || '')}</div>`;
    return;
  }
  const items = r.items || [];
  const kerak = items.filter((x) => x.need > 0);
  c.innerHTML = `
    <div class="filters">
      <button class="btn-soft ghost" id="roBack">‹ Yetkazib beruvchilar</button>
      <div class="filter"><label>Kompaniya</label><div class="cam-count">${esc(r.name || nom || '')}</div></div>
    </div>
    <div class="sum-chips" style="margin-bottom:14px">
      <div class="sum-chip"><div class="v">${int(kerak.length)}</div><div class="l">Buyurtma qilinadi</div></div>
      <div class="sum-chip"><div class="v">${money(r.total)}</div><div class="l">Summa</div></div>
      <div class="sum-chip"><div class="v">${int(r.lead)} / ${int(r.cycle)}</div><div class="l">Yetkazish / davr (kun)</div></div>
      ${r.period ? `<div class="sum-chip"><div class="v" style="font-size:15px">${esc(r.period)}</div><div class="l">Hisob davri</div></div>` : ''}
    </div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>SKU</th><th>Tovar</th><th class="num">Qoldiq</th><th class="num">Kunlik ketish</th>
        <th class="num">Yetadi (kun)</th><th class="num">Buyurtma</th><th class="num">Summa</th><th>Holat</th></tr></thead>
      <tbody>${items.length ? items.map((x) => `<tr${x.need > 0 ? '' : ' class="ro-skip"'}>
          <td>${esc(x.sku)}</td>
          <td>${esc(x.name)}${x.thin ? ' <span class="np-tag" style="color:var(--gold);background:#fdf3e0">kam ma\'lumot</span>' : ''}</td>
          <td class="num">${nf.format(x.stock)}</td>
          <td class="num">${nf.format(x.rate)}</td>
          <td class="num">${x.days_left == null ? '<span class="muted">—</span>' : nf.format(x.days_left)}</td>
          <td class="num"><b>${x.need > 0 ? int(x.need) : '—'}</b></td>
          <td class="num">${x.need > 0 ? money(x.amount) : '<span class="muted">—</span>'}</td>
          <td>${esc(x.status || '')}</td>
        </tr>`).join('')
        : `<tr><td colspan="8"><div class="chart-empty">Ro'yxat bo'sh</div></td></tr>`}</tbody>
    </table></div>`;
  document.getElementById('roBack').addEventListener('click', () => {
    renderReorder._sid = 0; renderReorder(c);
  });
}

// ── 🤖 AI analitika ─────────────────────────────────────────────────────────
const AI_SAVOLLAR = [
  ['debt', '⚠️ Qarzdorlar xavfi'],
  ['cash', '💰 Pul aylanmasi'],
  ['clients', '👥 Mijozlar tahlili'],
  ['profit', '📈 Foydani oshirish'],
  ['top', 'Eng foydali tovarlar'],
  ['slow', 'Sekin sotilayotganlar'],
  ['stock', 'Ombor holati'],
  ['general', 'Umumiy holat'],
];

function renderAiAnalytics(c) {
  c.innerHTML = `
    <div class="card">
      <div class="card-title">🤖 AI moliyaviy maslahatchi</div>
      <div class="np-hint" style="margin-bottom:12px">Savol tanlang yoki o'zingiz yozing. AI YesPOS va Chinor
        kassasi savdosini, foydani, mijozlar va qarzlar harakatini, omborni ko'radi — javob 10–60 soniyada keladi.</div>
      <div class="filters" style="margin-bottom:10px">
        ${AI_SAVOLLAR.map(([k, t]) => `<button class="btn-soft ghost" data-ai="${k}">${esc(t)}</button>`).join('')}
      </div>
      <div class="filters">
        <div class="filter" style="flex:1;min-width:280px"><label>O'z savolingiz</label>
          <input type="text" id="aiQ" maxlength="500" placeholder="Masalan: qaysi bo'limda qoldiq ortib ketgan?"></div>
        <button class="btn-soft" id="aiGo">So'rash</button>
      </div>
    </div>
    <div id="aiOut"></div>`;
  const sora = async (payload, tugma) => {
    const out = document.getElementById('aiOut');
    out.innerHTML = `<div class="loading">🤖 AI o'ylayapti… (10–40 soniya)</div>`;
    c.querySelectorAll('button').forEach((b) => (b.disabled = true));
    const r = await api.aiAnalyze(payload);
    c.querySelectorAll('button').forEach((b) => (b.disabled = false));
    if (!r.ok) {
      if (r.authRequired) return doLogout();
      out.innerHTML = `<div class="err-box">${esc(r.error || 'AI javob bermadi')}</div>`;
      return;
    }
    out.innerHTML = `<div class="card"><div class="card-title">${esc(tugma || 'Javob')}</div>
      <div class="ai-answer">${esc(r.answer || '')
        .replace(/&lt;(\/?)(b|i|code)&gt;/g, '<$1$2>')   // AI faqat shu teglarni ishlatadi
        .replace(/\n/g, '<br>')}</div></div>`;
  };
  c.querySelectorAll('[data-ai]').forEach((b) =>
    b.addEventListener('click', () => sora({ preset: b.dataset.ai }, b.textContent)));
  document.getElementById('aiGo').addEventListener('click', () => {
    const q = document.getElementById('aiQ').value.trim();
    if (!q) { toast('Savolni yozing'); return; }
    sora({ question: q }, q);
  });
}

// ── 📥 Eksport (Excel) ──────────────────────────────────────────────────────
function renderExport(c) {
  c.innerHTML = `
    <div class="card">
      <div class="card-title">📥 Excel hisobot</div>
      <div class="np-hint" style="margin-bottom:12px">Fayl serverdan olinadi va siz tanlagan
        papkaga saqlanadi.</div>
      <div class="filters">
        <div class="filter"><label>Oy (ixtiyoriy, sotuvlar uchun)</label>
          <input type="month" id="exMonth"></div>
      </div>
      <div class="filters">
        <button class="btn-soft" data-ex="sales">🧾 Sotuvlar</button>
        <button class="btn-soft ghost" data-ex="clients">👤 Mijozlar</button>
        <button class="btn-soft ghost" data-ex="debtors">💳 Qarzdorlar</button>
      </div>
      <div id="exMsg" class="np-hint"></div>
    </div>`;
  c.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', async () => {
    const msg = document.getElementById('exMsg');
    const oy = (document.getElementById('exMonth') || {}).value || '';
    msg.textContent = '⏳ Tayyorlanmoqda…';
    c.querySelectorAll('button').forEach((x) => (x.disabled = true));
    const r = await api.exportFile(b.dataset.ex, b.dataset.ex === 'sales' ? oy : '');
    c.querySelectorAll('button').forEach((x) => (x.disabled = false));
    if (!r.ok) {
      if (r.authRequired) return doLogout();
      msg.innerHTML = `<span style="color:var(--red)">${esc(r.error || 'Saqlanmadi')}</span>`;
      return;
    }
    if (r.canceled) { msg.textContent = 'Bekor qilindi'; return; }
    msg.innerHTML = `<span style="color:var(--green)">✅ Saqlandi: ${esc(r.path || '')}</span>`;
    toast('✅ Hisobot saqlandi');
  }));
}

// ════════════════════════════════════════════════════════════════════════════
// 🧐 MASLAHATLAR — mijoz Mini App'idagi savol-javob kartochkalari
// ════════════════════════════════════════════════════════════════════════════
// Mijoz «qaysi bo'yoqni olay?» deb so'raganda ko'rsatiladigan tayyor
// javoblar. Qoralamani AI yozib beradi (internetdan ham qaraydi), lekin
// MIJOZGA faqat admin tasdiqlagani (status=published) chiqadi — AI o'zidan
// narx yoki tavsiya to'qib qo'ymasin.
async function renderGuides(c) {
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const r = await api.getGuides();
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(r.error || '')}</div>`;
    return;
  }
  renderGuides._paint = r.paint_types || {};
  const rows = r.guides || [];
  const pub = rows.filter((x) => x.status === 'published').length;
  c.innerHTML = `
    <div class="filters">
      <button class="btn-soft" id="gNew">➕ Yangi savol</button>
      <button class="btn-soft ghost" id="gReload">🔄 Yangilash</button>
    </div>
    <div class="sum-chips" style="margin-bottom:14px">
      <div class="sum-chip"><div class="v">${int(rows.length)}</div><div class="l">Jami savol</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--green)">${int(pub)}</div><div class="l">Mijozga ko'rinadi</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--gold)">${int(rows.length - pub)}</div><div class="l">Qoralama</div></div>
    </div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>Savol</th><th>Javob</th><th>Holat</th><th style="width:110px"></th></tr></thead>
      <tbody>${rows.length ? rows.map((g) => `<tr>
          <td><b>${esc(g.question)}</b>${g.calc ? `<div class="muted" style="font-size:12px">🧮 ${esc((renderGuides._paint || {})[g.calc] || g.calc)} kalkulyatori</div>` : ''}</td>
          <td class="g-ans">${esc((g.answer || '').slice(0, 160))}${(g.answer || '').length > 160 ? '…' : ''}
            ${(g.answer || '').includes('[TEKSHIRING]') ? '<span class="np-tag">tekshirish kerak</span>' : ''}</td>
          <td>${g.status === 'published'
              ? '<span class="pill green">Nashr</span>'
              : '<span class="pill">Qoralama</span>'}</td>
          <td class="num">
            <button class="btn-mini" data-gedit="${g.id}" title="Tahrirlash">✏️</button>
            <button class="btn-mini danger" data-gdel="${g.id}" title="O'chirish">🗑</button>
          </td>
        </tr>`).join('')
        : `<tr><td colspan="4"><div class="chart-empty">Hali savol yo'q — «Yangi savol» bilan boshlang</div></td></tr>`}</tbody>
    </table></div>`;
  document.getElementById('gNew').addEventListener('click', () => guideModal({}, c));
  document.getElementById('gReload').addEventListener('click', () => renderGuides(c));
  c.querySelectorAll('[data-gedit]').forEach((b) => b.addEventListener('click', () =>
    guideModal(rows.find((x) => x.id === Number(b.dataset.gedit)) || {}, c)));
  c.querySelectorAll('[data-gdel]').forEach((b) => b.addEventListener('click', async () => {
    const g = rows.find((x) => x.id === Number(b.dataset.gdel)) || {};
    if (!confirm(`«${g.question || ''}» o'chirilsinmi?`)) return;
    const res = await api.guideDelete(g.id);
    if (!res.ok) { if (res.authRequired) return doLogout(); toast('⚠️ ' + (res.error || 'O\'chmadi')); return; }
    toast('🗑 O\'chirildi'); renderGuides(c);
  }));
}

function guideModal(g, c) {
  const old = document.getElementById('npOverlay'); if (old) old.remove();
  const paint = renderGuides._paint || {};
  const ov = document.createElement('div');
  ov.id = 'npOverlay'; ov.className = 'np-overlay';
  ov.innerHTML = `
    <div class="np-modal wide">
      <div class="np-head"><span>${g.id ? '✏️ Maslahatni tahrirlash' : '➕ Yangi savol'}</span>
        <button class="np-x" id="gX">✕</button></div>
      <div class="np-body">
        <label class="np-l">Mijoz savoli *</label>
        <input id="gQ" class="np-inp" type="text" maxlength="200" value="${esc(g.question || '')}"
               placeholder="Masalan: Devorga qanday bo'yoq olsam bo'ladi?">
        <div class="np-2">
          <div><label class="np-l">Qaysi tovarlar <small>— qidiruv so'zi</small></label>
            <input id="gQuery" class="np-inp" type="text" maxlength="200" value="${esc(g.query || '')}"
                   placeholder="masalan: emal"></div>
          <div><label class="np-l">Kalkulyator</label>
            <select id="gCalc" class="np-inp"><option value="">— yo'q —</option>
              ${Object.keys(paint).map((k) => `<option value="${esc(k)}"${g.calc === k ? ' selected' : ''}>${esc(paint[k])}</option>`).join('')}
            </select></div>
        </div>
        <label class="np-l">Javob <small>— mijoz shuni o'qiydi</small></label>
        <textarea id="gA" class="np-inp" rows="10" placeholder="Javobni yozing yoki AI qoralama yozsin">${esc(g.answer || '')}</textarea>
        <div class="np-hint">AI qoralamasida <b>[TEKSHIRING]</b> belgisi qolsa, nashr qilib
          bo'lmaydi — o'sha joyni tekshirib, belgini o'chiring.</div>
        <div id="gMsg" class="px-msg"></div>
      </div>
      <div class="np-foot">
        <button class="btn-soft ghost" id="gDraft">✨ AI qoralama yozsin</button>
        <span style="flex:1"></span>
        <button class="btn-soft ghost" id="gCancel">Bekor</button>
        <button class="btn-soft ghost" id="gSaveDraft">Qoralama saqlash</button>
        <button class="btn-soft" id="gPublish">Nashr qilish</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const re = (id) => document.getElementById(id);
  const close = () => ov.remove();
  re('gX').addEventListener('click', close);
  re('gCancel').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  re('gQ').focus();

  re('gDraft').addEventListener('click', async () => {
    const msg = re('gMsg');
    if (!re('gQ').value.trim()) { msg.className = 'px-msg err'; msg.textContent = 'Avval savolni yozing'; return; }
    const btn = re('gDraft'); btn.disabled = true; btn.textContent = '✨ AI yozyapti… (30–60 s)';
    const r = await api.guideDraft({ id: g.id || 0, question: re('gQ').value.trim(),
                                     query: re('gQuery').value.trim(), calc: re('gCalc').value });
    btn.disabled = false; btn.textContent = '✨ AI qoralama yozsin';
    if (!r.ok) { if (r.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = r.error || 'AI javob bermadi'; return; }
    re('gA').value = r.answer || '';
    msg.className = 'px-msg'; msg.textContent = 'Qoralama tayyor — o\'qib chiqing va tahrirlang.';
  });

  const saqla = async (status) => {
    const msg = re('gMsg');
    const q = re('gQ').value.trim();
    if (!q) { msg.className = 'px-msg err'; msg.textContent = 'Savolni yozing'; return; }
    const r = await api.guideSave({ id: g.id || 0, question: q, answer: re('gA').value.trim(),
                                    query: re('gQuery').value.trim(), calc: re('gCalc').value, status });
    if (!r.ok) { if (r.authRequired) return doLogout(); msg.className = 'px-msg err'; msg.textContent = r.error || 'Saqlanmadi'; return; }
    close();
    toast(status === 'published' ? '✅ Nashr qilindi — mijozga ko\'rinadi' : '💾 Qoralama saqlandi');
    renderGuides(c);
  };
  re('gSaveDraft').addEventListener('click', () => saqla('draft'));
  re('gPublish').addEventListener('click', () => saqla('published'));
}

// ════════════════════════════════════════════════════════════════════════════
// 📄 YORLIQ O'QITISH — zavod yo'riqnomasidan o'zbekcha kartochka
// ════════════════════════════════════════════════════════════════════════════
// Tovar qutisidagi yozuvni (ko'pincha ruscha/xitoycha) suratga olib yuborasiz,
// AI o'qib o'zbekchaga o'giradi va kartochka QORALAMASINI tayyorlaydi. Mijozga
// esa faqat SIZ TASDIQLAGANI chiqadi — AI o'zidan fakt to'qib qo'ymasin.
// Tasdiqlangach yorliq suratlari serverdan o'chadi (ma'lumot matn bo'lib qoladi).
async function renderLabels(c) {
  const st = renderLabels;
  if (st._pid) return labelCard(c, st._pid);
  c.innerHTML = `<div class="loading">Yuklanyapti…</div>`;
  const [lst, prods] = await Promise.all([api.getLabels(), fetchAllProducts()]);
  if (!lst.ok) {
    if (lst.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">Server xatosi: ${esc(lst.error || '')}</div>`;
    return;
  }
  st._prods = (prods.ok && prods.items) || [];
  const rows = lst.items || [];
  const tasdiq = rows.filter((x) => x.status === 'approved').length;
  c.innerHTML = `
    <div class="filters" style="align-items:flex-end">
      <div class="filter" style="flex:1;min-width:260px"><label>Tovarni toping (nomi yoki SKU)</label>
        <input id="lbSearch" type="text" placeholder="Yorliq o'qitiladigan tovar..." autocomplete="off"></div>
      <button class="btn-soft ghost" id="lbReload">🔄 Yangilash</button>
    </div>
    <div id="lbFound"></div>
    <div class="sum-chips" style="margin:12px 0">
      <div class="sum-chip"><div class="v">${int(rows.length)}</div><div class="l">O'qitilgan tovar</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--green)">${int(tasdiq)}</div><div class="l">Tasdiqlangan</div></div>
      <div class="sum-chip"><div class="v" style="color:var(--gold)">${int(rows.length - tasdiq)}</div><div class="l">Qoralama</div></div>
    </div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>SKU</th><th>Tovar</th><th>Holat</th><th class="num">Baho</th><th>Yangilangan</th><th style="width:90px"></th></tr></thead>
      <tbody>${rows.length ? rows.map((x) => `<tr>
          <td>${esc(x.pid)}</td><td>${esc(x.name)}</td>
          <td>${x.status === 'approved' ? '<span class="pill green">Tasdiqlangan</span>' : '<span class="pill">Qoralama</span>'}</td>
          <td class="num">${x.rating ? '⭐ ' + x.rating : '<span class="muted">—</span>'}</td>
          <td>${esc(x.updated_at || '')}</td>
          <td class="num"><button class="btn-mini" data-lbopen="${x.pid}">Ochish ›</button></td>
        </tr>`).join('')
        : `<tr><td colspan="6"><div class="chart-empty">Hali yorliq o'qitilmagan — tepadan tovarni toping</div></td></tr>`}</tbody>
    </table></div>`;
  const re = (id) => document.getElementById(id);
  re('lbReload').addEventListener('click', () => renderLabels(c));
  c.querySelectorAll('[data-lbopen]').forEach((b) => b.addEventListener('click', () => {
    st._pid = Number(b.dataset.lbopen); labelCard(c, st._pid);
  }));
  let t;
  re('lbSearch').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      const q = e.target.value.trim().toLowerCase();
      const box = re('lbFound');
      if (!q) { box.innerHTML = ''; return; }
      const hits = (st._prods || []).filter((p) =>
        (p.name || '').toLowerCase().includes(q) || String(p.id).includes(q)).slice(0, 8);
      box.innerHTML = hits.length
        ? `<div class="lb-res">${hits.map((p) => `<button class="lb-res-row" data-lbpick="${p.id}">
             <b>${esc(p.name)}</b><span class="muted"> · SKU ${esc(p.id)}</span></button>`).join('')}</div>`
        : `<div class="chart-empty" style="padding:14px 0">Topilmadi</div>`;
      box.querySelectorAll('[data-lbpick]').forEach((b) => b.addEventListener('click', () => {
        st._pid = Number(b.dataset.lbpick); labelCard(c, st._pid);
      }));
    }, 250);
  });
}

async function labelCard(c, pid) {
  c.innerHTML = `<div class="loading">Kartochka yuklanyapti…</div>`;
  const r = await api.getLabel(pid);
  if (!r.ok) {
    if (r.authRequired) return doLogout();
    c.innerHTML = `<div class="err-box">${esc(r.error || 'Ochilmadi')}</div>`;
    return;
  }
  const p = r.product || {};
  const facts = r.facts || {};
  const fields = r.fields || [];
  const specs = r.specs || [];
  c.innerHTML = `
    <div class="filters">
      <button class="btn-soft ghost" id="lbBack">‹ Ro'yxat</button>
      <div class="filter"><label>Tovar</label><div class="cam-count">${esc(p.name || ('#' + pid))}</div></div>
      <span style="flex:1"></span>
      ${r.status === 'approved' ? '<span class="pill green">Tasdiqlangan</span>' : '<span class="pill">Qoralama</span>'}
    </div>
    <div class="card">
      <div class="card-title">📷 Yorliq suratlari</div>
      <div class="lb-photos" id="lbPhotos">
        ${(r.photos || []).map((d) => `<img src="${d}" alt="">`).join('') ||
          '<div class="muted">Hali surat yuklanmagan — qutidagi yozuvni suratga olib yuklang.</div>'}
      </div>
      <div class="filters" style="margin:12px 0 0">
        <button class="btn-soft" id="lbPick">📷 Surat tanlash (bir nechta bo'lishi mumkin)</button>
        <button class="btn-soft ghost" id="lbRead"${r.has_ocr ? '' : ' disabled'}>🤖 Qayta o'qitish</button>
      </div>
      <div class="np-hint">Rasmni shu kartaning ustiga tashlasangiz ham bo'ladi.
        AI o'qishi 30–90 soniya oladi.</div>
      <div id="lbMsg" class="px-msg"></div>
    </div>
    <div class="card">
      <div class="card-title">📋 Kartochka <small class="muted">— mijoz shuni o'qiydi</small></div>
      ${fields.map((f) => `
        <label class="np-l">${esc(f.label)}</label>
        <textarea class="np-inp lb-f" data-k="${esc(f.k)}" rows="2">${esc(facts[f.k] || '')}</textarea>`).join('')}
      <div class="np-2" style="margin-top:12px">
        <div><label class="np-l">Bo'lim (AI taxmini)</label>
          <input id="lbCat" class="np-inp" type="text" value="${esc(r.category || '')}"
                 list="lbCats"><datalist id="lbCats">${(r.categories || []).map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
        <div><label class="np-l">Do'kon bahosi (0–5)</label>
          <input id="lbRating" class="np-inp" type="number" min="0" max="5" value="${int(r.rating || 0)}"></div>
      </div>
      <label class="np-l">Baho izohi</label>
      <input id="lbNote" class="np-inp" type="text" maxlength="300" value="${esc(r.rating_note || '')}">
      <label class="np-check" style="margin-top:10px"><input type="checkbox" id="lbApplyCat" checked>
        <span>Bo'limni tovarga ham biriktirish</span></label>
      ${specs.length ? `<div class="np-hint" style="margin-top:10px">Qo'shimcha xossalar:
        ${specs.map((x) => `<b>${esc(x.k)}</b>: ${esc(x.v)}`).join(' · ')}</div>` : ''}
    </div>
    <div class="filters">
      <button class="btn-soft ghost" id="lbDraft">💾 Qoralama saqlash</button>
      <button class="btn-soft" id="lbApprove">✅ Tasdiqlash (mijozga chiqsin)</button>
    </div>`;

  const re = (id) => document.getElementById(id);
  re('lbBack').addEventListener('click', () => { renderLabels._pid = 0; renderLabels(c); });

  let tanlangan = [];
  const oqi = async () => {
    const msg = re('lbMsg');
    msg.className = 'px-msg';
    msg.textContent = '🤖 AI yorliqni o\'qiyapti… (30–90 soniya)';
    const files = [];
    for (const f of tanlangan) {
      files.push({ bytes: new Uint8Array(await f.arrayBuffer()), name: f.name || 'yorliq.jpg' });
    }
    const res = await api.labelRead(pid, files);
    tanlangan = [];
    if (!res.ok) {
      if (res.authRequired) return doLogout();
      msg.className = 'px-msg err'; msg.textContent = res.error || 'O\'qilmadi';
      return;
    }
    toast('✅ Yorliq o\'qildi — tekshirib tasdiqlang');
    labelCard(c, pid);                 // yangi qoralama bilan qayta chizamiz
  };
  re('lbPick').addEventListener('click', () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
    inp.addEventListener('change', () => {
      tanlangan = Array.from(inp.files || []).slice(0, 6);
      if (tanlangan.length) oqi();
    });
    inp.click();
  });
  re('lbRead').addEventListener('click', () => { tanlangan = []; oqi(); });
  const box = re('lbPhotos');
  const card = box.closest('.card');
  card.addEventListener('dragover', (e) => { e.preventDefault(); card.classList.add('np-drop'); });
  card.addEventListener('dragleave', () => card.classList.remove('np-drop'));
  card.addEventListener('drop', (e) => {
    e.preventDefault(); card.classList.remove('np-drop');
    tanlangan = Array.from((e.dataTransfer && e.dataTransfer.files) || []).slice(0, 6);
    if (tanlangan.length) oqi();
  });

  const saqla = async (status) => {
    const msg = re('lbMsg');
    const facts2 = {};
    c.querySelectorAll('.lb-f').forEach((t) => { facts2[t.dataset.k] = t.value.trim(); });
    const res = await api.labelSave({
      pid, facts: facts2, specs,
      category: re('lbCat').value.trim(),
      apply_category: re('lbApplyCat').checked,
      rating: parseInt(re('lbRating').value, 10) || 0,
      rating_note: re('lbNote').value.trim(),
      status,
    });
    if (!res.ok) {
      if (res.authRequired) return doLogout();
      msg.className = 'px-msg err'; msg.textContent = res.error || 'Saqlanmadi';
      return;
    }
    if (status === 'approved') {
      toast('✅ Tasdiqlandi' + (res.reposted ? ' — kanalga qayta e\'lon qilindi' : ''));
      invalidateProducts();
      renderLabels._pid = 0;
      renderLabels(c);
    } else {
      msg.className = 'px-msg'; msg.textContent = '💾 Qoralama saqlandi';
      toast('💾 Saqlandi');
    }
  };
  re('lbDraft').addEventListener('click', () => saqla('draft'));
  re('lbApprove').addEventListener('click', () => saqla('approved'));
}

boot();
