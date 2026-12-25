import { randomInt } from 'node:crypto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createHttpError(status, code, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  Object.assign(err, extra);
  return err;
}

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function assertValidUuid(value, label = 'ID') {
  if (!isValidUuid(value)) {
    throw createHttpError(400, 'INVALID_ID', `Format ${label} tidak valid.`);
  }
  return value.trim();
}

export function normalizeWhatsAppNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function isValidWhatsAppNumber(normalized) {
  return /^62\d{8,14}$/.test(String(normalized || ''));
}

export function buildWhatsAppMeUrl(phone, message = '') {
  const normalized = normalizeWhatsAppNumber(phone);
  if (!isValidWhatsAppNumber(normalized)) return null;
  const text = String(message || '').trim();
  const base = `https://wa.me/${normalized}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export function parseAliases(value) {
  if (value === undefined || value === null) return [];

  const rawItems = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];

  const seen = new Set();
  const result = [];
  for (const item of rawItems) {
    const cleaned = String(item || '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

export function formatAliasesString(aliases) {
  return Array.isArray(aliases) ? aliases.filter(Boolean).join(', ') : '';
}

export function parseStringArray(value) {
  if (value === undefined || value === null) return [];

  const rawItems = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];

  const seen = new Set();
  const result = [];
  for (const item of rawItems) {
    const cleaned = String(item || '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

export function generateSku(name) {
  const prefix = String(name || 'PRD')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, 'X');
  return `SKU-${prefix}-${randomInt(100, 999)}`;
}

function normalizeSizeTokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/(\d+)\s*(?:liter|ltr)\b/g, '$1l')
    .replace(/(\d+)\s*(?:kilogram|kilo|kg)\b/g, '$1kg')
    .replace(/(\d+)\s*(?:gram|gr|g)\b/g, '$1g')
    .replace(/(\d+)\s*(?:mililiter|ml)\b/g, '$1ml')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatProductDisplayName(name, variant = '') {
  const cleanName = String(name || '').trim();
  const cleanVariant = String(variant || '').trim();
  if (!cleanName) return cleanVariant;
  if (!cleanVariant) return cleanName;

  const normName = normalizeSizeTokens(cleanName);
  const normVariant = normalizeSizeTokens(cleanVariant);
  const escaped = normVariant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(?:^|[\\s\\-/(])${escaped}(?:$|[\\s\\-/),])`, 'i').test(normName)) {
    return cleanName;
  }

  const variantSizeMatch = normVariant.match(
    /^(?:isi\s+)?(\d+(?:[.,]\d+)?(?:ml|l|kg|g)?)\b/,
  );
  if (variantSizeMatch?.[1]) {
    const sizeTok = variantSizeMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|\\s)${sizeTok}(?:$|\\s)`, 'i').test(normName)) {
      return cleanName;
    }
  }

  return `${cleanName} ${cleanVariant}`;
}

export function formatRupiahPlain(amount) {
  const num = Number(amount || 0);
  return `Rp ${num.toLocaleString('id-ID')}`;
}

export function computeStockStatus(stock, minStock) {
  const current = Number(stock ?? 0);
  const threshold = Number(minStock ?? 0);
  if (current <= 0) return 'habis';
  if (current <= threshold) return 'menipis';
  return 'aman';
}

export function isActiveRealSupplier(supplier) {
  if (!supplier || !supplier.isActive) return false;
  if (
    supplier.name === 'Beli di pasar / toko' &&
    (!supplier.whatsappNumber || supplier.whatsappNumber === '-')
  ) {
    return false;
  }
  return true;
}

export function daysBetween(dateInput, nowMs = Date.now()) {
  if (!dateInput) return 0;
  const targetMs = new Date(dateInput).getTime();
  if (Number.isNaN(targetMs)) return 0;
  return Math.max(0, Math.floor((nowMs - targetMs) / (24 * 3600 * 1000)));
}

export function overdueDaysSince(dueDateInput, nowMs = Date.now()) {
  if (!dueDateInput) return 0;
  const dueMs = new Date(dueDateInput).getTime();
  if (Number.isNaN(dueMs) || dueMs >= nowMs) return 0;
  return Math.max(0, Math.floor((nowMs - dueMs) / (24 * 3600 * 1000)));
}

/**
 * Mengembalikan Date awal hari ini (00:00:00.000) dalam zona waktu WIB (Asia/Jakarta).
 */
export function startOfTodayWIB(now = new Date()) {
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return new Date(`${dateStr}T00:00:00+07:00`);
}

export function startOfYesterdayWIB(now = new Date()) {
  const todayStart = startOfTodayWIB(now);
  return new Date(todayStart.getTime() - 24 * 3600 * 1000);
}

export function formatWibDateKey(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function getWibHour(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    hour12: false,
  }).format(d);
  const h = Number.parseInt(hourStr, 10);
  return h === 24 ? 0 : h;
}

export function resolvePeriodStart(period = 'all') {
  const key = String(period || 'all').toLowerCase().trim();
  const now = new Date();
  if (key === 'today') return startOfTodayWIB(now);
  if (key === 'yesterday') return startOfYesterdayWIB(now);
  if (key === '7d' || key === 'week') {
    return new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  }
  if (key === '30d') {
    return new Date(now.getTime() - 30 * 24 * 3600 * 1000);
  }
  if (key === 'month') {
    return new Date(now.getTime() - 31 * 24 * 3600 * 1000);
  }
  return null;
}

export function serializeSupplierSummary(supplier) {
  if (!isActiveRealSupplier(supplier)) return null;
  return {
    id: supplier.id,
    name: supplier.name,
    whatsappNumber: supplier.whatsappNumber,
    phone: supplier.whatsappNumber,
    specialtyCategories: Array.isArray(supplier.specialtyCategories)
      ? supplier.specialtyCategories
      : [],
  };
}

export function serializePriceHistoryEntry(entry, product = null) {
  const packConversion = Math.max(1, Number(product?.packConversion ?? 1));
  const unitPrice = Number(entry.unitPrice ?? 0);
  const sellUnit = product?.unit || entry.unitLabel;
  const isPackLabel =
    product?.packUnit &&
    String(entry.unitLabel || '').toLowerCase() === String(product.packUnit).toLowerCase();
  const unitsPerPurchase = isPackLabel ? packConversion : 1;
  const pricePerSellUnit =
    unitsPerPurchase > 1 ? Math.round(unitPrice / unitsPerPurchase) : unitPrice;

  return {
    id: entry.id,
    productId: entry.productId,
    productName: formatProductDisplayName(product?.name, product?.variant),
    variant: product?.variant || '',
    unitLabel: entry.unitLabel,
    unitPrice,
    // Alias ramah FE (ProductsPage / RestockPage)
    purchaseUnit: entry.unitLabel,
    unitsPerPurchase,
    pricePerPurchaseUnit: unitPrice,
    sellUnit,
    pricePerSellUnit,
    purchaseOrderId: entry.purchaseOrderId || null,
    recordedAt: entry.recordedAt,
    updatedAt: entry.recordedAt,
  };
}

export function serializeSupplier(
  supplier,
  { productCount = 0, lastKnownPrices = [] } = {},
) {
  if (!supplier) return null;
  const specialtyCategories = Array.isArray(supplier.specialtyCategories)
    ? supplier.specialtyCategories
    : [];

  return {
    id: supplier.id,
    storeId: supplier.storeId,
    name: supplier.name,
    whatsappNumber: supplier.whatsappNumber,
    // Alias ramah FE
    phone: supplier.whatsappNumber,
    specialtyCategories,
    notes: supplier.notes || '',
    isActive: Boolean(supplier.isActive),
    productCount: Number(productCount),
    lastKnownPrices,
    createdAt: supplier.createdAt,
    updatedAt: supplier.updatedAt,
  };
}

export function serializeProduct(
  product,
  {
    supplier = null,
    sold14Days = 0,
    salesVelocityPerDay = null,
    similarity = undefined,
  } = {},
) {
  if (!product) return null;
  const aliases = Array.isArray(product.aliases) ? product.aliases : [];
  const sellPrice = Number(product.sellPrice ?? 0);
  const costPrice = Number(product.costPrice ?? 0);
  const stock = Number(product.stock ?? 0);
  const minStock = Number(product.minStock ?? 0);
  const packConversion = Math.max(1, Number(product.packConversion ?? 1));
  const safeSupplier = serializeSupplierSummary(supplier);
  const safeSold14Days = Number(sold14Days ?? 0);
  const velocity =
    salesVelocityPerDay !== null && salesVelocityPerDay !== undefined
      ? Number(salesVelocityPerDay)
      : Number((safeSold14Days / 14).toFixed(2));

  const serialized = {
    id: product.id,
    storeId: product.storeId,
    sku: product.sku,
    name: product.name,
    variant: product.variant || '',
    displayName: formatProductDisplayName(product.name, product.variant),
    aliases,
    // Alias ramah FE
    alias: formatAliasesString(aliases),
    category: product.category,
    unit: product.unit,
    sellUnit: product.unit,
    packUnit: product.packUnit || null,
    purchaseUnit: product.packUnit || product.unit,
    packConversion,
    unitsPerPurchase: packConversion,
    sellPrice,
    costPrice,
    margin: sellPrice - costPrice,
    stock,
    minStock,
    stockStatus: computeStockStatus(stock, minStock),
    defaultSupplierId: safeSupplier ? safeSupplier.id : null,
    supplierId: safeSupplier ? safeSupplier.id : null,
    supplierName: safeSupplier ? safeSupplier.name : null,
    supplier: safeSupplier,
    sold14Days: safeSold14Days,
    salesVelocityPerDay: velocity,
    isActive: Boolean(product.isActive),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };

  if (similarity !== undefined) {
    serialized.similarity = Number(Number(similarity).toFixed(3));
  }

  return serialized;
}

export function serializeStockOpname(row, product = null) {
  if (!row) return null;
  const difference = Number(row.difference ?? 0);

  return {
    id: row.id,
    storeId: row.storeId,
    productId: row.productId,
    productName: formatProductDisplayName(product?.name, product?.variant),
    variant: product?.variant || '',
    sku: product?.sku || '',
    unit: product?.unit || '',
    sellUnit: product?.unit || '',
    systemStock: Number(row.systemStock ?? 0),
    physicalStock: Number(row.physicalStock ?? 0),
    difference,
    diff: difference,
    reason: row.reason || '',
    source: row.source,
    createdAt: row.createdAt,
  };
}

export function serializeTransactionItem(item) {
  if (!item) return null;
  return {
    id: item.id,
    transactionId: item.transactionId,
    productId: item.productId,
    productNameSnapshot: item.productNameSnapshot,
    productName: item.productNameSnapshot,
    unitSnapshot: item.unitSnapshot,
    unit: item.unitSnapshot,
    sellUnit: item.unitSnapshot,
    qty: Number(item.qty ?? 0),
    sellPrice: Number(item.sellPrice ?? 0),
    costPrice: Number(item.costPrice ?? 0),
    subtotal: Number(item.subtotal ?? 0),
  };
}

export function deriveDisplayTransactionType(trx, items = []) {
  if (trx.type === 'kasbon_payment') return 'kasbon_payment';
  if (trx.paymentMethod === 'kasbon') {
    return items.length === 0 ? 'kasbon_money' : 'sale_kasbon';
  }
  return 'sale_cash';
}

export function deriveDisplayTransactionStatus(trx) {
  if (trx.status === 'dibatalkan') return 'cancelled';
  if (trx.isCorrected) return 'corrected';
  return 'completed';
}

export function serializeTransaction(trx, { items = [], customer = null } = {}) {
  if (!trx) return null;
  const serializedItems = items.map(serializeTransactionItem);
  const totalAmount = Number(trx.totalAmount ?? 0);
  const totalCost = Number(trx.totalCost ?? 0);
  const paidAmount = Number(trx.paidAmount ?? 0);
  const remainingAmount =
    trx.type === 'sale' &&
    trx.paymentMethod === 'kasbon' &&
    trx.status !== 'dibatalkan'
      ? Math.max(0, totalAmount - paidAmount)
      : 0;

  return {
    id: trx.id,
    storeId: trx.storeId,
    transactionCode: trx.transactionCode,
    // Alias ramah FE
    code: trx.transactionCode,
    customerId: trx.customerId || null,
    customerName: customer?.name || null,
    customer: customer
      ? {
          id: customer.id,
          name: customer.name,
          phone: customer.phone || '',
        }
      : null,
    type: trx.type,
    displayType: deriveDisplayTransactionType(trx, serializedItems),
    paymentMethod: trx.paymentMethod,
    status: trx.status,
    displayStatus: deriveDisplayTransactionStatus(trx),
    totalAmount,
    totalCost,
    totalProfit: trx.type === 'sale' ? totalAmount - totalCost : 0,
    paidAmount,
    remainingAmount,
    dueDate: trx.dueDate || null,
    isCorrected: Boolean(trx.isCorrected),
    source: trx.source,
    notes: trx.notes || '',
    note: trx.notes || '',
    cancelReason: trx.cancelReason || null,
    cancelledAt: trx.cancelledAt || null,
    lastRemindedAt: trx.lastRemindedAt || null,
    items: serializedItems,
    createdAt: trx.createdAt,
    updatedAt: trx.updatedAt,
  };
}

export function summarizeKasbonNote(trx, items = []) {
  if (Array.isArray(items) && items.length > 0) {
    return items
      .map((item) => `${item.productNameSnapshot} (${item.qty}x)`)
      .join(', ');
  }
  return trx.notes || 'Kasbon uang tunai';
}

export function serializePurchaseOrderItem(item, product = null) {
  if (!item) return null;
  const qtyPacks = Number(item.qtyPacks ?? 0);
  const receivedQtyPacks = Number(item.receivedQtyPacks ?? 0);
  const qtyBaseUnits = Number(item.qtyBaseUnits ?? 0);
  const unit = product?.unit || 'pcs';
  const normUnit = (v) => {
    const s = String(v || '').trim().toLowerCase();
    return s === 'buah' || s === 'biji' || s === 'pc' ? 'pcs' : s;
  };
  const derivedConversion =
    qtyPacks > 0 && qtyBaseUnits > 0
      ? Math.max(1, Math.round(qtyBaseUnits / qtyPacks))
      : 1;
  const packMatchesProductPack =
    Boolean(product?.packUnit) &&
    normUnit(item.packUnit) === normUnit(product.packUnit);
  const packConversion =
    normUnit(item.packUnit) === normUnit(unit)
      ? 1
      : derivedConversion > 1
        ? derivedConversion
        : packMatchesProductPack
          ? Math.max(1, Number(product?.packConversion ?? 1))
          : 1;
  const conversionUnknown =
    Boolean(item.packUnit) &&
    normUnit(item.packUnit) !== normUnit(unit) &&
    packConversion <= 1;
  const refUnitPrice =
    item.refUnitPrice !== null && item.refUnitPrice !== undefined
      ? Number(item.refUnitPrice)
      : null;
  const actualUnitPrice =
    item.actualUnitPrice !== null && item.actualUnitPrice !== undefined
      ? Number(item.actualUnitPrice)
      : null;

  return {
    id: item.id,
    purchaseOrderId: item.purchaseOrderId,
    productId: item.productId,
    productName: formatProductDisplayName(product?.name, product?.variant),
    variant: product?.variant || '',
    sku: product?.sku || '',
    unit,
    sellUnit: unit,
    qtyPacks,
    qtyOrdered: qtyPacks,
    packUnit: item.packUnit,
    purchaseUnit: item.packUnit,
    packConversion,
    unitsPerPurchase: packConversion,
    conversionUnknown,
    qtyBaseUnits,
    receivedQtyPacks,
    qtyReceived: receivedQtyPacks,
    refUnitPrice,
    unitPriceEstimate: refUnitPrice ?? 0,
    actualUnitPrice,
    unitPriceActual: actualUnitPrice,
  };
}

export function serializePurchaseOrder(po, { supplier = null, items = [] } = {}) {
  if (!po) return null;
  const anyReceived = items.some((it) => Number(it.receivedQtyPacks || 0) > 0);
  const anyRemaining = items.some(
    (it) => Number(it.receivedQtyPacks || 0) < Number(it.qtyPacks || 0),
  );
  const isPartial = po.status === 'sent' && anyReceived && anyRemaining;

  const displayStatus =
    po.status === 'draft'
      ? 'draft'
      : po.status === 'received'
        ? 'completed'
        : po.status === 'cancelled'
          ? 'cancelled'
          : isPartial
            ? 'partial'
            : 'waiting';

  const isDirectMarket =
    supplier &&
    !isActiveRealSupplier(supplier) &&
    supplier.name === 'Beli di pasar / toko';

  return {
    id: po.id,
    storeId: po.storeId,
    poCode: po.poCode,
    code: po.poCode,
    supplierId: po.supplierId,
    supplierName: supplier?.name || '',
    supplierPhone: isDirectMarket ? '' : supplier?.whatsappNumber || '',
    supplier: supplier
      ? {
          id: supplier.id,
          name: supplier.name,
          whatsappNumber: supplier.whatsappNumber,
          phone: isDirectMarket ? '' : supplier.whatsappNumber,
          isActive: Boolean(supplier.isActive),
        }
      : null,
    status: po.status,
    displayStatus,
    isPartial,
    source: isDirectMarket ? 'direct' : 'agent',
    estimatedTotal:
      po.estimatedTotal !== null && po.estimatedTotal !== undefined
        ? Number(po.estimatedTotal)
        : null,
    actualTotal:
      po.actualTotal !== null && po.actualTotal !== undefined
        ? Number(po.actualTotal)
        : null,
    waMessageDraft: po.waMessageDraft || '',
    waMessage: po.waMessageDraft || '',
    waModeUsed: po.waModeUsed,
    waStatus:
      po.status === 'draft'
        ? null
        : po.waModeUsed === 'real'
          ? 'sent'
          : 'simulated',
    sentAt: po.sentAt || null,
    receivedAt: po.receivedAt || null,
    items,
    createdAt: po.createdAt,
    updatedAt: po.updatedAt,
  };
}

export function serializeAuditLog(row) {
  if (!row) return null;
  const payloadAfter =
    row.payloadAfter && typeof row.payloadAfter === 'object'
      ? row.payloadAfter
      : null;
  const actionPayload =
    row.actionPayload && typeof row.actionPayload === 'object'
      ? row.actionPayload
      : {};

  return {
    id: row.id,
    storeId: row.storeId,
    actionSummary: row.actionSummary,
    summary: row.actionSummary,
    toolName: row.toolName || '',
    referenceCode: row.referenceCode || null,
    inputSource: row.inputSource,
    triggerType: row.inputSource,
    rawPrompt: row.rawPrompt || '',
    inputTranscript: row.rawPrompt || '',
    riskLevel: row.riskLevel,
    approvalMethod: row.approvalMethod,
    status: row.status,
    reasoning: row.reasoning || '',
    agentReasoning: row.reasoning || '',
    actionPayload,
    expiresAt: row.expiresAt || null,
    payloadBefore: row.payloadBefore ?? null,
    payloadAfter: row.payloadAfter ?? null,
    executionResult: payloadAfter?.executionResult || '',
    relatedEntityType: payloadAfter?.relatedEntityType || null,
    relatedEntityId: payloadAfter?.relatedEntityId || null,
    createdAt: row.createdAt,
  };
}

export function serializeWaSandboxMessage(row) {
  if (!row) return null;
  return {
    id: row.id,
    storeId: row.storeId,
    recipientName: row.recipientName,
    recipientPhone: row.recipientPhone,
    messageType: row.messageType,
    type: row.messageType,
    referenceId: row.referenceId || null,
    relatedId: row.referenceId || null,
    messageBody: row.messageBody,
    message: row.messageBody,
    status: row.status,
    createdAt: row.createdAt,
    sentAt: row.createdAt,
  };
}
