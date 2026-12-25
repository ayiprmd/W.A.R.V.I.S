import axios from 'axios';
import { createInitialMockState } from '@/data/mockData';
import { isValidWhatsAppNumber, normalizeWhatsAppNumber } from '@/lib/utils';

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
export const API_BASE_URL = String(
  import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? '',
)
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '');

export function resolveApiUrl(path = '') {
  const normalizedPath = `/${String(path || '').replace(/^\/+/, '')}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export const AUTH_UNAUTHORIZED_EVENT = 'warvis:auth-unauthorized';
export const AUTH_ONBOARDING_REQUIRED_EVENT = 'warvis:auth-onboarding-required';

const MOCK_STORAGE_KEY = 'warvis_mock_db_v2_1';
const SNOOZE_STORAGE_KEY = 'warvis_snoozed_notifs_v1';
const TOKEN_STORAGE_KEY = 'warvis_auth_token';
const SESSION_STORAGE_KEY = 'warvis_auth_session';

const PUBLIC_AUTH_ENDPOINTS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/google',
  '/api/auth/demo',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
];

function isPublicAuthUrl(url = '') {
  return PUBLIC_AUTH_ENDPOINTS.some((prefix) => String(url).includes(prefix));
}

function normalizeApiError(error) {
  if (!error) {
    return new Error('Terjadi gangguan saat memproses permintaan. Silakan coba lagi.');
  }

  if (!error.response) {
    const isTimeout = error.code === 'ECONNABORTED';
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const message = isOffline
      ? 'Koneksi terputus. Periksa jaringan lalu coba lagi.'
      : isTimeout
        ? 'Permintaan melebihi batas waktu. Periksa koneksi lalu coba lagi.'
        : 'Tidak dapat terhubung ke server. Periksa koneksi jaringan Anda.';
    const networkErr = new Error(message);
    networkErr.status = 0;
    networkErr.code = error.code || 'NETWORK_ERROR';
    networkErr.isNetworkError = true;
    return networkErr;
  }

  const { status, data, headers } = error.response;
  const serverMessage =
    (typeof data?.message === 'string' && data.message.trim()) ||
    (typeof data?.error === 'string' && data.error.trim()) ||
    '';

  let fallbackMessage = 'Terjadi gangguan pada server. Silakan coba lagi sebentar.';
  if (status === 400) fallbackMessage = 'Data yang dikirim belum lengkap atau tidak valid.';
  else if (status === 401) fallbackMessage = 'Sesi login berakhir. Silakan masuk kembali.';
  else if (status === 403) fallbackMessage = 'Akses ditolak atau PIN tidak sesuai.';
  else if (status === 404) fallbackMessage = 'Data atau layanan yang diminta tidak ditemukan.';
  else if (status === 409) fallbackMessage = 'Tindakan tidak dapat dilanjutkan karena konflik data.';
  else if (status === 429) fallbackMessage = 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';

  const normalized = new Error(serverMessage || fallbackMessage);
  normalized.status = status;
  normalized.code = data?.code || error.code || `HTTP_${status}`;
  if (data?.remainingAttempts !== undefined) {
    normalized.remainingAttempts = data.remainingAttempts;
  }
  if (data?.lockedUntil !== undefined) {
    normalized.lockedUntil = data.lockedUntil;
  }
  const retryHeader = Number(headers?.['retry-after'] ?? headers?.['Retry-After']);
  const retryAfterSeconds = Number(
    data?.retryAfterSeconds ?? (Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 0),
  );
  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    normalized.retryAfterSeconds = Math.ceil(retryAfterSeconds);
  }
  return normalized;
}

// ── Axios Instance untuk Real Backend (/api/* via VITE_API_BASE_URL atau Vite proxy) ──
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  if (typeof config.url === 'string' && config.url.startsWith('/')) {
    config.url = `/${config.url.replace(/^\/+/, '')}`;
  }
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const code = error?.response?.data?.code;
    const reqUrl = error?.config?.url || '';
    if (status === 401 && !isPublicAuthUrl(reqUrl)) {
      setStoredToken('');
      setStoredSession(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(AUTH_UNAUTHORIZED_EVENT));
      }
    } else if (status === 403 && code === 'ONBOARDING_REQUIRED') {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(AUTH_ONBOARDING_REQUIRED_EVENT));
      }
    }
    return Promise.reject(normalizeApiError(error));
  },
);

function resolveNeedsStoreSetup(data, rawUser) {
  const isDemoAccount = Boolean(
    data?.isDemo ||
      data?.role === 'demo' ||
      rawUser?.isDemo ||
      rawUser?.role === 'demo' ||
      data?.store?.isDemo,
  );
  if (isDemoAccount) return false;
  if (data?.needsStoreSetup !== undefined) return Boolean(data.needsStoreSetup);
  if (data?.needsOnboarding !== undefined) return Boolean(data.needsOnboarding);
  if (rawUser?.needsStoreSetup !== undefined) return Boolean(rawUser.needsStoreSetup);
  if (rawUser?.needsOnboarding !== undefined) return Boolean(rawUser.needsOnboarding);
  if (!rawUser) return false;
  const storeName = String(data?.store?.name ?? data?.storeName ?? rawUser?.storeName ?? '').trim();
  return storeName.length === 0;
}

function normalizeTtsProvider(provider) {
  return provider === 'webspeech' ? 'browser' : provider || 'elevenlabs';
}

function normalizeAuthPayload(data, fallbackToken = '') {
  const token = data?.token || fallbackToken || getStoredToken();
  const rawUser = data?.user || (data?.userId ? {
    id: data.userId,
    name: data.ownerName || data.name || 'Pemilik Warung',
    email: data.email || '',
    role: data.role || 'owner',
    storeId: data.storeId || null,
    storeName: data.storeName || '',
    isDemo: data.role === 'demo' || Boolean(data.isDemo),
    needsStoreSetup: Boolean(data.needsStoreSetup ?? data.needsOnboarding),
    needsOnboarding: Boolean(data.needsStoreSetup ?? data.needsOnboarding),
    hasPassword: Boolean(data.hasPassword),
  } : null);

  const needsStoreSetup = resolveNeedsStoreSetup(data, rawUser);
  const user = rawUser
    ? { ...rawUser, needsStoreSetup, needsOnboarding: needsStoreSetup }
    : null;
  const rawStore = needsStoreSetup
    ? null
    : data?.store ||
      (user && (data?.storeId || user.storeId)
        ? {
            id: data?.storeId || user.storeId,
            name: data?.storeName || user.storeName || 'Warung Anda',
            ownerName: user.name,
            email: user.email,
            role: user.role,
            isDemo: Boolean(user.isDemo || user.role === 'demo'),
            waMode: data?.whatsappMode || data?.waMode || 'sandbox',
          }
        : null);
  const store = rawStore
    ? { ...rawStore, ttsProvider: normalizeTtsProvider(rawStore.ttsProvider) }
    : null;

  return {
    ...data,
    token,
    user,
    store,
    needsStoreSetup,
    needsOnboarding: needsStoreSetup,
  };
}

function persistRealAuthSession(data) {
  const normalized = normalizeAuthPayload(data);
  if (normalized.token) {
    setStoredToken(normalized.token);
  }
  if (normalized.user) {
    setStoredSession({
      token: normalized.token,
      user: normalized.user,
      store: normalized.store,
    });
  }
  return normalized;
}

export function getStoredToken() {
  try {
    const raw = (localStorage.getItem(TOKEN_STORAGE_KEY) || '').trim();
    if (!raw || raw === 'null' || raw === 'undefined') return '';
    if (!USE_MOCK && raw.startsWith('mock-jwt-')) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return '';
    }
    return raw;
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function getStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors
  }
}

// ── Simulasi Delay & Persistensi State Mock di localStorage ─────────────
function delay(ms) {
  const jitter = ms ?? Math.floor(200 + Math.random() * 150);
  return new Promise((resolve) => setTimeout(resolve, jitter));
}

function loadMockDb() {
  try {
    const raw = localStorage.getItem(MOCK_STORAGE_KEY);
    if (!raw) {
      const initial = createInitialMockState();
      localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== '2.1') {
      const initial = createInitialMockState();
      localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return parsed;
  } catch {
    return createInitialMockState();
  }
}

function saveMockDb(db) {
  try {
    localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage errors
  }
  return db;
}

/**
 * Mengembalikan seluruh state mock ke kondisi awal Warung Berkah Jaya.
 * Sesuai PRD §12.2: preferensi suara TTS dipertahankan.
 */
export function resetDemoData() {
  const prev = loadMockDb();
  const fresh = createInitialMockState();
  if (prev?.store) {
    fresh.store.ttsProvider = prev.store.ttsProvider || fresh.store.ttsProvider;
    fresh.store.isMuted = Boolean(prev.store.isMuted);
  }
  saveMockDb(fresh);
  return fresh;
}

// ── Helper Domain Internal untuk Mock ───────────────────────────────────
function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function daysBetween(dateIso) {
  if (!dateIso) return 0;
  const diffMs = Date.now() - new Date(dateIso).getTime();
  return Math.max(0, Math.floor(diffMs / (24 * 3600 * 1000)));
}

function isSameWIBDay(dateIso, offsetDays = 0) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' });
  const target = new Date(Date.now() - offsetDays * 24 * 3600 * 1000);
  return fmt.format(new Date(dateIso)) === fmt.format(target);
}

function computeProductSimilarity(a, b) {
  const normA = String(a || '').toLowerCase().trim();
  const normB = String(b || '').toLowerCase().trim();
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normB.includes(normA) || normA.includes(normB)) return 0.78;
  const tokensA = new Set(normA.split(/\s+/).filter(Boolean));
  const tokensB = new Set(normB.split(/\s+/).filter(Boolean));
  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) shared += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union > 0 ? shared / union : 0;
}

function pushAuditLog(db, entry) {
  const log = {
    id: uid('log'),
    createdAt: new Date().toISOString(),
    triggerType: entry.triggerType || 'manual',
    riskLevel: entry.riskLevel || 'low',
    status: entry.status || 'approved',
    toolName: entry.toolName || 'manualAction',
    summary: entry.summary,
    inputTranscript: entry.inputTranscript || 'Aksi manual dari aplikasi',
    agentReasoning: entry.agentReasoning || '-',
    actionPayload: entry.actionPayload || {},
    approvalMethod: entry.approvalMethod || 'manual',
    approvedBy: db.store?.ownerName || 'Pemilik Warung',
    approvedAt: new Date().toISOString(),
    executionResult: entry.executionResult || 'Berhasil dieksekusi.',
    relatedEntityType: entry.relatedEntityType || null,
    relatedEntityId: entry.relatedEntityId || null,
  };
  db.agentAuditLogs.unshift(log);
  return log;
}

function computeDashboardMetrics(db) {
  const todayTrx = db.transactions.filter(
    (t) => t.status !== 'cancelled' && isSameWIBDay(t.createdAt, 0),
  );

  let omzetToday = 0;
  let cashInToday = 0;
  let hppToday = 0;
  let profitToday = 0;

  for (const t of todayTrx) {
    if (t.type === 'sale_cash' || t.type === 'sale_kasbon') {
      omzetToday += Number(t.totalAmount || 0);
      hppToday += Number(t.totalCost || 0);
      profitToday += Number(t.totalProfit || 0);
    }
    if (t.type === 'sale_cash' || t.type === 'kasbon_payment') {
      cashInToday += Number(t.totalAmount || 0);
    }
  }

  const activeKasbonCustomers = db.customers.filter((c) => c.balance > 0);
  const totalKasbonActive = activeKasbonCustomers.reduce((sum, c) => sum + c.balance, 0);
  const overdueKasbonCount = activeKasbonCustomers.filter(
    (c) => daysBetween(c.oldestDebtDate) > 7,
  ).length;

  const waitingProductIds = new Set();
  for (const po of db.purchaseOrders) {
    if (po.status === 'waiting' || po.status === 'partial') {
      for (const item of po.items) waitingProductIds.add(item.productId);
    }
  }

  const activeProducts = db.products.filter((p) => p.isActive);
  const lowStockProducts = activeProducts.filter((p) => {
    if (waitingProductIds.has(p.id)) return false;
    const estDays = p.salesVelocityPerDay > 0 ? p.stock / p.salesVelocityPerDay : 99;
    return p.stock <= p.minStock || estDays <= 3;
  });

  return {
    omzetToday,
    cashInToday,
    hppToday,
    profitToday,
    marginPercent: omzetToday > 0 ? (profitToday / omzetToday) * 100 : 0,
    transactionCountToday: todayTrx.length,
    totalKasbonActive,
    kasbonCustomerCount: activeKasbonCustomers.length,
    overdueKasbonCount,
    lowStockCount: lowStockProducts.length,
  };
}

function matchSupplier3Tier(db, product) {
  const activeSuppliers = db.suppliers.filter((s) => s.isActive);

  // Tier 1: Supplier dengan riwayat harga/mapping produk eksak
  for (const sup of activeSuppliers) {
    const ref = (sup.lastKnownPrices || []).find((p) => p.productId === product.id);
    if (ref) {
      return { tier: 1, supplier: sup, referencePrice: ref };
    }
  }
  if (product.supplierId) {
    const linked = activeSuppliers.find((s) => s.id === product.supplierId);
    if (linked) {
      return { tier: 1, supplier: linked, referencePrice: null };
    }
  }

  // Tier 2: Supplier dengan tag sektor khusus cocok kategori produk
  const sectorMatch = activeSuppliers.find((s) =>
    (s.specialtyCategories || []).some(
      (cat) => cat.toLowerCase() === String(product.category || '').toLowerCase(),
    ),
  );
  if (sectorMatch) {
    return { tier: 2, supplier: sectorMatch, referencePrice: null };
  }

  // Tier 3: Belum ada supplier cocok
  return { tier: 3, supplier: null, referencePrice: null };
}

function buildRestockRecommendations(db) {
  const waitingPoByProduct = new Map();
  for (const po of db.purchaseOrders) {
    if (po.status === 'waiting' || po.status === 'partial') {
      for (const item of po.items) {
        waitingPoByProduct.set(item.productId, po);
      }
    }
  }

  const recommendations = [];
  const alreadyOrdered = [];

  for (const p of db.products) {
    if (!p.isActive) continue;
    const velocity = Number(p.salesVelocityPerDay || 0);
    const estDaysLeft = velocity > 0 ? Math.max(0, Math.floor(p.stock / velocity)) : null;
    const isCritical = p.stock === 0 || p.stock <= p.minStock || (estDaysLeft !== null && estDaysLeft <= 3);
    if (!isCritical) continue;

    const existingPo = waitingPoByProduct.get(p.id);
    if (existingPo) {
      alreadyOrdered.push({
        productId: p.id,
        productName: p.name,
        category: p.category,
        stock: p.stock,
        sellUnit: p.sellUnit,
        poId: existingPo.id,
        poCode: existingPo.code,
        supplierName: existingPo.supplierName,
        createdAt: existingPo.createdAt,
        status: existingPo.status,
      });
      continue;
    }

    const match = matchSupplier3Tier(db, p);
    const unitsPerPurchase = p.unitsPerPurchase || 1;
    const targetUnits = Math.max(p.minStock * 2 - p.stock, Math.ceil(velocity * 5));
    const suggestedPurchaseQty = Math.max(1, Math.ceil(targetUnits / unitsPerPurchase));
    const pricePerPurchase = match.referencePrice
      ? match.referencePrice.pricePerPurchaseUnit
      : null;

    recommendations.push({
      productId: p.id,
      sku: p.sku,
      productName: p.name,
      variant: p.variant,
      category: p.category,
      stock: p.stock,
      minStock: p.minStock,
      sellUnit: p.sellUnit,
      purchaseUnit: p.purchaseUnit || p.sellUnit,
      unitsPerPurchase,
      salesVelocityPerDay: velocity,
      estDaysLeft: estDaysLeft ?? 0,
      suggestedPurchaseQty,
      matchTier: match.tier,
      noSupplier: match.tier === 3,
      supplier: match.supplier
        ? {
            id: match.supplier.id,
            name: match.supplier.name,
            phone: match.supplier.phone,
            specialtyCategories: match.supplier.specialtyCategories,
          }
        : null,
      referencePrice: match.referencePrice,
      estimatedSubtotal: pricePerPurchase ? pricePerPurchase * suggestedPurchaseQty : null,
    });
  }

  return { recommendations, alreadyOrdered };
}

function buildProactiveNotifications(db) {
  const now = Date.now();
  const activeSnoozes = (db.snoozedNotifications || []).filter((s) => new Date(s.until).getTime() > now);
  const isSnoozed = (type, entityId) =>
    activeSnoozes.some((s) => s.type === type && s.entityId === entityId);

  const { recommendations, alreadyOrdered } = buildRestockRecommendations(db);
  const alerts = [];

  for (const rec of recommendations) {
    if (isSnoozed('low_stock', rec.productId)) continue;
    alerts.push({
      id: `notif-stock-${rec.productId}`,
      type: 'low_stock',
      entityId: rec.productId,
      severity: rec.stock === 0 ? 'high' : 'medium',
      title: rec.productName,
      subtitle:
        rec.stock === 0
          ? `Stok habis · laku ${rec.salesVelocityPerDay}/hari`
          : `Sisa ${rec.stock} ${rec.sellUnit}, laku ${rec.salesVelocityPerDay}/hari. Habis sekitar ${Math.max(1, rec.estDaysLeft)} hari lagi.`,
      actionLabel: 'Urus Restock',
      promptText: `Stok ${rec.productName} menipis, carikan supplier yang sesuai dan buatkan draf pesanan restock`,
    });
  }

  for (const cust of db.customers) {
    if (cust.balance <= 0) continue;
    const ageDays = daysBetween(cust.oldestDebtDate);
    if (ageDays <= 7) continue;
    if (isSnoozed('kasbon', cust.id)) continue;
    const remindedToday = cust.lastRemindedAt && isSameWIBDay(cust.lastRemindedAt, 0);
    alerts.push({
      id: `notif-kasbon-${cust.id}`,
      type: 'kasbon',
      entityId: cust.id,
      severity: 'high',
      title: cust.name,
      subtitle: `Lewat ${ageDays} hari`,
      amount: cust.balance,
      hasPhone: Boolean(cust.phone),
      remindedToday,
      actionLabel: 'Tagih WA',
      promptText: `Buatkan draf pesan WhatsApp penagihan kasbon yang sopan untuk ${cust.name}`,
    });
  }

  const infoCards = alreadyOrdered.map((ord) => ({
    id: `info-po-${ord.poId}-${ord.productId}`,
    type: 'po_waiting',
    entityId: ord.poId,
    title: ord.productName,
    subtitle: `Pesanan Sedang Diproses · ${ord.supplierName}`,
    createdAt: ord.createdAt,
  }));

  return {
    alerts,
    infoCards,
    badgeCount: alerts.length,
  };
}

function validatePinInDb(db, pin) {
  const expectedPin = db.store?.pin || '123456';
  return String(pin || '').trim() === String(expectedPin);
}

const REPORT_PERIOD_ALIASES = {
  today: 'today',
  yesterday: 'yesterday',
  '7d': 'week',
  week: 'week',
  '30d': 'month',
  month: 'month',
};

export function detectPeriod(text) {
  const lower = String(text || '').toLowerCase();
  if (/\b(7\s*hari|tujuh\s*hari|seminggu|minggu\s*ini|pekan\s*ini)\b/.test(lower)) {
    return '7d';
  }
  if (/\b(30\s*hari|tiga\s*puluh\s*hari|sebulan|bulan\s*ini)\b/.test(lower)) {
    return '30d';
  }
  return 'today';
}

function getPeriodLabel(period) {
  const canonical = REPORT_PERIOD_ALIASES[period] || 'today';
  if (canonical === 'week') return '7 hari terakhir';
  if (canonical === 'month') return '30 hari terakhir';
  if (canonical === 'yesterday') return 'kemarin';
  return 'hari ini';
}

function computeReportSummary(db, rawPeriod = 'today') {
  const canonical = REPORT_PERIOD_ALIASES[rawPeriod] || 'today';
  const series = db.reportSeriesByPeriod[canonical] || db.reportSeriesByPeriod.today;
  const activeKasbon = db.customers.reduce((sum, c) => sum + c.balance, 0);

  const todayValidTrx = db.transactions.filter(
    (t) => t.status !== 'cancelled' && isSameWIBDay(t.createdAt, 0),
  );
  const kasbonPaidToday = todayValidTrx
    .filter((t) => t.type === 'kasbon_payment')
    .reduce((sum, t) => sum + Number(t.totalAmount || 0), 0);

  if (canonical === 'today') {
    const dash = computeDashboardMetrics(db);
    return {
      period: rawPeriod,
      omzet: dash.omzetToday,
      hpp: dash.hppToday,
      profit: dash.profitToday,
      marginPercent: dash.marginPercent,
      transactionCount: dash.transactionCountToday,
      kasbonPaid: kasbonPaidToday,
      totalKasbonUnpaid: activeKasbon,
      series,
    };
  }

  const maxDays = canonical === 'week' ? 7 : canonical === 'month' ? 30 : 1;
  const periodValidTrx = db.transactions.filter(
    (t) => t.status !== 'cancelled' && daysBetween(t.createdAt) <= maxDays,
  );
  const livePeriodKasbonPaid = periodValidTrx
    .filter((t) => t.type === 'kasbon_payment')
    .reduce((sum, t) => sum + Number(t.totalAmount || 0), 0);

  const omzet = series.reduce((sum, pt) => sum + pt.omzet, 0);
  const hpp = series.reduce((sum, pt) => sum + pt.hpp, 0);
  const profit = series.reduce((sum, pt) => sum + pt.untung, 0);
  const baseTxCount = canonical === 'week' ? 118 : canonical === 'month' ? 472 : 18;
  const baseKasbonPaid = canonical === 'week' ? 140000 : canonical === 'month' ? 560000 : 25000;

  return {
    period: rawPeriod,
    omzet,
    hpp,
    profit,
    marginPercent: omzet > 0 ? (profit / omzet) * 100 : 0,
    transactionCount: baseTxCount + periodValidTrx.length,
    kasbonPaid: baseKasbonPaid + livePeriodKasbonPaid,
    totalKasbonUnpaid: activeKasbon,
    series,
  };
}

function computeReportProducts(db, rawPeriod = 'today') {
  const canonical = REPORT_PERIOD_ALIASES[rawPeriod] || 'today';
  const multiplier =
    canonical === 'today' ? 1 : canonical === 'yesterday' ? 1.1 : canonical === 'week' ? 7 : 30;

  const active = db.products.filter((p) => p.isActive);
  const topSelling = active
    .filter((p) => p.salesVelocityPerDay > 0)
    .map((p) => {
      const unitsSold = Math.max(1, Math.round(p.salesVelocityPerDay * multiplier));
      const revenueContribution = unitsSold * p.sellPrice;
      const profitContribution = unitsSold * (p.sellPrice - p.costPrice);
      return {
        productId: p.id,
        name: p.name,
        sellUnit: p.sellUnit,
        unitsSold,
        revenueContribution,
        profitContribution,
      };
    })
    .sort((a, b) => b.revenueContribution - a.revenueContribution)
    .slice(0, 5);

  const deadStock = active
    .filter((p) => (p.sold14Days || 0) <= 2)
    .map((p) => ({
      productId: p.id,
      name: p.name,
      stock: p.stock,
      sellUnit: p.sellUnit,
      sold14Days: p.sold14Days || 0,
      tiedCapital: p.stock * p.costPrice,
    }));

  const agentNote =
    deadStock.length > 0
      ? `${deadStock[0].name} tidak laku selama 14 hari terakhir dengan sisa ${deadStock[0].stock} ${deadStock[0].sellUnit}. Pertimbangkan untuk menghentikan pembelian ulang dan alihkan modal ke ${topSelling[0]?.name || 'produk terlaris'}.`
      : 'Seluruh produk bergerak aktif dalam 14 hari terakhir. Pertahankan stok produk terlaris agar tidak kehabisan.';

  return { topSelling, deadStock, agentNote };
}

const INDONESIAN_NUMBER_WORDS = {
  satu: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
};

function parseSaleQuantity(lower) {
  const qtyFromVerb = lower.match(/(?:laku|terjual|beli|jual|ambil|tambah)\s+(\d+)/);
  if (qtyFromVerb) return Math.max(1, Number(qtyFromVerb[1]));

  const qtyFromEnd = lower.match(
    /\b(\d+)\s*(?:pcs|botol|bungkus|dus|pouch|kg|pasang|renceng|slop|biji)?$/,
  );
  if (qtyFromEnd) return Math.max(1, Number(qtyFromEnd[1]));

  for (const [word, num] of Object.entries(INDONESIAN_NUMBER_WORDS)) {
    if (new RegExp(`\\b${word}\\b`).test(lower)) {
      return num;
    }
  }
  return 1;
}

function matchProductsFromText(products, lower, parsedQty) {
  const activeProducts = products.filter((p) => p.isActive);
  const exactMatches = [];
  const aliasMatches = [];
  const tokenMatches = [];

  for (const p of activeProducts) {
    const nameLower = p.name.toLowerCase();
    const aliases = (p.alias || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    if (lower.includes(nameLower)) {
      exactMatches.push(p);
      continue;
    }
    if (aliases.some((al) => al.length >= 4 && lower.includes(al))) {
      aliasMatches.push(p);
      continue;
    }
    const firstWord = nameLower.split(' ')[0];
    if (firstWord.length >= 4 && new RegExp(`\\b${firstWord}\\b`).test(lower)) {
      tokenMatches.push(p);
    }
  }

  const chosen =
    exactMatches.length > 0
      ? exactMatches
      : aliasMatches.length > 0
        ? aliasMatches
        : tokenMatches;

  return chosen.slice(0, 3).map((p, idx) => {
    const qty = idx === 0 ? parsedQty : 1;
    return {
      productId: p.id,
      productName: p.name,
      qty,
      sellUnit: p.sellUnit,
      costPrice: p.costPrice,
      sellPrice: p.sellPrice,
      subtotal: p.sellPrice * qty,
    };
  });
}

function generateMockAgentResponse(db, rawText) {
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();
  const period = detectPeriod(lower);
  const periodLabel = getPeriodLabel(period);

  const isQuestionLike = /\b(berapa|apa|siapa|cek|lihat|info|tampilkan|laporan|rekap)\b/.test(
    lower,
  );
  const isTopProductIntent =
    /\b(terlaris|paling\s+laku|best\s*seller|paling\s+laris|sering\s+dibeli|top\s+produk|produk\s+laris|barang\s+laris)\b/.test(
      lower,
    );
  const hasStrongReportWord =
    /\b(omset|omzet|pendapatan|untung|laba|pemasukan|laporan|rekap)\b/.test(lower);
  const hasSalesReportPhrase =
    /\bpenjualan\b/.test(lower) && !/\b(catat|masukkan|input)\s+penjualan\b/.test(lower);
  const isReportIntent = hasStrongReportWord || hasSalesReportPhrase;

  // 1. Intent Produk Terlaris & Laporan Omzet/Laba (Read-Only, tanpa HITL)
  if (isTopProductIntent || isReportIntent) {
    const summary = isReportIntent ? computeReportSummary(db, period) : null;
    const productsReport = isTopProductIntent ? computeReportProducts(db, period) : null;
    const topItems = productsReport?.topSelling || [];
    const topText = topItems
      .slice(0, 3)
      .map((item, idx) => `${idx + 1}. ${item.name} (${item.unitsSold} ${item.sellUnit})`)
      .join(', ');

    if (isTopProductIntent && isReportIntent) {
      const omzetSentence = `Omzet ${periodLabel} Rp ${summary.omzet.toLocaleString('id-ID')} dari ${summary.transactionCount} transaksi, dengan estimasi laba Rp ${summary.profit.toLocaleString('id-ID')}.`;
      const topSentence =
        topItems.length > 0
          ? `Produk terlaris ${periodLabel}: ${topText}.`
          : `Belum ada data produk terlaris untuk ${periodLabel}.`;
      return {
        reply: `${omzetSentence} ${topSentence}`,
        readOnlyData: {
          type: 'sales_and_top_products',
          period,
          summary,
          topSelling: topItems,
        },
        pendingApprovals: [],
      };
    }

    if (isTopProductIntent) {
      const reply =
        topItems.length > 0
          ? `Produk terlaris ${periodLabel}: ${topText}.`
          : `Belum ada data produk terlaris untuk ${periodLabel}.`;
      return {
        reply,
        readOnlyData: {
          type: 'top_products',
          period,
          topSelling: topItems,
        },
        pendingApprovals: [],
      };
    }

    return {
      reply: `Omzet ${periodLabel} Rp ${summary.omzet.toLocaleString('id-ID')} dari ${summary.transactionCount} transaksi, dengan estimasi laba Rp ${summary.profit.toLocaleString('id-ID')}.`,
      readOnlyData: {
        type: 'sales_report',
        period,
        summary,
      },
      pendingApprovals: [],
    };
  }

  // 2. Cek stok produk atau daftar stok menipis (Read-Only)
  if (
    lower.includes('stok') &&
    (isQuestionLike || lower.includes('sisa') || lower.includes('tinggal')) &&
    !lower.includes('urus') &&
    !lower.includes('pesan') &&
    !lower.includes('restock')
  ) {
    if (lower.includes('menipis') || lower.includes('habis') || lower.includes('kurang')) {
      const { recommendations } = buildRestockRecommendations(db);
      if (recommendations.length === 0) {
        return {
          reply: 'Semua stok produk saat ini dalam kondisi aman.',
          readOnlyData: { type: 'low_stock', items: [] },
          pendingApprovals: [],
        };
      }
      const preview = recommendations
        .slice(0, 4)
        .map((r) => `${r.productName} (sisa ${r.stock} ${r.sellUnit})`)
        .join(', ');
      return {
        reply: `Ada ${recommendations.length} produk yang perlu restock: ${preview}. Tekan Buat pesanan restock jika ingin menyusun pesanan ke supplier.`,
        readOnlyData: { type: 'low_stock', items: recommendations },
        pendingApprovals: [],
      };
    }

    const matched = db.products.find(
      (p) =>
        p.isActive &&
        (lower.includes(p.name.toLowerCase()) ||
          (p.alias || '')
            .split(',')
            .some((al) => al.trim() && lower.includes(al.trim().toLowerCase()))),
    );
    if (matched) {
      return {
        reply: `Stok ${matched.name} saat ini tinggal ${matched.stock} ${matched.sellUnit} (batas aman ${matched.minStock}, laku sekitar ${matched.salesVelocityPerDay}/hari).`,
        pendingApprovals: [],
      };
    }
  }

  // 2b. Cek kasbon jatuh tempo / ringkasan kasbon (Read-Only)
  if (
    lower.includes('kasbon') &&
    (isQuestionLike || lower.includes('jatuh tempo')) &&
    !/\bcatat\b/.test(lower)
  ) {
    const overdue = db.customers
      .filter((c) => c.balance > 0 && daysBetween(c.oldestDebtDate) > 7)
      .map((c) => ({
        customerId: c.id,
        name: c.name,
        balance: c.balance,
        ageDays: daysBetween(c.oldestDebtDate),
        hasPhone: Boolean(c.phone),
      }));
    const totalOverdue = overdue.reduce((sum, c) => sum + c.balance, 0);
    if (overdue.length === 0) {
      return {
        reply: 'Tidak ada kasbon yang lewat jatuh tempo 7 hari.',
        readOnlyData: { type: 'kasbon_overdue', items: [], total: 0 },
        pendingApprovals: [],
      };
    }
    const summaryList = overdue
      .map((c) => `${c.name} Rp ${c.balance.toLocaleString('id-ID')} (${c.ageDays} hari)`)
      .join(', ');
    return {
      reply: `Ada ${overdue.length} pelanggan lewat 7 hari dengan total Rp ${totalOverdue.toLocaleString('id-ID')}: ${summaryList}.`,
      readOnlyData: { type: 'kasbon_overdue', items: overdue, total: totalOverdue },
      pendingApprovals: [],
    };
  }

  // 3. Restock / Pesan Supplier (HITL Risiko Tinggi + PIN)
  if (
    lower.includes('restock') ||
    lower.includes('pesan') ||
    lower.includes('urus') ||
    (lower.includes('habis') && !isQuestionLike)
  ) {
    const { recommendations } = buildRestockRecommendations(db);
    const filtered = recommendations.filter((r) => !r.noSupplier);
    const target =
      filtered.find((r) => lower.includes(r.productName.toLowerCase().split(' ')[0])) ||
      filtered[0];

    if (!target) {
      return {
        reply: 'Semua stok produk yang punya supplier masih aman atau sedang dalam pesanan.',
        pendingApprovals: [],
      };
    }

    const totalEst = target.estimatedSubtotal || target.suggestedPurchaseQty * 45000;
    const draftMsg = `Halo ${target.supplier.name}, saya dari ${db.store.name} mau pesan:\n- ${target.productName}: ${target.suggestedPurchaseQty} ${target.purchaseUnit} (${target.suggestedPurchaseQty * target.unitsPerPurchase} ${target.sellUnit})\nMohon info total harga dan jadwal kirimnya ya. Terima kasih.`;
    const card = {
      toolCallId: uid('tc-po'),
      toolName: 'draftPurchaseOrder',
      riskLevel: 'high',
      status: 'pending',
      title: `Kirim pesanan WA ke ${target.supplier.name}`,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      reasoning: `${target.productName} laku ${target.salesVelocityPerDay}/hari, sisa ${target.stock} ${target.sellUnit}. ${target.supplier.name} adalah supplier khusus sektor ${target.category}.`,
      args: {
        supplierId: target.supplier.id,
        supplierName: target.supplier.name,
        supplierPhone: target.supplier.phone,
        waMessage: draftMsg,
        estimatedTotal: totalEst,
        items: [
          {
            productId: target.productId,
            productName: target.productName,
            qtyOrdered: target.suggestedPurchaseQty,
            purchaseUnit: target.purchaseUnit,
            sellUnit: target.sellUnit,
            unitsPerPurchase: target.unitsPerPurchase,
            unitPriceEstimate:
              target.referencePrice?.pricePerPurchaseUnit ||
              Math.round(totalEst / target.suggestedPurchaseQty),
          },
        ],
      },
    };
    db.pendingApprovals.push(card);
    return {
      reply: `Saya siapkan draf pesanan ${target.productName} (${target.suggestedPurchaseQty} ${target.purchaseUnit}) ke ${target.supplier.name}. Cek drafnya lalu masukkan PIN untuk kirim.`,
      pendingApprovals: [card],
    };
  }

  // 4. Penagihan Kasbon WA (HITL Risiko Tinggi + PIN)
  if (lower.includes('tagih')) {
    const targetCustomer =
      db.customers.find((c) => lower.includes(c.name.toLowerCase())) ||
      db.customers.find((c) => c.balance > 0 && c.phone);

    if (!targetCustomer) {
      return {
        reply: 'Tidak ada pelanggan kasbon aktif yang memiliki nomor WhatsApp.',
        pendingApprovals: [],
      };
    }

    const ageDays = daysBetween(targetCustomer.oldestDebtDate);
    const draftMsg = `Assalamualaikum ${targetCustomer.name}, izin mengingatkan catatan kasbon di ${db.store.name} sebesar Rp ${targetCustomer.balance.toLocaleString('id-ID')}. Jika sudah sempat bisa mampir ya. Terima kasih banyak.`;
    const card = {
      toolCallId: uid('tc-wa'),
      toolName: 'sendKasbonReminders',
      riskLevel: 'high',
      status: 'pending',
      title: `Tagih kasbon WA ke ${targetCustomer.name}`,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      reasoning: `Kasbon ${targetCustomer.name} sebesar Rp ${targetCustomer.balance.toLocaleString('id-ID')} sudah berjalan ${ageDays} hari.`,
      args: {
        customerId: targetCustomer.id,
        customerName: targetCustomer.name,
        customerPhone: targetCustomer.phone,
        amount: targetCustomer.balance,
        waMessage: draftMsg,
      },
    };
    db.pendingApprovals.push(card);
    return {
      reply: `Draf pesan penagihan untuk ${targetCustomer.name} sudah siap. Periksa pesannya lalu masukkan PIN untuk mengirim.`,
      pendingApprovals: [card],
    };
  }

  // 5. Koreksi / Batal Transaksi (HITL Risiko Sedang)
  if (lower.includes('koreksi') || lower.includes('batal') || lower.includes('salah')) {
    const trxByCode = db.transactions.find(
      (t) => t.status !== 'cancelled' && t.items.length > 0 && lower.includes(t.code.toLowerCase()),
    );
    const lastTrx =
      trxByCode || db.transactions.find((t) => t.status !== 'cancelled' && t.items.length > 0);
    if (lastTrx) {
      const firstItem = lastTrx.items[0];
      const newQty = Math.max(1, firstItem.qty - 1);
      const diffQty = newQty - firstItem.qty;
      const diffOmzet = diffQty * firstItem.sellPrice;
      const card = {
        toolCallId: uid('tc-corr'),
        toolName: 'prepareTransactionCorrection',
        riskLevel: 'medium',
        status: 'pending',
        title: `Koreksi transaksi ${lastTrx.code}`,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        reasoning: 'Menyesuaikan jumlah item pada transaksi terakhir dan menghitung ulang stok serta omzet.',
        args: {
          transactionId: lastTrx.id,
          transactionCode: lastTrx.code,
          reason: text,
          changes: [
            {
              productId: firstItem.productId,
              productName: firstItem.productName,
              beforeQty: firstItem.qty,
              afterQty: newQty,
              sellUnit: firstItem.sellUnit,
            },
          ],
          impacts: [
            `Stok ${firstItem.productName} ${diffQty < 0 ? `+${Math.abs(diffQty)}` : `−${diffQty}`}`,
            `Omzet ${diffOmzet < 0 ? `−Rp ${Math.abs(diffOmzet).toLocaleString('id-ID')}` : `+Rp ${diffOmzet.toLocaleString('id-ID')}`}`,
          ],
        },
      };
      db.pendingApprovals.push(card);
      return {
        reply: `Ini pratinjau koreksi untuk ${lastTrx.code}. Periksa dampaknya lalu tekan Konfirmasi Perubahan.`,
        pendingApprovals: [card],
      };
    }
  }

  // 6. Pelunasan Kasbon (HITL Risiko Rendah)
  if (
    lower.includes('bayar') &&
    (lower.includes('utang') ||
      lower.includes('kasbon') ||
      db.customers.some((c) => lower.includes(c.name.toLowerCase())))
  ) {
    const cust =
      db.customers.find((c) => lower.includes(c.name.toLowerCase())) ||
      db.customers.find((c) => c.balance > 0);
    if (cust) {
      const numMatch = text.match(/(\d[\d.]*)/);
      let amount = numMatch ? Number(numMatch[1].replace(/\./g, '')) : Math.min(10000, cust.balance);
      if (amount < 1000 && lower.includes('ribu')) amount *= 1000;
      amount = Math.min(Math.max(amount, 1000), cust.balance || amount);

      const card = {
        toolCallId: uid('tc-pay'),
        toolName: 'recordKasbonPayment',
        riskLevel: 'low',
        status: 'pending',
        title: `Catat pembayaran kasbon ${cust.name}`,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        reasoning: `Mengurangi sisa kasbon ${cust.name} dari Rp ${cust.balance.toLocaleString('id-ID')} menjadi Rp ${Math.max(0, cust.balance - amount).toLocaleString('id-ID')}.`,
        args: {
          customerId: cust.id,
          customerName: cust.name,
          amount,
          beforeBalance: cust.balance,
          afterBalance: Math.max(0, cust.balance - amount),
        },
      };
      db.pendingApprovals.push(card);
      return {
        reply: `Oke, ${cust.name} bayar Rp ${amount.toLocaleString('id-ID')}. Sisa kasbon jadi Rp ${Math.max(0, cust.balance - amount).toLocaleString('id-ID')}. Simpan?`,
        pendingApprovals: [card],
      };
    }
  }

  // 7. Catat Penjualan / Kasbon Barang (HITL Risiko Rendah, hanya jika cocok produk dan bukan kalimat tanya)
  const isKasbon = /\b(kasbon|utang|ngutang)\b/.test(lower);
  const hasTransactionVerb = /\b(catat|laku|terjual|beli|jual|ambil|tambah)\b/.test(lower);
  const parsedQty = parseSaleQuantity(lower);
  const matchedItems = matchProductsFromText(db.products, lower, parsedQty);

  const canRecordTransaction =
    matchedItems.length > 0 && (!isQuestionLike || hasTransactionVerb || isKasbon);

  if (canRecordTransaction) {
    const totalAmount = matchedItems.reduce((sum, i) => sum + i.subtotal, 0);
    const targetCustomer = isKasbon
      ? db.customers.find((c) => lower.includes(c.name.toLowerCase())) || db.customers[0]
      : null;

    const card = {
      toolCallId: uid(isKasbon ? 'tc-kasbon' : 'tc-sale'),
      toolName: isKasbon ? 'recordKasbon' : 'recordSale',
      riskLevel: 'low',
      status: 'pending',
      title: isKasbon
        ? `Catat kasbon ${targetCustomer?.name || 'Pelanggan'}`
        : 'Catat penjualan tunai',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      reasoning: isKasbon
        ? `Mencatat kasbon barang untuk ${targetCustomer?.name || 'pelanggan'} sebesar Rp ${totalAmount.toLocaleString('id-ID')}.`
        : `Mencatat ${matchedItems.length} item penjualan tunai dengan total Rp ${totalAmount.toLocaleString('id-ID')}.`,
      args: {
        customerId: targetCustomer?.id || null,
        customerName: targetCustomer?.name || null,
        items: matchedItems,
        totalAmount,
      },
    };
    db.pendingApprovals.push(card);

    const itemSummary = matchedItems
      .map((item) => `${item.productName} ${item.qty} ${item.sellUnit}`)
      .join(', ');

    return {
      reply: `Oke, ${matchedItems.length} barang (${itemSummary}). Totalnya Rp ${totalAmount.toLocaleString('id-ID')}. Ucapkan OK atau tekan Simpan.`,
      pendingApprovals: [card],
    };
  }

  // 8. Fallback Jelas (tanpa menebak transaksi sembarangan)
  return {
    reply:
      'Perintah belum dikenali. Coba ucapkan: Catat Aqua 600ml laku 5, Cek omset 7 hari ini, atau Apa produk terlaris hari ini.',
    pendingApprovals: [],
  };
}

// ── 1. AUTH SERVICE ─────────────────────────────────────────────────────
export const authService = {
  async login({ email, password, website_url }) {
    if (!USE_MOCK) {
      const payload = { email, password };
      if (website_url !== undefined) {
        payload.website_url = website_url;
      }
      const { data } = await apiClient.post('/api/auth/login', payload);
      return persistRealAuthSession(data);
    }
    await delay();
    const db = loadMockDb();
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const account = db.registeredUsers.find((u) => u.email.toLowerCase() === normalizedEmail);

    if (!account) {
      const err = new Error('Email atau kata sandi salah.');
      err.status = 401;
      throw err;
    }
    if (account.authProvider === 'google' && !account.password) {
      const err = new Error(
        'Akun ini terdaftar lewat Google, silakan gunakan tombol Masuk dengan Google.',
      );
      err.status = 400;
      throw err;
    }
    if (account.password !== password) {
      const err = new Error('Email atau kata sandi salah.');
      err.status = 401;
      throw err;
    }

    const token = `mock-jwt-${account.id}-${Date.now()}`;
    const user = {
      id: account.id,
      name: account.name,
      email: account.email,
      role: account.role,
      storeId: db.store.id,
      storeName: account.storeName || db.store.name,
      isDemo: false,
      needsOnboarding: !account.isOnboardingComplete,
      hasPassword: Boolean(account.password),
      authProvider: account.authProvider,
    };
    db.store = {
      ...db.store,
      name: user.storeName,
      ownerName: user.name,
      email: user.email,
      role: 'owner',
      isDemo: false,
      pin: account.pin || db.store.pin,
      hasPassword: Boolean(account.password),
    };
    db.user = user;
    saveMockDb(db);
    setStoredToken(token);
    setStoredSession({ token, user, store: db.store });
    return { token, user, store: db.store };
  },

  async register({ ownerName, storeName, email, password, pin, website_url }) {
    if (!USE_MOCK) {
      const payload = { email, password };
      if (ownerName?.trim()) payload.ownerName = ownerName.trim();
      if (storeName?.trim()) payload.storeName = storeName.trim();
      if (pin?.trim()) payload.pin = pin.trim();
      if (website_url !== undefined) payload.website_url = website_url;

      const { data } = await apiClient.post('/api/auth/register', payload);
      return data?.token && data?.user ? persistRealAuthSession(data) : data;
    }
    await delay();
    const db = loadMockDb();
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (db.registeredUsers.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      const err = new Error('Email sudah terdaftar. Silakan masuk atau gunakan email lain.');
      err.status = 409;
      throw err;
    }

    const hasStoreProfile = Boolean(storeName?.trim() && pin?.trim());
    if (hasStoreProfile && !/^\d{6}$/.test(String(pin || ''))) {
      const err = new Error('PIN keamanan harus terdiri dari tepat 6 digit angka.');
      err.status = 400;
      throw err;
    }

    const fallbackName = normalizedEmail.split('@')[0]?.replace(/[._-]+/g, ' ').trim() || 'Pemilik Warung';
    const resolvedName = ownerName?.trim() || fallbackName;
    const needsStoreSetup = !hasStoreProfile;

    const newAccount = {
      id: uid('user'),
      name: resolvedName,
      storeName: hasStoreProfile ? storeName.trim() : '',
      email: normalizedEmail,
      password,
      pin: hasStoreProfile ? String(pin) : '',
      role: 'owner',
      authProvider: 'email',
      isOnboardingComplete: !needsStoreSetup,
    };
    db.registeredUsers.push(newAccount);

    const token = `mock-jwt-${newAccount.id}-${Date.now()}`;
    const user = {
      id: newAccount.id,
      name: newAccount.name,
      email: newAccount.email,
      role: 'owner',
      storeId: needsStoreSetup ? null : uid('store'),
      storeName: newAccount.storeName,
      isDemo: false,
      needsStoreSetup,
      needsOnboarding: needsStoreSetup,
      hasPassword: true,
      authProvider: 'email',
    };

    let nextStore = null;
    if (!needsStoreSetup) {
      db.store = {
        ...db.store,
        id: user.storeId,
        name: user.storeName,
        ownerName: user.name,
        email: user.email,
        role: 'owner',
        isDemo: false,
        pin: String(pin),
        waMode: 'sandbox',
        hasPassword: true,
      };
      nextStore = db.store;
    }

    db.user = user;
    saveMockDb(db);
    setStoredToken(token);
    setStoredSession({ token, user, store: nextStore });
    return {
      token,
      user,
      store: nextStore,
      needsStoreSetup,
      needsOnboarding: needsStoreSetup,
    };
  },

  async loginWithGoogle({ idToken = 'mock-google-token', email, name, scenario = 'new_user' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/auth/google', { idToken });
      return persistRealAuthSession(data);
    }
    await delay(280);
    const db = loadMockDb();
    const googleEmail = (email || (scenario === 'new_user' ? 'sari.warung@gmail.com' : 'budi@warungberkah.id')).toLowerCase();
    const googleName = name || (scenario === 'new_user' ? 'Ibu Sari Wulandari' : 'Pak Budi Santoso');

    const existing = db.registeredUsers.find((u) => u.email.toLowerCase() === googleEmail);

    if (existing) {
      const authStatus = existing.authProvider === 'email' ? 'linked' : 'existing_google';
      existing.authProvider = existing.authProvider === 'email' ? 'linked' : 'google';
      const needsStoreSetup =
        !existing.isOnboardingComplete || !String(existing.storeName || '').trim();
      const token = `mock-jwt-google-${existing.id}-${Date.now()}`;
      const user = {
        id: existing.id,
        name: existing.name,
        email: existing.email,
        role: 'owner',
        storeId: needsStoreSetup ? null : db.store.id,
        storeName: needsStoreSetup ? '' : existing.storeName || db.store.name,
        isDemo: false,
        needsStoreSetup,
        needsOnboarding: needsStoreSetup,
        hasPassword: Boolean(existing.password),
        authProvider: existing.authProvider,
      };
      db.user = user;
      let nextStore = null;
      if (!needsStoreSetup) {
        db.store = {
          ...db.store,
          name: user.storeName,
          ownerName: user.name,
          email: user.email,
          role: 'owner',
          isDemo: false,
          hasPassword: Boolean(existing.password),
        };
        nextStore = db.store;
      }
      saveMockDb(db);
      setStoredToken(token);
      setStoredSession({ token, user, store: nextStore });
      return {
        token,
        user,
        store: nextStore,
        needsStoreSetup,
        needsOnboarding: needsStoreSetup,
        authStatus,
      };
    }

    // Skenario 1: User Google baru -> needsStoreSetup: true
    const newGoogleUser = {
      id: uid('user-g'),
      name: googleName,
      storeName: '',
      email: googleEmail,
      password: null,
      pin: '',
      role: 'owner',
      authProvider: 'google',
      isOnboardingComplete: false,
    };
    db.registeredUsers.push(newGoogleUser);

    const token = `mock-jwt-temp-${newGoogleUser.id}-${Date.now()}`;
    const user = {
      id: newGoogleUser.id,
      name: googleName,
      email: googleEmail,
      role: 'owner',
      storeId: null,
      storeName: '',
      isDemo: false,
      needsStoreSetup: true,
      needsOnboarding: true,
      hasPassword: false,
      authProvider: 'google',
    };
    db.user = user;
    saveMockDb(db);
    setStoredToken(token);
    setStoredSession({ token, user, store: null });
    return {
      token,
      user,
      store: null,
      needsStoreSetup: true,
      needsOnboarding: true,
      authStatus: 'new_google',
    };
  },

  async completeStoreSetup({ storeName, pin }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/auth/complete-onboarding', { storeName, pin });
      return persistRealAuthSession(data);
    }
    await delay();
    if (!storeName?.trim()) {
      const err = new Error('Nama toko wajib diisi.');
      err.status = 400;
      throw err;
    }
    if (!/^\d{6}$/.test(String(pin || ''))) {
      const err = new Error('PIN keamanan harus terdiri dari 6 digit angka.');
      err.status = 400;
      throw err;
    }

    const db = loadMockDb();
    const session = getStoredSession();
    const activeUser = session?.user || db.user;
    const account = db.registeredUsers.find((u) => u.id === activeUser?.id);
    if (account) {
      account.storeName = storeName.trim();
      account.pin = String(pin);
      account.isOnboardingComplete = true;
    }

    const store = {
      ...db.store,
      id: uid('store'),
      name: storeName.trim(),
      ownerName: activeUser?.name || 'Pemilik Warung',
      email: activeUser?.email || '',
      role: 'owner',
      isDemo: false,
      pin: String(pin),
      waMode: 'sandbox',
      hasPassword: Boolean(activeUser?.hasPassword),
    };
    const user = {
      ...activeUser,
      storeId: store.id,
      storeName: store.name,
      needsStoreSetup: false,
      needsOnboarding: false,
      isDemo: false,
    };
    const token = `mock-jwt-full-${user.id}-${Date.now()}`;
    db.store = store;
    db.user = user;
    saveMockDb(db);
    setStoredToken(token);
    setStoredSession({ token, user, store });
    return {
      token,
      user,
      store,
      needsStoreSetup: false,
      needsOnboarding: false,
    };
  },

  async completeOnboarding(payload) {
    return this.completeStoreSetup(payload);
  },

  async loginDemo() {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/auth/demo');
      return persistRealAuthSession(data);
    }
    await delay(320);
    const db = resetDemoData();
    const token = `mock-jwt-demo-${Date.now()}`;
    setStoredToken(token);
    setStoredSession({ token, user: db.user, store: db.store });
    return { token, user: db.user, store: db.store };
  },

  async getMe() {
    const token = getStoredToken();
    if (!USE_MOCK) {
      if (!token) {
        const err = new Error('Sesi tidak ditemukan.');
        err.status = 401;
        err.code = 'UNAUTHORIZED';
        throw err;
      }
      const { data } = await apiClient.get('/api/auth/me');
      return persistRealAuthSession(data);
    }
    await delay(120);
    const session = getStoredSession();
    if (!token || !session?.user) {
      const err = new Error('Sesi tidak ditemukan.');
      err.status = 401;
      throw err;
    }
    const db = loadMockDb();
    const needsStoreSetup = resolveNeedsStoreSetup(session, session.user);
    return {
      user: {
        ...session.user,
        needsStoreSetup,
        needsOnboarding: needsStoreSetup,
      },
      store: needsStoreSetup ? null : db.store,
      needsStoreSetup,
      needsOnboarding: needsStoreSetup,
    };
  },

  async verifyPin(pin) {
    if (!USE_MOCK) {
      // Backend memvalidasi PIN langsung via middleware requirePin pada setiap endpoint aksi
      // (DELETE/POST/PATCH) agar tidak memicu request 404 ke /api/auth/verify-pin.
      return { valid: true, delegatedToAction: true };
    }
    await delay(200);
    const db = loadMockDb();
    const valid = validatePinInDb(db, pin);
    if (!valid) {
      const err = new Error('PIN salah.');
      err.status = 403;
      throw err;
    }
    return { valid: true };
  },

  async forgotPassword({ email }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/auth/forgot-password', { email });
      return data;
    }
    await delay();
    return {
      ok: true,
      message: 'Jika email terdaftar, tautan reset telah dikirim.',
    };
  },

  async resetPassword({ token, newPassword }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/auth/reset-password', { token, newPassword });
      return data;
    }
    await delay();
    if (!newPassword || newPassword.length < 8) {
      const err = new Error('Kata sandi minimal 8 karakter.');
      err.status = 400;
      throw err;
    }
    return { ok: true, message: 'Kata sandi berhasil diubah, silakan masuk.' };
  },

  async logout() {
    if (!USE_MOCK) {
      // Backend menggunakan JWT stateless tanpa endpoint /api/auth/logout; bersihkan sesi lokal.
      setStoredToken('');
      setStoredSession(null);
      return { ok: true };
    }
    await delay(150);
    setStoredToken('');
    setStoredSession(null);
    return { ok: true };
  },
};

function loadClientSnoozes() {
  try {
    const raw = localStorage.getItem(SNOOZE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter((s) => s?.until && new Date(s.until).getTime() > now);
  } catch {
    return [];
  }
}

function saveClientSnooze({ type, entityId }) {
  try {
    const active = loadClientSnoozes().filter(
      (s) => !(s.type === type && s.entityId === entityId),
    );
    active.push({
      type,
      entityId,
      until: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    });
    localStorage.setItem(SNOOZE_STORAGE_KEY, JSON.stringify(active));
  } catch {
    // Ignore storage quota errors
  }
}

function groupOpnameRowsIntoSessions(rows = []) {
  const sorted = [...rows].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const sessions = [];
  for (const row of sorted) {
    const rowTime = new Date(row.createdAt).getTime();
    const lastSession = sessions[sessions.length - 1];
    const lastTime = lastSession ? new Date(lastSession.submittedAt).getTime() : 0;
    const isSameBatch =
      lastSession &&
      lastSession.source === row.source &&
      Math.abs(lastTime - rowTime) <= 5000;

    const diff = Number(row.diff ?? row.difference ?? 0);
    if (isSameBatch) {
      lastSession.items.push(row);
      lastSession.totalDiff += diff;
      if (diff !== 0) lastSession.discrepancyCount += 1;
      lastSession.category =
        lastSession.items.length === 1
          ? lastSession.items[0].productName || 'Opname Fisik'
          : `${lastSession.items.length} produk diperiksa`;
    } else {
      sessions.push({
        id: row.id,
        category: row.productName || 'Opname Fisik',
        source: row.source || 'manual',
        startedAt: row.createdAt,
        submittedAt: row.createdAt,
        discrepancyCount: diff !== 0 ? 1 : 0,
        totalDiff: diff,
        items: [row],
      });
    }
  }
  return sessions;
}

function normalizeReportPeriodParam(period = 'today') {
  const key = String(period || 'today').trim().toLowerCase();
  if (key === 'week') return '7d';
  if (key === 'month') return '30d';
  if (key === 'yesterday' || key === '7d' || key === '30d') return key;
  return 'today';
}

// ── 2. DASHBOARD & NOTIFICATIONS SERVICE ────────────────────────────────
export const dashboardService = {
  async getSummary() {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/dashboard/summary');
      const snoozes = loadClientSnoozes();
      const rawAlerts = Array.isArray(data?.alerts) ? data.alerts : [];
      const alerts = rawAlerts.filter(
        (a) => !snoozes.some((s) => s.type === a.type && s.entityId === a.entityId),
      );
      return {
        ...data,
        alerts,
      };
    }
    await delay();
    const db = loadMockDb();
    return computeDashboardMetrics(db);
  },

  async getRecentTransactions(limit = 5) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/dashboard/summary');
      const list = Array.isArray(data?.recentTransactions) ? data.recentTransactions : [];
      return list.slice(0, limit);
    }
    await delay();
    const db = loadMockDb();
    return db.transactions
      .filter((t) => isSameWIBDay(t.createdAt, 0))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, limit);
  },

  async getProactiveNotifications() {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/dashboard/summary');
      const snoozes = loadClientSnoozes();
      const rawAlerts = Array.isArray(data?.alerts) ? data.alerts : [];
      const alerts = rawAlerts.filter(
        (a) => !snoozes.some((s) => s.type === a.type && s.entityId === a.entityId),
      );
      return {
        alerts,
        infoCards: [],
        badgeCount: alerts.length,
        badges: data?.badges || null,
      };
    }
    await delay();
    const db = loadMockDb();
    return buildProactiveNotifications(db);
  },

  async snoozeNotification({ type, entityId }) {
    if (!USE_MOCK) {
      saveClientSnooze({ type, entityId });
      return { ok: true };
    }
    await delay(180);
    const db = loadMockDb();
    db.snoozedNotifications = (db.snoozedNotifications || []).filter(
      (s) => !(s.type === type && s.entityId === entityId),
    );
    db.snoozedNotifications.push({
      type,
      entityId,
      until: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    });
    saveMockDb(db);
    return { ok: true };
  },

  async resetDemo({ pin = '' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/demo/reset', pin ? { pin } : {});
      return data;
    }
    await delay(300);
    const db = loadMockDb();
    if (pin && !validatePinInDb(db, pin)) {
      const err = new Error('PIN salah.');
      err.status = 403;
      throw err;
    }
    const fresh = resetDemoData();
    const session = getStoredSession();
    if (session) {
      setStoredSession({ ...session, user: fresh.user, store: fresh.store });
    }
    return { ok: true, store: fresh.store };
  },
};

// ── 3. PRODUCT & STOCK OPNAME SERVICE ───────────────────────────────────
export const productService = {
  async list({ search = '', category = 'Semua', stockStatus = 'Semua' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/products', {
        params: { search, category, stockStatus },
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const q = search.trim().toLowerCase();
    const suppliersById = new Map(db.suppliers.map((s) => [s.id, s]));

    return db.products
      .filter((p) => p.isActive)
      .filter((p) => {
        if (category && category !== 'Semua' && p.category !== category) return false;
        if (stockStatus === 'Habis' && p.stock > 0) return false;
        if (stockStatus === 'Menipis' && (p.stock === 0 || p.stock > p.minStock)) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.variant || '').toLowerCase().includes(q) ||
          (p.alias || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q)
        );
      })
      .map((p) => ({
        ...p,
        margin: p.sellPrice - p.costPrice,
        supplierName: p.supplierId ? suppliersById.get(p.supplierId)?.name || null : null,
      }));
  },

  async checkSimilar(query) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/products/similar', {
        params: { q: query },
      });
      return data;
    }
    await delay(180);
    const db = loadMockDb();
    const q = String(query || '').trim();
    if (q.length < 3) return [];
    return db.products
      .filter((p) => p.isActive)
      .map((p) => ({
        product: p,
        similarity: Math.max(
          computeProductSimilarity(q, p.name),
          computeProductSimilarity(q, p.alias),
        ),
      }))
      .filter((r) => r.similarity >= 0.4)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 3)
      .map((r) => ({ ...r.product, similarity: r.similarity }));
  },

  async create(payload) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/products', payload);
      return data;
    }
    await delay();
    const db = loadMockDb();
    const newProduct = {
      id: uid('prod'),
      sku:
        payload.sku ||
        `SKU-${payload.name
          .replace(/[^A-Za-z0-9]/g, '')
          .slice(0, 3)
          .toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      name: payload.name.trim(),
      variant: (payload.variant || '').trim(),
      alias: (payload.alias || '').trim(),
      category: payload.category || 'Lainnya',
      costPrice: Number(payload.costPrice) || 0,
      sellPrice: Number(payload.sellPrice) || 0,
      stock: Math.max(0, Number(payload.stock) || 0),
      minStock: Math.max(0, Number(payload.minStock) || 5),
      sellUnit: payload.sellUnit || 'pcs',
      purchaseUnit: payload.purchaseUnit || 'dus',
      unitsPerPurchase: Math.max(1, Number(payload.unitsPerPurchase) || 1),
      supplierId: payload.supplierId || null,
      salesVelocityPerDay: 0,
      sold14Days: 0,
      needsRecount: false,
      isActive: true,
    };
    db.products.unshift(newProduct);
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'low',
      toolName: 'createProduct',
      summary: `Menambahkan produk ${newProduct.name}`,
      inputTranscript: 'Aksi manual dari halaman Produk',
      actionPayload: { name: newProduct.name, stock: newProduct.stock, sellPrice: newProduct.sellPrice },
      relatedEntityType: 'product',
      relatedEntityId: newProduct.id,
    });
    saveMockDb(db);
    return newProduct;
  },

  async update(id, payload) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch(`/api/products/${id}`, payload);
      return data;
    }
    await delay();
    const db = loadMockDb();
    const idx = db.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Produk tidak ditemukan.');

    // Sesuai PRD v2.1: PATCH produk tidak mengubah stock secara langsung
    const { stock: _ignoredStock, ...safeUpdates } = payload;
    const prev = db.products[idx];
    const updated = {
      ...prev,
      ...safeUpdates,
      costPrice:
        safeUpdates.costPrice !== undefined ? Number(safeUpdates.costPrice) : prev.costPrice,
      sellPrice:
        safeUpdates.sellPrice !== undefined ? Number(safeUpdates.sellPrice) : prev.sellPrice,
      minStock: safeUpdates.minStock !== undefined ? Number(safeUpdates.minStock) : prev.minStock,
      unitsPerPurchase:
        safeUpdates.unitsPerPurchase !== undefined
          ? Math.max(1, Number(safeUpdates.unitsPerPurchase))
          : prev.unitsPerPurchase,
    };
    db.products[idx] = updated;
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'low',
      toolName: 'updateProduct',
      summary: `Memperbarui detail produk ${updated.name}`,
      inputTranscript: 'Aksi manual dari halaman Produk',
      actionPayload: { before: { sellPrice: prev.sellPrice }, after: { sellPrice: updated.sellPrice } },
      relatedEntityType: 'product',
      relatedEntityId: updated.id,
    });
    saveMockDb(db);
    return updated;
  },

  async remove(id, { pin }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.delete(`/api/products/${id}`, { data: { pin } });
      return data;
    }
    await delay();
    const db = loadMockDb();
    if (!validatePinInDb(db, pin)) {
      const err = new Error('PIN salah.');
      err.status = 403;
      throw err;
    }
    const hasWaitingPo = db.purchaseOrders.some(
      (po) =>
        (po.status === 'waiting' || po.status === 'partial') &&
        po.items.some((it) => it.productId === id),
    );
    if (hasWaitingPo) {
      const err = new Error(
        'Produk masih ada di pesanan yang menunggu barang. Selesaikan atau batalkan PO terlebih dahulu.',
      );
      err.status = 409;
      throw err;
    }
    const product = db.products.find((p) => p.id === id);
    if (!product) throw new Error('Produk tidak ditemukan.');
    product.isActive = false;
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'high',
      toolName: 'deleteProduct',
      approvalMethod: 'pin',
      summary: `Menghapus produk ${product.name}`,
      inputTranscript: 'Aksi manual dari halaman Produk',
      actionPayload: { productId: id, productName: product.name },
      relatedEntityType: 'product',
      relatedEntityId: id,
    });
    saveMockDb(db);
    return { ok: true };
  },

  async adjustStock(id, { newStock, reason }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post(`/api/products/${id}/adjust-stock`, {
        newStock,
        reason,
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const product = db.products.find((p) => p.id === id);
    if (!product) throw new Error('Produk tidak ditemukan.');
    const beforeStock = product.stock;
    const nextStock = Math.max(0, Number(newStock));
    product.stock = nextStock;
    product.needsRecount = false;
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'medium',
      toolName: 'adjustStock',
      summary: `Koreksi stok ${product.name}: ${beforeStock} → ${nextStock} ${product.sellUnit}`,
      inputTranscript: 'Aksi manual dari halaman Produk',
      actionPayload: { beforeStock, afterStock: nextStock, reason: reason || 'Koreksi manual' },
      relatedEntityType: 'product',
      relatedEntityId: id,
    });
    saveMockDb(db);
    return product;
  },

  async listOpnameSessions() {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/stock-opname');
      return Array.isArray(data) ? groupOpnameRowsIntoSessions(data) : [];
    }
    await delay();
    const db = loadMockDb();
    return db.stockOpnameSessions || [];
  },

  async submitStockOpname({ items = [], source = 'manual' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/stock-opname', { items, source });
      return data;
    }
    const session = await this.startOpname({ category: 'Semua' });
    return this.submitOpname(session.id, { items });
  },

  async startOpname({ category = 'Semua' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/stock-opname/start', { category });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const list = db.products
      .filter((p) => p.isActive && (category === 'Semua' || p.category === category))
      .sort((a, b) => Number(Boolean(b.needsRecount)) - Number(Boolean(a.needsRecount)));

    const session = {
      id: uid('opn'),
      category,
      status: 'in_progress',
      startedAt: new Date().toISOString(),
      submittedAt: null,
      items: list.map((p) => ({
        productId: p.id,
        productName: p.name,
        sellUnit: p.sellUnit,
        snapshotStock: p.stock,
        currentStock: p.stock,
        physicalStock: p.stock,
        needsRecount: Boolean(p.needsRecount),
      })),
    };
    db.stockOpnameSessions.unshift(session);
    saveMockDb(db);
    return session;
  },

  async submitOpname(sessionId, { items = [] }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post(`/api/stock-opname/${sessionId}/submit`, { items });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const session = db.stockOpnameSessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('Sesi stok opname tidak ditemukan.');

    const changedItems = [];
    let totalDiff = 0;

    for (const entry of items) {
      const product = db.products.find((p) => p.id === entry.productId);
      const snap = session.items.find((i) => i.productId === entry.productId);
      if (!product || !snap) continue;
      const diff = Number(entry.physicalStock) - Number(snap.snapshotStock);
      if (diff !== 0) {
        product.stock = Math.max(0, product.stock + diff);
        product.needsRecount = false;
        totalDiff += diff;
        changedItems.push({
          productId: product.id,
          productName: product.name,
          snapshotStock: snap.snapshotStock,
          physicalStock: Number(entry.physicalStock),
          diff,
          reason: entry.reason || 'other',
          recordAsSale: Boolean(entry.recordAsSale),
        });

        // Jika lupa catat penjualan & recordAsSale aktif -> catat sale_cash bersumber opname
        if (diff < 0 && entry.reason === 'forgot_sale' && entry.recordAsSale) {
          const soldQty = Math.abs(diff);
          const subtotal = soldQty * product.sellPrice;
          const totalCost = soldQty * product.costPrice;
          db.transactions.unshift({
            id: uid('trx'),
            code: `TRX-OPN-${Math.floor(100 + Math.random() * 899)}`,
            createdAt: new Date().toISOString(),
            type: 'sale_cash',
            source: 'opname',
            status: 'completed',
            customerId: null,
            customerName: null,
            items: [
              {
                productId: product.id,
                productName: product.name,
                qty: soldQty,
                sellUnit: product.sellUnit,
                costPrice: product.costPrice,
                sellPrice: product.sellPrice,
                subtotal,
              },
            ],
            totalAmount: subtotal,
            totalCost,
            totalProfit: subtotal - totalCost,
            note: `Dicatat dari stok opname ${sessionId}`,
            corrections: [],
          });
        }
      }
    }

    session.status = 'submitted';
    session.submittedAt = new Date().toISOString();
    session.totalChecked = items.length;
    session.discrepancyCount = changedItems.length;
    session.totalDiff = totalDiff;
    session.items = changedItems;

    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'medium',
      toolName: 'applyStockAdjustment',
      approvalMethod: 'screen',
      summary: `Menyelesaikan stok opname ${session.category} (${changedItems.length} item berselisih)`,
      inputTranscript: 'Aksi manual dari halaman Stok Opname',
      actionPayload: { sessionId, changedItems },
      relatedEntityType: 'opname',
      relatedEntityId: sessionId,
    });
    saveMockDb(db);
    return session;
  },
};

// ── 4. SUPPLIER SERVICE ─────────────────────────────────────────────────
export const supplierService = {
  async list({ sector = 'Semua' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/suppliers', { params: { sector } });
      return data;
    }
    await delay();
    const db = loadMockDb();
    return db.suppliers
      .filter((s) => s.isActive)
      .filter(
        (s) =>
          !sector ||
          sector === 'Semua' ||
          (s.specialtyCategories || []).some((c) => c.toLowerCase() === sector.toLowerCase()),
      );
  },

  async create(payload) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/suppliers', payload);
      return data;
    }
    await delay();
    const phone = normalizeWhatsAppNumber(payload.phone);
    if (!isValidWhatsAppNumber(phone)) {
      const err = new Error('Format nomor WhatsApp tidak valid. Gunakan format 628...');
      err.status = 400;
      throw err;
    }
    const db = loadMockDb();
    const supplier = {
      id: uid('sup'),
      name: payload.name.trim(),
      phone,
      specialtyCategories: Array.isArray(payload.specialtyCategories)
        ? payload.specialtyCategories
        : [],
      notes: (payload.notes || '').trim(),
      isActive: true,
      lastKnownPrices: [],
    };
    db.suppliers.unshift(supplier);
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'low',
      toolName: 'addSupplier',
      summary: `Menambahkan supplier ${supplier.name}`,
      inputTranscript: 'Aksi manual dari halaman Supplier',
      actionPayload: { name: supplier.name, phone, sectors: supplier.specialtyCategories },
      relatedEntityType: 'supplier',
      relatedEntityId: supplier.id,
    });
    saveMockDb(db);
    return supplier;
  },

  async update(id, payload) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch(`/api/suppliers/${id}`, payload);
      return data;
    }
    await delay();
    const db = loadMockDb();
    const idx = db.suppliers.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('Supplier tidak ditemukan.');
    const phone = payload.phone ? normalizeWhatsAppNumber(payload.phone) : db.suppliers[idx].phone;
    db.suppliers[idx] = {
      ...db.suppliers[idx],
      ...payload,
      phone,
    };
    saveMockDb(db);
    return db.suppliers[idx];
  },

  async remove(id, { pin }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.delete(`/api/suppliers/${id}`, { data: { pin } });
      return data;
    }
    await delay();
    const db = loadMockDb();
    if (!validatePinInDb(db, pin)) {
      const err = new Error('PIN salah.');
      err.status = 403;
      throw err;
    }
    const hasWaitingPo = db.purchaseOrders.some(
      (po) => (po.status === 'waiting' || po.status === 'partial') && po.supplierId === id,
    );
    if (hasWaitingPo) {
      const err = new Error('Supplier masih memiliki pesanan aktif yang menunggu barang.');
      err.status = 409;
      throw err;
    }
    const supplier = db.suppliers.find((s) => s.id === id);
    if (!supplier) throw new Error('Supplier tidak ditemukan.');
    supplier.isActive = false;
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'high',
      toolName: 'deleteSupplier',
      approvalMethod: 'pin',
      summary: `Menghapus supplier ${supplier.name}`,
      inputTranscript: 'Aksi manual dari halaman Supplier',
      actionPayload: { supplierId: id, supplierName: supplier.name },
      relatedEntityType: 'supplier',
      relatedEntityId: id,
    });
    saveMockDb(db);
    return { ok: true };
  },
};

// ── 5. TRANSACTION SERVICE ──────────────────────────────────────────────
export const transactionService = {
  async list({ search = '', period = '7d', type = 'Semua' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/transactions', {
        params: { search, period, type },
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const q = search.trim().toLowerCase();

    return db.transactions
      .filter((t) => {
        if (period === 'today' && !isSameWIBDay(t.createdAt, 0)) return false;
        if (period === '7d' && daysBetween(t.createdAt) > 7) return false;
        if (period === 'month' && daysBetween(t.createdAt) > 31) return false;

        if (type === 'Tunai' && (t.type !== 'sale_cash' || t.status === 'cancelled')) return false;
        if (
          type === 'Kasbon' &&
          ((t.type !== 'sale_kasbon' && t.type !== 'kasbon_money') || t.status === 'cancelled')
        ) {
          return false;
        }
        if (type === 'Pelunasan' && (t.type !== 'kasbon_payment' || t.status === 'cancelled')) {
          return false;
        }
        if (type === 'Dibatalkan' && t.status !== 'cancelled') return false;

        if (!q) return true;
        const itemText = t.items.map((i) => i.productName).join(' ').toLowerCase();
        return (
          itemText.includes(q) ||
          (t.customerName || '').toLowerCase().includes(q) ||
          (t.code || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  },

  async createSale({ items = [], note = '' }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/transactions', {
        paymentMethod: 'tunai',
        items,
        notes: note || '',
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Pilih minimal satu produk.');
    }

    let totalAmount = 0;
    let totalCost = 0;
    const trxItems = [];

    for (const reqItem of items) {
      const product = db.products.find((p) => p.id === reqItem.productId);
      if (!product) throw new Error('Produk tidak ditemukan.');
      const qty = Math.max(1, Number(reqItem.qty || 1));
      if (qty > product.stock) {
        const err = new Error(`Stok ${product.name} tidak mencukupi (tersedia ${product.stock}).`);
        err.status = 409;
        throw err;
      }
      product.stock -= qty;
      const subtotal = qty * product.sellPrice;
      totalAmount += subtotal;
      totalCost += qty * product.costPrice;
      trxItems.push({
        productId: product.id,
        productName: product.name,
        qty,
        sellUnit: product.sellUnit,
        costPrice: product.costPrice,
        sellPrice: product.sellPrice,
        subtotal,
      });
    }

    const trx = {
      id: uid('trx'),
      code: `TRX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
      createdAt: new Date().toISOString(),
      type: 'sale_cash',
      source: 'manual',
      status: 'completed',
      customerId: null,
      customerName: null,
      items: trxItems,
      totalAmount,
      totalCost,
      totalProfit: totalAmount - totalCost,
      note: (note || '').trim(),
      corrections: [],
    };

    db.transactions.unshift(trx);
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'low',
      toolName: 'recordSale',
      approvalMethod: 'screen',
      summary: `Mencatat penjualan tunai ${trx.code} sebesar Rp ${totalAmount.toLocaleString('id-ID')}`,
      inputTranscript: 'Aksi manual dari halaman Transaksi',
      actionPayload: { transactionCode: trx.code, items: trxItems, totalAmount },
      executionResult: `Transaksi ${trx.code} tersimpan dan stok dipotong.`,
      relatedEntityType: 'transaction',
      relatedEntityId: trx.id,
    });
    saveMockDb(db);
    return trx;
  },

  async correct(id, { items, amount, reason = '' }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch(`/api/transactions/${id}/correct`, {
        items,
        amount,
        reason,
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const trx = db.transactions.find((t) => t.id === id);
    if (!trx) throw new Error('Transaksi tidak ditemukan.');

    const beforeTotal = trx.totalAmount;

    if (trx.type === 'sale_cash' || trx.type === 'sale_kasbon') {
      const nextItems = (items || trx.items).map((it) => {
        const old = trx.items.find((o) => o.productId === it.productId);
        const diffQty = Number(it.qty) - Number(old?.qty || 0);
        const product = db.products.find((p) => p.id === it.productId);
        if (product) {
          product.stock = Math.max(0, product.stock - diffQty);
        }
        return {
          ...old,
          ...it,
          qty: Number(it.qty),
          subtotal: Number(it.qty) * Number(old?.sellPrice || it.sellPrice || 0),
        };
      });
      const nextTotal = nextItems.reduce((sum, i) => sum + i.subtotal, 0);
      const nextCost = nextItems.reduce((sum, i) => sum + i.qty * i.costPrice, 0);

      if (trx.type === 'sale_kasbon' && trx.customerId) {
        const cust = db.customers.find((c) => c.id === trx.customerId);
        if (cust) {
          const nextBalance = cust.balance + (nextTotal - beforeTotal);
          if (nextBalance < 0) {
            const err = new Error(
              'Utang ini sudah dibayar sebagian. Koreksi atau batalkan pelunasan terkait terlebih dahulu.',
            );
            err.status = 409;
            throw err;
          }
          cust.balance = nextBalance;
        }
      }

      trx.items = nextItems;
      trx.totalAmount = nextTotal;
      trx.totalCost = nextCost;
      trx.totalProfit = nextTotal - nextCost;
    } else if (trx.type === 'kasbon_money' || trx.type === 'kasbon_payment') {
      const nextAmount = Number(amount);
      const cust = db.customers.find((c) => c.id === trx.customerId);
      if (cust) {
        const delta =
          trx.type === 'kasbon_money' ? nextAmount - beforeTotal : beforeTotal - nextAmount;
        if (cust.balance + delta < 0) {
          const err = new Error(
            'Utang ini sudah dibayar sebagian. Koreksi atau batalkan pelunasan terkait terlebih dahulu.',
          );
          err.status = 409;
          throw err;
        }
        cust.balance += delta;
      }
      trx.totalAmount = nextAmount;
    }

    trx.status = 'corrected';
    trx.corrections = trx.corrections || [];
    trx.corrections.push({
      at: new Date().toISOString(),
      reason: reason || 'Koreksi transaksi',
      beforeTotal,
      afterTotal: trx.totalAmount,
    });

    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'medium',
      toolName: 'prepareTransactionCorrection',
      approvalMethod: 'screen',
      summary: `Mengoreksi transaksi ${trx.code}`,
      inputTranscript: 'Aksi manual dari halaman Transaksi',
      actionPayload: { beforeTotal, afterTotal: trx.totalAmount, reason },
      relatedEntityType: 'transaction',
      relatedEntityId: trx.id,
    });
    saveMockDb(db);
    return trx;
  },

  async cancel(id, { reason = '', pin = '' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post(`/api/transactions/${id}/cancel`, { reason, pin });
      return data;
    }
    await delay();
    const db = loadMockDb();
    if (pin && !validatePinInDb(db, pin)) {
      const err = new Error('PIN salah.');
      err.status = 403;
      throw err;
    }
    const trx = db.transactions.find((t) => t.id === id);
    if (!trx) throw new Error('Transaksi tidak ditemukan.');
    if (trx.status === 'cancelled') return trx;

    if ((trx.type === 'sale_kasbon' || trx.type === 'kasbon_money') && trx.customerId) {
      const cust = db.customers.find((c) => c.id === trx.customerId);
      if (cust && cust.balance - trx.totalAmount < 0) {
        const err = new Error(
          'Utang ini sudah dibayar sebagian. Koreksi atau batalkan pelunasan terkait terlebih dahulu.',
        );
        err.status = 409;
        throw err;
      }
      if (cust) cust.balance = Math.max(0, cust.balance - trx.totalAmount);
    }

    if (trx.type === 'kasbon_payment' && trx.customerId) {
      const cust = db.customers.find((c) => c.id === trx.customerId);
      if (cust) cust.balance += trx.totalAmount;
    }

    // Kembalikan stok untuk transaksi barang
    for (const item of trx.items || []) {
      const product = db.products.find((p) => p.id === item.productId);
      if (product) product.stock += Number(item.qty || 0);
    }

    trx.status = 'cancelled';
    trx.corrections = trx.corrections || [];
    trx.corrections.push({
      at: new Date().toISOString(),
      reason: reason || 'Transaksi dibatalkan',
      beforeTotal: trx.totalAmount,
      afterTotal: 0,
    });

    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: pin ? 'high' : 'medium',
      toolName: 'cancelTransaction',
      approvalMethod: pin ? 'pin' : 'screen',
      summary: `Membatalkan transaksi ${trx.code}`,
      inputTranscript: 'Aksi manual dari halaman Transaksi',
      actionPayload: { transactionCode: trx.code, reason },
      relatedEntityType: 'transaction',
      relatedEntityId: trx.id,
    });
    saveMockDb(db);
    return trx;
  },
};

// ── 6. KASBON & CUSTOMERS SERVICE ───────────────────────────────────────
export const kasbonService = {
  async list({ filter = 'Semua' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/kasbon', { params: { filter } });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const enriched = db.customers.map((c) => ({
      ...c,
      ageDays: c.balance > 0 ? daysBetween(c.oldestDebtDate) : 0,
      hasPhone: Boolean(c.phone),
    }));

    const filtered = enriched.filter((c) => {
      if (filter === 'Lewat Jatuh Tempo') return c.balance > 0 && c.ageDays > 7;
      if (filter === 'Lunas') return c.balance === 0;
      return true;
    });

    const activeCustomers = enriched.filter((c) => c.balance > 0);
    return {
      summary: {
        totalReceivable: activeCustomers.reduce((sum, c) => sum + c.balance, 0),
        activeCustomerCount: activeCustomers.length,
        overdueCount: activeCustomers.filter((c) => c.ageDays > 7).length,
      },
      customers: filtered.sort((a, b) => b.ageDays - a.ageDays),
    };
  },

  async getCustomerDetail(customerId) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get(`/api/kasbon/${customerId}`);
      return data;
    }
    await delay(180);
    const db = loadMockDb();
    const cust = db.customers.find((c) => c.id === customerId);
    if (!cust) throw new Error('Pelanggan tidak ditemukan.');
    return {
      ...cust,
      ageDays: cust.balance > 0 ? daysBetween(cust.oldestDebtDate) : 0,
      hasPhone: Boolean(cust.phone),
    };
  },

  async searchCustomers(query) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/customers', { params: { q: query } });
      return data;
    }
    await delay(150);
    const db = loadMockDb();
    const q = String(query || '').trim().toLowerCase();
    if (!q) return db.customers.slice(0, 8);
    return db.customers
      .filter((c) => c.name.toLowerCase().includes(q) || computeProductSimilarity(q, c.name) >= 0.4)
      .slice(0, 8);
  },

  async updateCustomer(customerId, { name, phone, notes }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch(`/api/customers/${customerId}`, {
        name,
        phone,
        ...(notes !== undefined ? { notes } : {}),
      });
      return data;
    }
    await delay();
    const normalizedPhone = phone ? normalizeWhatsAppNumber(phone) : '';
    if (normalizedPhone && !isValidWhatsAppNumber(normalizedPhone)) {
      const err = new Error('Format nomor WA tidak valid. Gunakan awalan 628...');
      err.status = 400;
      throw err;
    }
    const db = loadMockDb();
    const cust = db.customers.find((c) => c.id === customerId);
    if (!cust) throw new Error('Pelanggan tidak ditemukan.');
    if (name?.trim()) cust.name = name.trim();
    cust.phone = normalizedPhone;
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'low',
      toolName: 'updateCustomerContact',
      summary: `Memperbarui kontak pelanggan ${cust.name}`,
      inputTranscript: 'Aksi manual dari Buku Kasbon',
      actionPayload: { customerId, name: cust.name, phone: cust.phone },
      relatedEntityType: 'customer',
      relatedEntityId: customerId,
    });
    saveMockDb(db);
    return cust;
  },

  async createKasbon({ customerId, customerName, customerPhone, type, items = [], amount = 0, note = '' }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/transactions', {
        paymentMethod: 'kasbon',
        customerId: customerId || null,
        customerName,
        customerPhone,
        items: type === 'items' ? items : [],
        amount: type === 'money' ? Number(amount) : 0,
        notes: note || '',
      });
      return {
        customer: data?.customer || {
          id: data?.customerId || customerId || null,
          name: data?.customerName || customerName || '',
          phone: customerPhone || '',
        },
        transaction: data,
      };
    }
    await delay();
    const db = loadMockDb();
    let customer = customerId
      ? db.customers.find((c) => c.id === customerId)
      : db.customers.find((c) => c.name.toLowerCase() === String(customerName || '').trim().toLowerCase());

    if (!customer) {
      const phone = customerPhone ? normalizeWhatsAppNumber(customerPhone) : '';
      customer = {
        id: uid('cust'),
        name: String(customerName || '').trim(),
        phone,
        balance: 0,
        oldestDebtDate: new Date().toISOString(),
        lastRemindedAt: null,
        lastReminderStatus: null,
        entries: [],
        payments: [],
        reminderHistory: [],
      };
      db.customers.unshift(customer);
    } else if (customerPhone && !customer.phone) {
      customer.phone = normalizeWhatsAppNumber(customerPhone);
    }

    let totalAmount = 0;
    let totalCost = 0;
    const trxItems = [];

    if (type === 'items') {
      for (const reqItem of items) {
        const product = db.products.find((p) => p.id === reqItem.productId);
        if (!product) throw new Error('Produk tidak ditemukan.');
        if (reqItem.qty > product.stock) {
          const err = new Error(`Stok ${product.name} tidak mencukupi (tersedia ${product.stock}).`);
          err.status = 409;
          throw err;
        }
        product.stock -= Number(reqItem.qty);
        const subtotal = Number(reqItem.qty) * product.sellPrice;
        totalAmount += subtotal;
        totalCost += Number(reqItem.qty) * product.costPrice;
        trxItems.push({
          productId: product.id,
          productName: product.name,
          qty: Number(reqItem.qty),
          sellUnit: product.sellUnit,
          costPrice: product.costPrice,
          sellPrice: product.sellPrice,
          subtotal,
        });
      }
    } else {
      totalAmount = Number(amount);
      if (totalAmount <= 0) throw new Error('Nominal kasbon harus lebih dari Rp 0.');
    }

    const trxId = uid('trx');
    const summaryText =
      type === 'items'
        ? trxItems.map((i) => `${i.productName} (${i.qty}x)`).join(', ')
        : note || 'Kasbon uang tunai';

    const trx = {
      id: trxId,
      code: `TRX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
      createdAt: new Date().toISOString(),
      type: type === 'items' ? 'sale_kasbon' : 'kasbon_money',
      source: 'manual',
      status: 'completed',
      customerId: customer.id,
      customerName: customer.name,
      items: trxItems,
      totalAmount,
      totalCost,
      totalProfit: type === 'items' ? totalAmount - totalCost : 0,
      note,
      corrections: [],
    };
    db.transactions.unshift(trx);

    if (customer.balance === 0) customer.oldestDebtDate = trx.createdAt;
    customer.balance += totalAmount;
    customer.entries.unshift({
      id: uid('kb-ent'),
      transactionId: trxId,
      date: trx.createdAt,
      type: trx.type,
      summary: summaryText,
      amount: totalAmount,
      remaining: totalAmount,
    });

    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'low',
      toolName: 'recordKasbon',
      summary: `Mencatat kasbon ${customer.name} sebesar Rp ${totalAmount.toLocaleString('id-ID')}`,
      inputTranscript: 'Aksi manual dari Buku Kasbon',
      actionPayload: { customerName: customer.name, totalAmount, type },
      relatedEntityType: 'customer',
      relatedEntityId: customer.id,
    });
    saveMockDb(db);
    return { customer, transaction: trx };
  },

  async pay(customerId, { amount, note = '' }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post(`/api/kasbon/${customerId}/payments`, {
        amount,
        notes: note || '',
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const cust = db.customers.find((c) => c.id === customerId);
    if (!cust) throw new Error('Pelanggan tidak ditemukan.');

    const payAmount = Number(amount);
    if (payAmount <= 0) throw new Error('Nominal pembayaran harus lebih dari Rp 0.');
    if (payAmount > cust.balance) {
      const err = new Error(
        `Melebihi sisa utang (Rp ${cust.balance.toLocaleString('id-ID')}). Pakai 'Lunas Penuh'?`,
      );
      err.status = 400;
      throw err;
    }

    const trxId = uid('trx');
    const trx = {
      id: trxId,
      code: `TRX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
      createdAt: new Date().toISOString(),
      type: 'kasbon_payment',
      source: 'manual',
      status: 'completed',
      customerId: cust.id,
      customerName: cust.name,
      items: [],
      totalAmount: payAmount,
      totalCost: 0,
      totalProfit: 0,
      note: note || (payAmount === cust.balance ? 'Lunas penuh' : 'Cicil kasbon'),
      corrections: [],
    };
    db.transactions.unshift(trx);

    cust.balance -= payAmount;
    if (cust.balance === 0) cust.oldestDebtDate = null;
    cust.payments.unshift({
      id: uid('pay'),
      transactionId: trxId,
      date: trx.createdAt,
      amount: payAmount,
      note: trx.note,
    });

    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'medium',
      toolName: 'recordKasbonPayment',
      approvalMethod: 'screen',
      summary: `Mencatat pembayaran kasbon ${cust.name} Rp ${payAmount.toLocaleString('id-ID')}`,
      inputTranscript: 'Aksi manual dari Buku Kasbon',
      actionPayload: { customerName: cust.name, amount: payAmount, remaining: cust.balance },
      relatedEntityType: 'customer',
      relatedEntityId: cust.id,
    });
    saveMockDb(db);
    return { customer: cust, transaction: trx };
  },

  async draftReminders({ customerId = null, overdueOnly = true } = {}) {
    if (!USE_MOCK) {
      const [kasbonRes, settingsRes] = await Promise.all([
        apiClient.get('/api/kasbon', { params: { filter: 'all' } }),
        apiClient.get('/api/settings').catch(() => ({ data: null })),
      ]);
      const allCustomers = Array.isArray(kasbonRes?.data?.customers)
        ? kasbonRes.data.customers
        : [];
      const storeName = settingsRes?.data?.storeName || 'Warung Anda';
      const candidates = customerId
        ? allCustomers.filter((c) => c.id === customerId)
        : allCustomers.filter(
            (c) =>
              Number(c.remainingBalance ?? c.balance ?? 0) > 0 &&
              (!overdueOnly || Boolean(c.isOverdue || Number(c.ageDays || 0) > 7)),
          );

      const drafts = [];
      const skipped = [];
      for (const c of candidates) {
        const balance = Number(c.remainingBalance ?? c.balance ?? 0);
        const ageDays = Number(c.overdueDays || c.ageDays || 0);
        if (!c.phone) {
          skipped.push({
            customerId: c.id,
            customerName: c.name,
            balance,
            ageDays,
            reason: 'Nomor WA belum ada',
          });
          continue;
        }
        drafts.push({
          customerId: c.id,
          customerName: c.name,
          phone: c.phone,
          balance,
          ageDays,
          reasoning: `Utang ${c.name} sebesar Rp ${balance.toLocaleString('id-ID')} sudah berjalan ${ageDays} hari.`,
          message: `Assalamualaikum ${c.name}, izin mengingatkan catatan kasbon di ${storeName} sebesar Rp ${balance.toLocaleString('id-ID')}. Jika sudah sempat bisa mampir ke warung ya. Terima kasih banyak.`,
        });
      }
      return { drafts, skipped };
    }
    await delay();
    const db = loadMockDb();
    const candidates = customerId
      ? db.customers.filter((c) => c.id === customerId)
      : db.customers.filter((c) => c.balance > 0 && (!overdueOnly || daysBetween(c.oldestDebtDate) > 7));

    const drafts = [];
    const skipped = [];

    for (const c of candidates) {
      const ageDays = daysBetween(c.oldestDebtDate);
      if (!c.phone) {
        skipped.push({
          customerId: c.id,
          customerName: c.name,
          balance: c.balance,
          ageDays,
          reason: 'Nomor WA belum ada',
        });
        continue;
      }
      drafts.push({
        customerId: c.id,
        customerName: c.name,
        phone: c.phone,
        balance: c.balance,
        ageDays,
        reasoning: `Utang ${c.name} sebesar Rp ${c.balance.toLocaleString('id-ID')} sudah berjalan ${ageDays} hari.`,
        message: `Assalamualaikum ${c.name}, izin mengingatkan catatan kasbon di ${db.store.name} sebesar Rp ${c.balance.toLocaleString('id-ID')}. Jika sudah sempat bisa mampir ke warung ya. Terima kasih banyak.`,
      });
    }

    return { drafts, skipped };
  },

  async sendReminders({ drafts = [], pin }) {
    if (!USE_MOCK) {
      const results = [];
      for (const d of drafts) {
        const { data } = await apiClient.post(`/api/kasbon/${d.customerId}/remind`, {
          message: d.message || '',
        });
        results.push({
          customerId: data?.customerId || d.customerId,
          customerName: data?.customerName || d.customerName,
          status: data?.status || 'sent_simulated',
        });
      }
      return { results };
    }
    await delay();
    const db = loadMockDb();
    if (!validatePinInDb(db, pin)) {
      const err = new Error('PIN salah.');
      err.status = 403;
      throw err;
    }

    const isSandbox = db.store.waMode !== 'real';
    const overridePhone = !isSandbox && db.store.testWaNumber ? db.store.testWaNumber : null;
    const results = [];

    for (const d of drafts) {
      const status = isSandbox ? 'simulated' : 'sent';
      const finalMessage = overridePhone
        ? `[UJI COBA untuk: ${d.customerName}] ${d.message}`
        : d.message;

      db.waSandboxLogs.unshift({
        id: uid('wa'),
        sentAt: new Date().toISOString(),
        type: 'kasbon_reminder',
        status,
        recipientName: d.customerName,
        recipientPhone: d.phone,
        overridePhone,
        message: finalMessage,
        relatedId: d.customerId,
      });

      const cust = db.customers.find((c) => c.id === d.customerId);
      if (cust) {
        cust.lastRemindedAt = new Date().toISOString();
        cust.lastReminderStatus = status;
        cust.reminderHistory.unshift({
          id: uid('rem'),
          sentAt: new Date().toISOString(),
          status,
          message: finalMessage,
        });
      }

      results.push({
        customerId: d.customerId,
        customerName: d.customerName,
        status,
      });
    }

    pushAuditLog(db, {
      triggerType: 'proactive',
      riskLevel: 'high',
      toolName: 'sendKasbonReminders',
      approvalMethod: 'pin',
      summary: `Mengirim pengingat kasbon WA ke ${results.length} pelanggan`,
      inputTranscript: 'Penagihan kasbon via WhatsApp',
      actionPayload: { count: results.length, waMode: db.store.waMode, overridePhone, results },
      executionResult: `${results.length} pesan ${isSandbox ? 'masuk Simulasi Inbox WA' : 'terkirim'}.`,
      relatedEntityType: 'customer',
      relatedEntityId: results[0]?.customerId || null,
    });
    saveMockDb(db);
    return { results };
  },
};

// ── 7. RESTOCK & PURCHASE ORDER SERVICE ─────────────────────────────────
export const restockService = {
  async getRecommendations() {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/restock/recommendations');
      return data;
    }
    await delay();
    const db = loadMockDb();
    return buildRestockRecommendations(db);
  },

  async listPurchaseOrders({ status = 'all' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/purchase-orders', { params: { status } });
      return data;
    }
    await delay();
    const db = loadMockDb();
    if (status === 'waiting') {
      return db.purchaseOrders.filter((po) => po.status === 'waiting' || po.status === 'partial');
    }
    if (status === 'history') {
      return db.purchaseOrders.filter((po) => po.status === 'completed' || po.status === 'cancelled');
    }
    return db.purchaseOrders;
  },

  async createPurchaseOrders({ orders = [], pin }) {
    if (!USE_MOCK) {
      const created = [];
      for (const ord of orders) {
        const { data: draftPo } = await apiClient.post('/api/purchase-orders', {
          supplierId: ord.supplierId,
          items: (ord.items || []).map((it) => ({
            productId: it.productId,
            qtyPacks: Number(it.qtyOrdered ?? it.qtyPacks ?? 1),
            ...(it.purchaseUnit ? { packUnit: it.purchaseUnit } : {}),
            ...(it.unitsPerPurchase && Number(it.unitsPerPurchase) > 1
              ? { packConversion: Number(it.unitsPerPurchase) }
              : {}),
          })),
          waMessageDraft: ord.waMessage || ord.waMessageDraft || '',
        });
        try {
          const { data: sentPo } = await apiClient.post(
            `/api/purchase-orders/${draftPo.id}/send`,
            { pin },
          );
          created.push(sentPo);
        } catch (sendErr) {
          // Hindari draf PO yatim saat verifikasi PIN ditolak
          await apiClient
            .post(`/api/purchase-orders/${draftPo.id}/cancel`)
            .catch(() => {});
          throw sendErr;
        }
      }
      return { orders: created };
    }
    await delay();
    const db = loadMockDb();
    if (!validatePinInDb(db, pin)) {
      const err = new Error('PIN salah.');
      err.status = 403;
      throw err;
    }

    const isSandbox = db.store.waMode !== 'real';
    const overridePhone = !isSandbox && db.store.testWaNumber ? db.store.testWaNumber : null;
    const created = [];

    for (const ord of orders) {
      const supplier = db.suppliers.find((s) => s.id === ord.supplierId);
      const poCode = `PO-${new Date().getFullYear()}-${String(143 + db.purchaseOrders.length).padStart(4, '0')}`;
      const waStatus = isSandbox ? 'simulated' : 'sent';
      const finalMessage = overridePhone
        ? `[UJI COBA untuk: ${supplier?.name || ord.supplierName}] ${ord.waMessage}`
        : ord.waMessage;

      const po = {
        id: uid('po'),
        code: poCode,
        supplierId: ord.supplierId,
        supplierName: supplier?.name || ord.supplierName,
        supplierPhone: supplier?.phone || ord.supplierPhone || '',
        source: 'agent',
        status: 'waiting',
        waStatus,
        createdAt: new Date().toISOString(),
        receivedAt: null,
        estimatedTotal: Number(ord.estimatedTotal || 0),
        quotedTotal: null,
        actualTotal: null,
        reasoning: ord.reasoning || 'Disusun otomatis dari rekomendasi restock.',
        waMessage: ord.waMessage || '',
        items: ord.items.map((it) => ({
          ...it,
          qtyReceived: 0,
          unitPriceActual: null,
        })),
      };

      db.purchaseOrders.unshift(po);
      db.waSandboxLogs.unshift({
        id: uid('wa'),
        sentAt: po.createdAt,
        type: 'restock_po',
        status: waStatus,
        recipientName: po.supplierName,
        recipientPhone: po.supplierPhone,
        overridePhone,
        message: finalMessage,
        relatedId: po.id,
      });

      pushAuditLog(db, {
        triggerType: 'proactive',
        riskLevel: 'high',
        toolName: 'draftPurchaseOrder',
        approvalMethod: 'pin',
        summary: `Mengirim pesan WA pesanan restock ${po.code} ke ${po.supplierName}`,
        inputTranscript: 'Penyusunan draf PO restock',
        agentReasoning: po.reasoning,
        actionPayload: { poCode: po.code, supplierName: po.supplierName, estimatedTotal: po.estimatedTotal },
        executionResult: `PO ${po.code} tersimpan (Menunggu Barang). WA status: ${waStatus}.`,
        relatedEntityType: 'purchase_order',
        relatedEntityId: po.id,
      });

      created.push(po);
    }

    saveMockDb(db);
    return { orders: created };
  },

  async updateDraft(poId, payload) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch(`/api/purchase-orders/${poId}`, payload);
      return data;
    }
    await delay();
    return { id: poId, ...payload };
  },

  async sendDraft(poId, { pin }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post(`/api/purchase-orders/${poId}/send`, { pin });
      return data;
    }
    await delay();
    return { id: poId, status: 'waiting' };
  },

  async updateQuote(poId, { quotedTotal }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch(`/api/purchase-orders/${poId}/quote`, { quotedTotal });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const po = db.purchaseOrders.find((p) => p.id === poId);
    if (!po) throw new Error('PO tidak ditemukan.');
    po.quotedTotal = Number(quotedTotal);
    saveMockDb(db);
    return po;
  },

  async resendWa(poId, { pin }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post(`/api/purchase-orders/${poId}/resend-wa`, { pin });
      return data;
    }
    await delay();
    const db = loadMockDb();
    if (!validatePinInDb(db, pin)) {
      const err = new Error('PIN salah.');
      err.status = 403;
      throw err;
    }
    const po = db.purchaseOrders.find((p) => p.id === poId);
    if (!po) throw new Error('PO tidak ditemukan.');
    po.waStatus = db.store.waMode === 'real' ? 'sent' : 'simulated';
    db.waSandboxLogs.unshift({
      id: uid('wa'),
      sentAt: new Date().toISOString(),
      type: 'restock_po',
      status: po.waStatus,
      recipientName: po.supplierName,
      recipientPhone: po.supplierPhone,
      overridePhone: db.store.waMode === 'real' ? db.store.testWaNumber || null : null,
      message: po.waMessage,
      relatedId: po.id,
    });
    saveMockDb(db);
    return po;
  },

  async receiveOrder(poId, { items = [], actualTotal = 0, partialAction = 'close' }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post(`/api/purchase-orders/${poId}/receive`, {
        items,
        actualTotal,
        partialAction,
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const po = db.purchaseOrders.find((p) => p.id === poId);
    if (!po) throw new Error('PO tidak ditemukan.');

    const supplier = po.supplierId ? db.suppliers.find((s) => s.id === po.supplierId) : null;
    let hasRemaining = false;

    for (const recv of items) {
      const product = db.products.find((p) => p.id === recv.productId);
      const poItem = po.items.find((i) => i.productId === recv.productId);
      const qtyReceivedNow = Number(recv.qtyReceivedNow || 0);
      const unitsPerPurchase = recv.unitsPerPurchase || product?.unitsPerPurchase || 1;
      const addedSellUnits = qtyReceivedNow * unitsPerPurchase;

      if (product && addedSellUnits > 0) {
        product.stock += addedSellUnits;
        if (recv.newCostPerSellUnit && Number(recv.newCostPerSellUnit) > 0) {
          product.costPrice = Math.round(Number(recv.newCostPerSellUnit));
        }

        // Rekam Harga Referensi Terakhir Supplier secara dinamis
        if (supplier && recv.pricePerPurchaseUnit) {
          supplier.lastKnownPrices = (supplier.lastKnownPrices || []).filter(
            (lp) => lp.productId !== product.id,
          );
          supplier.lastKnownPrices.unshift({
            productId: product.id,
            productName: product.name,
            purchaseUnit: product.purchaseUnit || 'dus',
            unitsPerPurchase,
            pricePerPurchaseUnit: Number(recv.pricePerPurchaseUnit),
            sellUnit: product.sellUnit,
            pricePerSellUnit: product.costPrice,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      if (poItem) {
        poItem.qtyReceived = (poItem.qtyReceived || 0) + qtyReceivedNow;
        if (recv.pricePerPurchaseUnit) poItem.unitPriceActual = Number(recv.pricePerPurchaseUnit);
        if (poItem.qtyReceived < poItem.qtyOrdered) hasRemaining = true;
      }
    }

    po.actualTotal = (po.actualTotal || 0) + Number(actualTotal || 0);
    if (hasRemaining && partialAction === 'wait_remaining') {
      po.status = 'partial';
    } else {
      po.status = 'completed';
      po.receivedAt = new Date().toISOString();
    }

    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'low',
      toolName: 'receiveRestock',
      summary: `Menerima barang masuk untuk ${po.code} (${po.supplierName})`,
      inputTranscript: 'Aksi manual dari halaman Restock',
      actionPayload: { poCode: po.code, actualTotal, status: po.status },
      relatedEntityType: 'purchase_order',
      relatedEntityId: po.id,
    });
    saveMockDb(db);
    return po;
  },

  async directReceive({ supplierId = null, items = [], actualTotal = 0 }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/purchase-orders/direct-receive', {
        supplierId,
        items,
        actualTotal,
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const supplier = supplierId ? db.suppliers.find((s) => s.id === supplierId) : null;
    const poCode = `PO-DIR-${String(143 + db.purchaseOrders.length).padStart(4, '0')}`;

    const poItems = [];
    for (const recv of items) {
      const product = db.products.find((p) => p.id === recv.productId);
      if (!product) continue;
      const qty = Number(recv.qty || 0);
      const customPackUnit =
        recv.usePurchaseUnit && recv.packUnit ? String(recv.packUnit).trim() : null;
      const effectivePackUnit = customPackUnit || (recv.usePurchaseUnit ? product.purchaseUnit : null);
      const unitsPerPurchase =
        recv.usePurchaseUnit && effectivePackUnit
          ? Number(recv.unitsPerPack || recv.unitsPerPurchase || product.unitsPerPurchase || 1)
          : 1;
      const addedSellUnits = qty * unitsPerPurchase;
      product.stock += addedSellUnits;
      if (recv.usePurchaseUnit && effectivePackUnit && unitsPerPurchase > 1) {
        product.purchaseUnit = effectivePackUnit;
        product.unitsPerPurchase = unitsPerPurchase;
      }
      if (recv.newCostPerSellUnit && Number(recv.newCostPerSellUnit) > 0) {
        product.costPrice = Math.round(Number(recv.newCostPerSellUnit));
      }
      const displayName =
        product.variant &&
        !product.name.toLowerCase().includes(product.variant.toLowerCase())
          ? `${product.name} ${product.variant}`
          : product.name;
      if (supplier && recv.pricePerUnit) {
        supplier.lastKnownPrices = (supplier.lastKnownPrices || []).filter(
          (lp) => lp.productId !== product.id,
        );
        supplier.lastKnownPrices.unshift({
          productId: product.id,
          productName: displayName,
          purchaseUnit: recv.usePurchaseUnit ? effectivePackUnit || product.sellUnit : product.sellUnit,
          unitsPerPurchase,
          pricePerPurchaseUnit: Number(recv.pricePerUnit),
          sellUnit: product.sellUnit,
          pricePerSellUnit: product.costPrice,
          updatedAt: new Date().toISOString(),
        });
      }
      poItems.push({
        productId: product.id,
        productName: displayName,
        purchaseUnit: recv.usePurchaseUnit ? effectivePackUnit || product.sellUnit : product.sellUnit,
        sellUnit: product.sellUnit,
        unitsPerPurchase,
        qtyOrdered: qty,
        qtyReceived: qty,
        unitPriceEstimate: Number(recv.pricePerUnit || 0),
        unitPriceActual: Number(recv.pricePerUnit || 0),
      });
    }

    const po = {
      id: uid('po'),
      code: poCode,
      supplierId: supplier?.id || null,
      supplierName: supplier?.name || 'Beli di pasar / toko',
      supplierPhone: supplier?.phone || '',
      source: 'direct',
      status: 'completed',
      waStatus: 'simulated',
      createdAt: new Date().toISOString(),
      receivedAt: new Date().toISOString(),
      estimatedTotal: Number(actualTotal || 0),
      quotedTotal: Number(actualTotal || 0),
      actualTotal: Number(actualTotal || 0),
      reasoning: 'Barang masuk langsung tanpa PO.',
      waMessage: '',
      items: poItems,
    };
    db.purchaseOrders.unshift(po);
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'low',
      toolName: 'directReceive',
      summary: `Mencatat barang masuk langsung ${po.code} (${po.supplierName})`,
      inputTranscript: 'Aksi manual dari halaman Restock',
      actionPayload: { poCode: po.code, actualTotal },
      relatedEntityType: 'purchase_order',
      relatedEntityId: po.id,
    });
    saveMockDb(db);
    return po;
  },

  async cancelOrder(poId) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post(`/api/purchase-orders/${poId}/cancel`);
      return data;
    }
    await delay();
    const db = loadMockDb();
    const po = db.purchaseOrders.find((p) => p.id === poId);
    if (!po) throw new Error('PO tidak ditemukan.');
    po.status = 'cancelled';
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'medium',
      toolName: 'cancelPurchaseOrder',
      summary: `Membatalkan PO ${po.code} (${po.supplierName})`,
      inputTranscript: 'Aksi manual dari halaman Restock',
      actionPayload: { poCode: po.code },
      relatedEntityType: 'purchase_order',
      relatedEntityId: po.id,
    });
    saveMockDb(db);
    return po;
  },
};

// ── 8. REPORT & ANALYTICS SERVICE (READ-ONLY) ───────────────────────────
export const reportService = {
  async getReport({ period = 'today' } = {}) {
    const normalizedPeriod = normalizeReportPeriodParam(period);
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/reports', {
        params: { period: normalizedPeriod },
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    const summary = computeReportSummary(db, normalizedPeriod);
    const products = computeReportProducts(db, normalizedPeriod);
    return {
      ...summary,
      topProducts: products.topSelling,
      topSelling: products.topSelling,
      deadStock: products.deadStock,
      agentNote: products.agentNote,
    };
  },

  async getSummary({ period = 'today' } = {}) {
    const normalizedPeriod = normalizeReportPeriodParam(period);
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/reports', {
        params: { period: normalizedPeriod },
      });
      return data;
    }
    await delay();
    const db = loadMockDb();
    return computeReportSummary(db, period);
  },

  async getProducts({ period = 'today' } = {}) {
    const normalizedPeriod = normalizeReportPeriodParam(period);
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/reports', {
        params: { period: normalizedPeriod },
      });
      return {
        topSelling: data?.topSelling || data?.topProducts || [],
        deadStock: data?.deadStock || [],
        agentNote: data?.agentNote || '',
      };
    }
    await delay();
    const db = loadMockDb();
    return computeReportProducts(db, period);
  },
};

// ── 9. AGENT, VOICE & AUDIT TRAIL SERVICE ───────────────────────────────
export const agentService = {
  async transcribeAudio(audioBlob) {
    if (!USE_MOCK) {
      if (!audioBlob || audioBlob.size === 0) {
        throw new Error('Rekaman suara kosong. Silakan coba bicara lagi.');
      }
      const mime = String(audioBlob.type || 'audio/webm').toLowerCase();
      let ext = 'webm';
      if (mime.includes('mp4') || mime.includes('m4a')) ext = 'm4a';
      else if (mime.includes('mpeg') || mime.includes('mp3')) ext = 'mp3';
      else if (mime.includes('ogg')) ext = 'ogg';
      else if (mime.includes('wav')) ext = 'wav';

      const formData = new FormData();
      formData.append('audio', audioBlob, `recording.${ext}`);
      const { data } = await apiClient.post('/api/voice/transcribe', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 30000,
      });
      const text = String(data?.text ?? data?.transcript ?? '').trim();
      return {
        text,
        transcript: text,
        durationMs: Number(data?.durationMs || 0),
      };
    }
    await delay(280);
    return {
      text: 'Nabati keju satu, teh pucuk satu',
      transcript: 'Nabati keju satu, teh pucuk satu',
      durationMs: 280,
    };
  },

  async synthesizeSpeech(text, { normalizeOnly = false } = {}) {
    if (!USE_MOCK) {
      const cleanText = String(text || '').trim();
      if (!cleanText) return { audioBlob: null, fallbackText: null };
      const response = await apiClient.post(
        '/api/voice/tts',
        normalizeOnly ? { text: cleanText, normalizeOnly: true } : { text: cleanText },
        { responseType: 'blob', timeout: 15000 },
      );
      const contentType = String(
        response.headers?.['content-type'] || response.data?.type || '',
      ).toLowerCase();
      if (
        contentType.includes('audio/') &&
        response.data instanceof Blob &&
        response.data.size > 0
      ) {
        return { audioBlob: response.data, fallbackText: null };
      }
      // Backend mengembalikan JSON { fallback: 'webspeech', text: normalizedText }
      if (response.data instanceof Blob) {
        try {
          const rawJson = await response.data.text();
          const parsed = JSON.parse(rawJson);
          if (typeof parsed?.text === 'string' && parsed.text.trim()) {
            return { audioBlob: null, fallbackText: parsed.text.trim() };
          }
        } catch {
          // Abaikan bila gagal parse JSON fallback
        }
      }
      return { audioBlob: null, fallbackText: null };
    }
    await delay(150);
    return { audioBlob: null, fallbackText: null };
  },

  async chat({ message, triggerType = 'text', inputSource, history = [] }) {
    if (!USE_MOCK) {
      const resolvedSource =
        inputSource || (triggerType === 'voice' ? 'voice' : 'text');
      const { data } = await apiClient.post(
        '/api/agent/chat',
        {
          message,
          inputSource: resolvedSource,
          history,
        },
        { timeout: 45000 },
      );
      return data;
    }
    await delay(300);
    const db = loadMockDb();
    const result = generateMockAgentResponse(db, message);
    saveMockDb(db);
    return result;
  },

  async getPending() {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/agent/pending');
      return Array.isArray(data?.pending) ? data.pending : [];
    }
    await delay(120);
    const db = loadMockDb();
    const now = Date.now();
    let dirty = false;
    const valid = [];

    for (const card of db.pendingApprovals || []) {
      if (card.status === 'pending' && new Date(card.expiresAt).getTime() <= now) {
        card.status = 'expired';
        pushAuditLog(db, {
          triggerType: 'voice',
          riskLevel: card.riskLevel,
          status: 'expired',
          toolName: card.toolName,
          summary: `Kedaluwarsa: ${card.title}`,
          agentReasoning: card.reasoning,
          executionResult: 'Sudah lewat 15 menit tanpa tindakan.',
        });
        dirty = true;
      } else if (card.status === 'pending') {
        valid.push(card);
      }
    }

    if (dirty) {
      db.pendingApprovals = valid;
      saveMockDb(db);
    }
    return valid;
  },

  async reject(toolCallId) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post(`/api/agent/actions/${toolCallId}/reject`);
      return data;
    }
    return this.approve({ toolCallId, decision: 'reject', approvalMethod: 'screen' });
  },

  async approve({ toolCallId, decision, approvalMethod = 'screen', pin = '', editedArgs = null }) {
    if (!USE_MOCK) {
      if (decision === 'reject') {
        return this.reject(toolCallId);
      }
      const payload = {
        approvalMethod: approvalMethod === 'voice_ok' ? 'voice_ok' : 'direct_click',
      };
      if (pin) payload.pin = String(pin);
      const { data } = await apiClient.post(
        `/api/agent/actions/${toolCallId}/approve`,
        payload,
      );
      return data;
    }
    await delay(260);
    const db = loadMockDb();
    const cardIdx = (db.pendingApprovals || []).findIndex((c) => c.toolCallId === toolCallId);
    if (cardIdx === -1) {
      const err = new Error('Persetujuan sudah diproses atau tidak ditemukan.');
      err.status = 409;
      throw err;
    }
    const card = db.pendingApprovals[cardIdx];

    if (decision === 'reject') {
      db.pendingApprovals.splice(cardIdx, 1);
      pushAuditLog(db, {
        triggerType: 'voice',
        riskLevel: card.riskLevel,
        status: 'rejected',
        toolName: card.toolName,
        approvalMethod: 'screen',
        summary: `Ditolak: ${card.title}`,
        agentReasoning: card.reasoning,
        actionPayload: card.args,
        executionResult: 'Dibatalkan oleh pengguna.',
      });
      saveMockDb(db);
      return {
        status: 'rejected',
        reply: 'Oke, dibatalkan. Mau diubah dulu?',
      };
    }

    // Risiko Tinggi wajib PIN 6 digit
    if (card.riskLevel === 'high' && !validatePinInDb(db, pin)) {
      const err = new Error('PIN salah.');
      err.status = 403;
      throw err;
    }

    const args = editedArgs ? { ...card.args, ...editedArgs } : card.args;
    let executionResult = 'Berhasil dieksekusi.';
    let relatedEntityType = null;
    let relatedEntityId = null;

    if (card.toolName === 'recordSale') {
      const items = args.items || [];
      let totalAmount = 0;
      let totalCost = 0;
      for (const it of items) {
        const prod = db.products.find((p) => p.id === it.productId);
        if (prod) prod.stock = Math.max(0, prod.stock - Number(it.qty || 1));
        totalAmount += Number(it.subtotal || it.qty * it.sellPrice);
        totalCost += Number(it.qty || 1) * Number(it.costPrice || prod?.costPrice || 0);
      }
      const trx = {
        id: uid('trx'),
        code: `TRX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
        createdAt: new Date().toISOString(),
        type: 'sale_cash',
        source: 'agent',
        status: 'completed',
        customerId: null,
        customerName: null,
        items,
        totalAmount,
        totalCost,
        totalProfit: totalAmount - totalCost,
        note: '',
        corrections: [],
      };
      db.transactions.unshift(trx);
      relatedEntityType = 'transaction';
      relatedEntityId = trx.id;
      executionResult = `Penjualan ${trx.code} sebesar Rp ${totalAmount.toLocaleString('id-ID')} tersimpan.`;
    } else if (card.toolName === 'recordKasbon') {
      const items = args.items || [];
      let totalAmount = 0;
      let totalCost = 0;
      for (const it of items) {
        const prod = db.products.find((p) => p.id === it.productId);
        if (prod) prod.stock = Math.max(0, prod.stock - Number(it.qty || 1));
        totalAmount += Number(it.subtotal || it.qty * it.sellPrice);
        totalCost += Number(it.qty || 1) * Number(it.costPrice || prod?.costPrice || 0);
      }
      const cust = db.customers.find((c) => c.id === args.customerId) || db.customers[0];
      const trx = {
        id: uid('trx'),
        code: `TRX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
        createdAt: new Date().toISOString(),
        type: 'sale_kasbon',
        source: 'agent',
        status: 'completed',
        customerId: cust?.id || null,
        customerName: cust?.name || args.customerName,
        items,
        totalAmount,
        totalCost,
        totalProfit: totalAmount - totalCost,
        note: '',
        corrections: [],
      };
      db.transactions.unshift(trx);
      if (cust) {
        if (cust.balance === 0) cust.oldestDebtDate = trx.createdAt;
        cust.balance += totalAmount;
        cust.entries.unshift({
          id: uid('kb-ent'),
          transactionId: trx.id,
          date: trx.createdAt,
          type: 'sale_kasbon',
          summary: items.map((i) => `${i.productName} (${i.qty}x)`).join(', '),
          amount: totalAmount,
          remaining: totalAmount,
        });
      }
      relatedEntityType = 'customer';
      relatedEntityId = cust?.id || null;
      executionResult = `Kasbon ${cust?.name || ''} sebesar Rp ${totalAmount.toLocaleString('id-ID')} tersimpan.`;
    } else if (card.toolName === 'recordKasbonPayment') {
      const cust = db.customers.find((c) => c.id === args.customerId);
      if (cust) {
        const paid = Math.min(Number(args.amount || 0), cust.balance);
        cust.balance -= paid;
        if (cust.balance === 0) cust.oldestDebtDate = null;
        const trx = {
          id: uid('trx'),
          code: `TRX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
          createdAt: new Date().toISOString(),
          type: 'kasbon_payment',
          source: 'agent',
          status: 'completed',
          customerId: cust.id,
          customerName: cust.name,
          items: [],
          totalAmount: paid,
          totalCost: 0,
          totalProfit: 0,
          note: 'Pelunasan via Notara',
          corrections: [],
        };
        db.transactions.unshift(trx);
        cust.payments.unshift({
          id: uid('pay'),
          transactionId: trx.id,
          date: trx.createdAt,
          amount: paid,
          note: trx.note,
        });
        relatedEntityType = 'customer';
        relatedEntityId = cust.id;
        executionResult = `Pembayaran ${cust.name} Rp ${paid.toLocaleString('id-ID')} tercatat.`;
      }
    } else if (card.toolName === 'draftPurchaseOrder') {
      const poCode = `PO-${new Date().getFullYear()}-${String(143 + db.purchaseOrders.length).padStart(4, '0')}`;
      const waStatus = db.store.waMode === 'real' ? 'sent' : 'simulated';
      const po = {
        id: uid('po'),
        code: poCode,
        supplierId: args.supplierId,
        supplierName: args.supplierName,
        supplierPhone: args.supplierPhone,
        source: 'agent',
        status: 'waiting',
        waStatus,
        createdAt: new Date().toISOString(),
        receivedAt: null,
        estimatedTotal: Number(args.estimatedTotal || 0),
        quotedTotal: null,
        actualTotal: null,
        reasoning: card.reasoning,
        waMessage: args.waMessage || '',
        items: (args.items || []).map((i) => ({ ...i, qtyReceived: 0, unitPriceActual: null })),
      };
      db.purchaseOrders.unshift(po);
      db.waSandboxLogs.unshift({
        id: uid('wa'),
        sentAt: po.createdAt,
        type: 'restock_po',
        status: waStatus,
        recipientName: po.supplierName,
        recipientPhone: po.supplierPhone,
        overridePhone: db.store.waMode === 'real' ? db.store.testWaNumber || null : null,
        message: po.waMessage,
        relatedId: po.id,
      });
      relatedEntityType = 'purchase_order';
      relatedEntityId = po.id;
      executionResult = `Pesanan ${po.code} terkirim ke ${po.supplierName}.`;
    } else if (card.toolName === 'sendKasbonReminders') {
      const waStatus = db.store.waMode === 'real' ? 'sent' : 'simulated';
      const cust = db.customers.find((c) => c.id === args.customerId);
      db.waSandboxLogs.unshift({
        id: uid('wa'),
        sentAt: new Date().toISOString(),
        type: 'kasbon_reminder',
        status: waStatus,
        recipientName: args.customerName,
        recipientPhone: args.customerPhone,
        overridePhone: db.store.waMode === 'real' ? db.store.testWaNumber || null : null,
        message: args.waMessage || '',
        relatedId: args.customerId,
      });
      if (cust) {
        cust.lastRemindedAt = new Date().toISOString();
        cust.lastReminderStatus = waStatus;
      }
      relatedEntityType = 'customer';
      relatedEntityId = args.customerId;
      executionResult = `Pesan penagihan ke ${args.customerName} berhasil dikirim.`;
    } else if (card.toolName === 'prepareTransactionCorrection') {
      const trx = db.transactions.find((t) => t.id === args.transactionId);
      if (trx && args.changes?.length) {
        const ch = args.changes[0];
        const it = trx.items.find((i) => i.productId === ch.productId);
        if (it) {
          const diff = ch.afterQty - it.qty;
          const prod = db.products.find((p) => p.id === ch.productId);
          if (prod) prod.stock = Math.max(0, prod.stock - diff);
          it.qty = ch.afterQty;
          it.subtotal = it.qty * it.sellPrice;
          trx.totalAmount = trx.items.reduce((s, x) => s + x.subtotal, 0);
          trx.totalCost = trx.items.reduce((s, x) => s + x.qty * x.costPrice, 0);
          trx.totalProfit = trx.totalAmount - trx.totalCost;
          trx.status = 'corrected';
        }
        relatedEntityType = 'transaction';
        relatedEntityId = trx.id;
        executionResult = `Transaksi ${trx.code} berhasil dikoreksi.`;
      }
    }

    db.pendingApprovals.splice(cardIdx, 1);
    pushAuditLog(db, {
      triggerType: 'voice',
      riskLevel: card.riskLevel,
      status: 'approved',
      toolName: card.toolName,
      approvalMethod: card.riskLevel === 'high' ? 'pin' : approvalMethod,
      summary: card.title,
      agentReasoning: card.reasoning,
      actionPayload: args,
      executionResult,
      relatedEntityType,
      relatedEntityId,
    });
    saveMockDb(db);

    return {
      status: 'approved',
      executionResult,
      relatedEntityType,
      relatedEntityId,
    };
  },

  async getLogsSummary({ period = '7d' } = {}) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/agent-logs', { params: { period } });
      return (
        data?.summary || {
          total: 0,
          approved: 0,
          cancelled: 0,
          pending: 0,
        }
      );
    }
    await delay(180);
    const db = loadMockDb();
    const maxDays = period === 'today' ? 0 : period === '30d' ? 30 : 7;
    const filtered = db.agentAuditLogs.filter((l) =>
      period === 'today' ? isSameWIBDay(l.createdAt, 0) : daysBetween(l.createdAt) <= maxDays,
    );
    return {
      total: filtered.length,
      approved: filtered.filter((l) => l.status === 'approved').length,
      rejectedOrFailed: filtered.filter((l) => l.status !== 'approved').length,
    };
  },

  async getLogs({ search = '', risk = '', riskLevel = 'Semua', status = 'Semua', period = '7d' } = {}) {
    if (!USE_MOCK) {
      const resolvedRisk = risk || (riskLevel && riskLevel !== 'Semua' ? riskLevel : 'all');
      const resolvedStatus = status && status !== 'Semua' ? status : 'all';
      const { data } = await apiClient.get('/api/agent-logs', {
        params: {
          search,
          risk: resolvedRisk,
          status: resolvedStatus,
          period,
        },
      });
      return {
        summary: data?.summary || { total: 0, approved: 0, cancelled: 0, pending: 0 },
        logs: Array.isArray(data?.logs) ? data.logs : [],
      };
    }
    await delay();
    const db = loadMockDb();
    const q = search.trim().toLowerCase();
    const maxDays = period === 'today' ? 0 : period === '30d' ? 30 : 7;

    const logs = db.agentAuditLogs
      .filter((l) => {
        if (period === 'today' && !isSameWIBDay(l.createdAt, 0)) return false;
        if (period !== 'today' && daysBetween(l.createdAt) > maxDays) return false;
        const effectiveRisk = risk && risk !== 'all' ? risk : riskLevel;
        if (effectiveRisk && effectiveRisk !== 'Semua' && effectiveRisk !== 'all' && l.riskLevel !== effectiveRisk) {
          return false;
        }
        if (status === 'Berhasil' && l.status !== 'approved') return false;
        if (status === 'Ditolak' && l.status !== 'rejected' && l.status !== 'expired') return false;
        if (status === 'Gagal' && l.status !== 'failed') return false;
        if (!q) return true;
        return (
          l.summary.toLowerCase().includes(q) ||
          (l.inputTranscript || '').toLowerCase().includes(q) ||
          (l.agentReasoning || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return {
      summary: {
        total: logs.length,
        approved: logs.filter((l) => l.status === 'approved').length,
        cancelled: logs.filter((l) => l.status !== 'approved').length,
        pending: 0,
      },
      logs,
    };
  },

  async getLogDetail(id) {
    if (!USE_MOCK) {
      const { data } = await apiClient.get(`/api/agent-logs/${id}`);
      return data;
    }
    await delay(150);
    const db = loadMockDb();
    const found = db.agentAuditLogs.find((l) => l.id === id);
    if (!found) throw new Error('Detail audit log tidak ditemukan.');
    return found;
  },
};

// ── 10. SETTINGS SERVICE ────────────────────────────────────────────────
export const settingsService = {
  async get() {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/settings');
      return {
        ...data,
        ttsProvider: normalizeTtsProvider(data?.ttsProvider),
      };
    }
    await delay(180);
    const db = loadMockDb();
    return {
      storeId: db.store.id,
      storeName: db.store.name,
      ownerName: db.store.ownerName,
      address: db.store.address || 'Jl. Melati No. 18, Kebayoran Lama, Jakarta Selatan',
      email: db.store.email,
      role: db.store.role,
      isDemo: db.store.isDemo,
      waMode: db.store.waMode,
      testWaNumber: db.store.testWaNumber,
      adminWaNumber: db.store.adminWaNumber || db.store.testWaNumber || '6281234567890',
      ttsProvider: db.store.ttsProvider,
      isMuted: db.store.isMuted,
      hasPassword: db.store.hasPassword,
    };
  },

  async updateProfile({ storeName, ownerName, address }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch('/api/settings/store', {
        storeName,
        ownerName,
        address,
      });
      return data;
    }
    await delay();
    if (!storeName?.trim()) throw new Error('Nama warung tidak boleh kosong.');
    if (ownerName !== undefined && !ownerName.trim()) {
      throw new Error('Nama pemilik tidak boleh kosong.');
    }
    const db = loadMockDb();
    const prevName = db.store.name;
    db.store.name = storeName.trim();
    db.user.storeName = db.store.name;
    if (ownerName !== undefined) {
      db.store.ownerName = ownerName.trim();
      db.user.name = db.store.ownerName;
    }
    if (address !== undefined) {
      db.store.address = address.trim();
    }
    const session = getStoredSession();
    if (session) {
      setStoredSession({
        ...session,
        user: {
          ...session.user,
          storeName: db.store.name,
          name: db.store.ownerName,
        },
        store: db.store,
      });
    }
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'low',
      toolName: 'updateProfile',
      approvalMethod: 'screen',
      summary: `Memperbarui profil warung ${db.store.name}`,
      inputTranscript: 'Aksi manual dari Pengaturan',
      actionPayload: {
        beforeStoreName: prevName,
        storeName: db.store.name,
        ownerName: db.store.ownerName,
        address: db.store.address,
      },
      relatedEntityType: 'settings',
    });
    saveMockDb(db);
    return {
      storeName: db.store.name,
      ownerName: db.store.ownerName,
      address: db.store.address,
      store: db.store,
    };
  },

  async updatePin({ oldPin, newPin }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch('/api/settings/pin', { oldPin, newPin });
      return data;
    }
    await delay();
    const db = loadMockDb();
    if (!validatePinInDb(db, oldPin)) {
      const err = new Error('PIN lama tidak sesuai.');
      err.status = 403;
      throw err;
    }
    if (!/^\d{6}$/.test(String(newPin || ''))) {
      const err = new Error('PIN baru harus 6 digit angka.');
      err.status = 400;
      throw err;
    }
    db.store.pin = String(newPin);
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'high',
      toolName: 'updatePin',
      approvalMethod: 'pin',
      summary: 'Mengubah PIN keamanan 6 digit',
      inputTranscript: 'Aksi manual dari Pengaturan',
      relatedEntityType: 'settings',
    });
    saveMockDb(db);
    return { ok: true };
  },

  async resetPin({ password, newPin }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.post('/api/settings/pin/reset', { password, newPin });
      return data;
    }
    await delay();
    const db = loadMockDb();
    if (db.store.isDemo) {
      throw new Error('Mode Demo memakai PIN tetap 123456.');
    }
    if (!password) throw new Error('Kata sandi akun wajib diisi untuk verifikasi.');
    if (!/^\d{6}$/.test(String(newPin || ''))) {
      throw new Error('PIN baru harus 6 digit angka.');
    }
    db.store.pin = String(newPin);
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'high',
      toolName: 'resetPin',
      approvalMethod: 'manual',
      summary: 'Mereset PIN keamanan 6 digit setelah verifikasi akun',
      inputTranscript: 'Aksi manual dari Lupa PIN',
      relatedEntityType: 'settings',
    });
    saveMockDb(db);
    return { ok: true };
  },

  async updateWhatsapp({ waMode, testWaNumber = '', adminWaNumber }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch('/api/settings/wa', {
        waMode,
        testWaNumber,
        adminWaNumber,
      });
      return data;
    }
    await delay();
    const rawNumber = adminWaNumber !== undefined ? adminWaNumber : testWaNumber;
    const normalizedNumber = rawNumber ? normalizeWhatsAppNumber(rawNumber) : '';
    if (normalizedNumber && !isValidWhatsAppNumber(normalizedNumber)) {
      throw new Error('Format nomor WhatsApp tidak valid. Gunakan awalan 08 atau 628.');
    }
    const db = loadMockDb();
    db.store.waMode = waMode === 'real' ? 'real' : 'sandbox';
    db.store.testWaNumber = normalizedNumber;
    db.store.adminWaNumber = normalizedNumber;
    const session = getStoredSession();
    if (session) {
      setStoredSession({
        ...session,
        store: db.store,
      });
    }
    pushAuditLog(db, {
      triggerType: 'manual',
      riskLevel: 'high',
      toolName: 'updateWhatsappSettings',
      approvalMethod: 'screen',
      summary: `Mengubah mode WhatsApp ke ${db.store.waMode === 'real' ? 'WhatsApp Asli' : 'Mode Simulasi (Sandbox)'}`,
      inputTranscript: 'Aksi manual dari Pengaturan',
      actionPayload: { waMode: db.store.waMode, adminWaNumber: normalizedNumber },
      relatedEntityType: 'settings',
    });
    saveMockDb(db);
    return {
      waMode: db.store.waMode,
      testWaNumber: db.store.testWaNumber,
      adminWaNumber: db.store.adminWaNumber,
    };
  },

  async getWhatsappSandboxLogs() {
    if (!USE_MOCK) {
      const { data } = await apiClient.get('/api/wa-sandbox');
      return data;
    }
    await delay(180);
    const db = loadMockDb();
    return db.waSandboxLogs || [];
  },

  async updatePreferences({ ttsProvider, isMuted }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch('/api/settings/tts', { ttsProvider, isMuted });
      return {
        ...data,
        ttsProvider: normalizeTtsProvider(data?.ttsProvider),
      };
    }
    await delay(150);
    const db = loadMockDb();
    if (ttsProvider) db.store.ttsProvider = ttsProvider;
    if (typeof isMuted === 'boolean') db.store.isMuted = isMuted;
    saveMockDb(db);
    return { ttsProvider: db.store.ttsProvider, isMuted: db.store.isMuted };
  },

  async updatePassword({ oldPassword, newPassword }) {
    if (!USE_MOCK) {
      const { data } = await apiClient.patch('/api/settings/password', {
        oldPassword,
        newPassword,
      });
      return data;
    }
    await delay();
    if (!newPassword || newPassword.length < 8) {
      throw new Error('Kata sandi baru minimal 8 karakter.');
    }
    const db = loadMockDb();
    const account = db.registeredUsers.find((u) => u.email === db.store.email);
    if (account && account.password && oldPassword !== account.password) {
      throw new Error('Kata sandi lama tidak sesuai.');
    }
    if (account) account.password = newPassword;
    db.store.hasPassword = true;
    saveMockDb(db);
    return { ok: true };
  },
};
