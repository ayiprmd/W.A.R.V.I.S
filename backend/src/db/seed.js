import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { and, count, eq, inArray, or } from 'drizzle-orm';
import { db, pool } from './index.js';
import {
  agentAuditLogs,
  customers,
  kasbonPayments,
  products,
  purchaseOrderItems,
  purchaseOrders,
  stockOpnames,
  stores,
  supplierPriceHistory,
  suppliers,
  transactionItems,
  transactions,
  users,
  waSandboxMessages,
} from './schema.js';

export const DEMO_ACCOUNT = {
  name: 'Pak Budi Santoso',
  email: 'budi@warungberkah.id',
  password: 'password123',
  pin: '123456',
  storeName: 'Warung Berkah Jaya',
  address: 'Jl. Melati No. 18, Kebayoran Lama, Jakarta Selatan',
  adminWaNumber: '6281234567890',
  waMode: 'sandbox',
  ttsProvider: 'elevenlabs',
  ttsAutoPlay: true,
};

// UUID deterministik khusus data demo agar idempoten dan mudah direferensikan.
export const DEMO_IDS = {
  user: '10000000-0000-4000-8000-000000000001',
  store: '20000000-0000-4000-8000-000000000001',
  suppliers: {
    tirta: '30000000-0000-4000-8000-000000000001',
    makmur: '30000000-0000-4000-8000-000000000002',
    nusantara: '30000000-0000-4000-8000-000000000003',
    directMarket: '30000000-0000-4000-8000-000000000004',
  },
  products: {
    aqua600: '40000000-0000-4000-8000-000000000001',
    aqua1000: '40000000-0000-4000-8000-000000000002',
    indomieGoreng: '40000000-0000-4000-8000-000000000003',
    bimoli1l: '40000000-0000-4000-8000-000000000004',
    surya16: '40000000-0000-4000-8000-000000000005',
    gula1kg: '40000000-0000-4000-8000-000000000006',
    kapalApi: '40000000-0000-4000-8000-000000000007',
    nabati250: '40000000-0000-4000-8000-000000000008',
    nabati500: '40000000-0000-4000-8000-000000000009',
    tehPucuk: '40000000-0000-4000-8000-000000000010',
    kopiX: '40000000-0000-4000-8000-000000000011',
    bateraiAbc: '40000000-0000-4000-8000-000000000012',
  },
  customers: {
    siti: '50000000-0000-4000-8000-000000000001',
    dedi: '50000000-0000-4000-8000-000000000002',
    joko: '50000000-0000-4000-8000-000000000003',
    ratna: '50000000-0000-4000-8000-000000000004',
    hendra: '50000000-0000-4000-8000-000000000005',
  },
  transactions: {
    today01: '60000000-0000-4000-8000-000000000001',
    today02: '60000000-0000-4000-8000-000000000002',
    today03: '60000000-0000-4000-8000-000000000003',
    today04: '60000000-0000-4000-8000-000000000004',
    today05: '60000000-0000-4000-8000-000000000005',
    today06: '60000000-0000-4000-8000-000000000006',
    today07: '60000000-0000-4000-8000-000000000007',
    yest01: '60000000-0000-4000-8000-000000000008',
    yest02: '60000000-0000-4000-8000-000000000009',
    kasbon101: '60000000-0000-4000-8000-000000000101',
    kasbon102: '60000000-0000-4000-8000-000000000102',
    kasbon103: '60000000-0000-4000-8000-000000000103',
    kasbon104: '60000000-0000-4000-8000-000000000104',
    kasbon105: '60000000-0000-4000-8000-000000000105',
  },
  kasbonPayments: {
    pay001: '70000000-0000-4000-8000-000000000001',
    pay002: '70000000-0000-4000-8000-000000000002',
  },
  purchaseOrders: {
    po0142: '80000000-0000-4000-8000-000000000142',
    po0141: '80000000-0000-4000-8000-000000000141',
    po0139: '80000000-0000-4000-8000-000000000139',
    po0137: '80000000-0000-4000-8000-000000000137',
  },
  stockOpnames: {
    opnTehPucuk: '90000000-0000-4000-8000-000000000012',
  },
  waMessages: {
    wa001: 'a0000000-0000-4000-8000-000000000001',
    wa002: 'a0000000-0000-4000-8000-000000000002',
  },
  auditLogs: {
    log001: 'b0000000-0000-4000-8000-000000000001',
    log002: 'b0000000-0000-4000-8000-000000000002',
    log003: 'b0000000-0000-4000-8000-000000000003',
    log004: 'b0000000-0000-4000-8000-000000000004',
    log005: 'b0000000-0000-4000-8000-000000000005',
  },
};

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 3600 * 1000);
}

function daysAgo(days, hourOffset = 2) {
  return new Date(Date.now() - (days * 24 + hourOffset) * 3600 * 1000);
}

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 3600 * 1000);
}

function buildDemoFixtures(storeId) {
  const S = DEMO_IDS.suppliers;
  const P = DEMO_IDS.products;
  const C = DEMO_IDS.customers;
  const T = DEMO_IDS.transactions;
  const PO = DEMO_IDS.purchaseOrders;

  const supplierRows = [
    {
      id: S.tirta,
      storeId,
      name: 'Agen Tirta Jaya',
      whatsappNumber: '6281234567801',
      specialtyCategories: ['Air Mineral', 'Minuman Kemasan'],
      notes: 'Kirim setiap pagi jam 09.00, minimal order 2 dus.',
      isActive: true,
    },
    {
      id: S.makmur,
      storeId,
      name: 'Grosir Sumber Makmur',
      whatsappNumber: '6281234567802',
      specialtyCategories: ['Sembako', 'Makanan Ringan'],
      notes: 'Pasar Induk Blok B No. 14. Bisa bayar transfer atau tunai saat antar.',
      isActive: true,
    },
    {
      id: S.nusantara,
      storeId,
      name: 'Distributor Nusantara',
      whatsappNumber: '6281234567803',
      specialtyCategories: ['Rokok', 'Minuman Kemasan'],
      notes: 'Sales keliling tiap Selasa dan Jumat, bisa pesan via WA.',
      isActive: true,
    },
    {
      // Sentinel non-aktif untuk PO pembelian langsung tanpa supplier (FK purchase_orders.supplier_id NOT NULL)
      id: S.directMarket,
      storeId,
      name: 'Beli di pasar / toko',
      whatsappNumber: '-',
      specialtyCategories: [],
      notes: 'Entitas sistem untuk pembelian langsung di pasar/toko tanpa pesanan WA.',
      isActive: false,
    },
  ];

  const productRows = [
    {
      id: P.aqua600,
      storeId,
      defaultSupplierId: S.tirta,
      sku: 'SKU-AQA-600',
      name: 'Aqua 600ml',
      variant: '600ml',
      aliases: ['aqua tanggung', 'aqua sedang', 'air mineral'],
      category: 'Air Mineral',
      unit: 'botol',
      packUnit: 'dus',
      packConversion: 24,
      costPrice: 1750,
      sellPrice: 3000,
      stock: 18,
      minStock: 24,
      isActive: true,
    },
    {
      id: P.aqua1000,
      storeId,
      defaultSupplierId: S.tirta,
      sku: 'SKU-AQA-1000',
      name: 'Aqua 1L',
      variant: '1 liter',
      aliases: ['aqua besar', 'aqua literan'],
      category: 'Air Mineral',
      unit: 'botol',
      packUnit: 'dus',
      packConversion: 12,
      costPrice: 3500,
      sellPrice: 5000,
      stock: 22,
      minStock: 12,
      isActive: true,
    },
    {
      id: P.indomieGoreng,
      storeId,
      defaultSupplierId: S.makmur,
      sku: 'SKU-IND-GRG',
      name: 'Indomie Goreng',
      variant: '85g Original',
      aliases: ['indomi', 'mie goreng'],
      category: 'Sembako',
      unit: 'bungkus',
      packUnit: 'dus',
      packConversion: 40,
      costPrice: 2700,
      sellPrice: 3500,
      stock: 64,
      minStock: 20,
      isActive: true,
    },
    {
      id: P.bimoli1l,
      storeId,
      defaultSupplierId: S.makmur,
      sku: 'SKU-BML-1L',
      name: 'Minyak Goreng Bimoli 1L',
      variant: '1 liter pouch',
      aliases: ['bimoli', 'minyak goreng', 'minyak kemasan'],
      category: 'Sembako',
      unit: 'pouch',
      packUnit: 'dus',
      packConversion: 12,
      costPrice: 17000,
      sellPrice: 19500,
      stock: 4,
      minStock: 8,
      isActive: true,
    },
    {
      id: P.surya16,
      storeId,
      defaultSupplierId: S.nusantara,
      sku: 'SKU-SRY-16',
      name: 'Rokok Surya 16',
      variant: 'Isi 16 batang',
      aliases: ['surya', 'gudang garam surya', 'surya besar'],
      category: 'Rokok',
      unit: 'bungkus',
      packUnit: 'slop',
      packConversion: 10,
      costPrice: 31500,
      sellPrice: 35000,
      stock: 6,
      minStock: 10,
      isActive: true,
    },
    {
      id: P.gula1kg,
      storeId,
      defaultSupplierId: S.makmur,
      sku: 'SKU-GLA-1KG',
      name: 'Gula Pasir 1kg',
      variant: '1 kg curah',
      aliases: ['gula', 'gula putih'],
      category: 'Sembako',
      unit: 'kg',
      packUnit: 'karung',
      packConversion: 50,
      costPrice: 15500,
      sellPrice: 17500,
      stock: 19,
      minStock: 10,
      isActive: true,
    },
    {
      id: P.kapalApi,
      storeId,
      defaultSupplierId: S.nusantara,
      sku: 'SKU-KPA-SPC',
      name: 'Kopi Kapal Api Special',
      variant: '1 renceng (10 sachet)',
      aliases: ['kapal api', 'kopi hitam'],
      category: 'Minuman Kemasan',
      unit: 'renceng',
      packUnit: 'dus',
      packConversion: 12,
      costPrice: 14000,
      sellPrice: 16500,
      stock: 0,
      minStock: 6,
      isActive: true,
    },
    {
      id: P.nabati250,
      storeId,
      defaultSupplierId: S.makmur,
      sku: 'SKU-NBT-250',
      name: 'Nabati Keju 250g',
      variant: '250 gram',
      aliases: ['nabati kecil', 'wafer nabati'],
      category: 'Makanan Ringan',
      unit: 'pcs',
      packUnit: 'dus',
      packConversion: 20,
      costPrice: 2000,
      sellPrice: 3000,
      stock: 36,
      minStock: 15,
      isActive: true,
    },
    {
      id: P.nabati500,
      storeId,
      defaultSupplierId: S.makmur,
      sku: 'SKU-NBT-500',
      name: 'Nabati Keju 500g',
      variant: '500 gram',
      aliases: ['nabati besar', 'nabati keju'],
      category: 'Makanan Ringan',
      unit: 'pcs',
      packUnit: 'dus',
      packConversion: 20,
      costPrice: 2400,
      sellPrice: 3500,
      stock: 15,
      minStock: 20,
      isActive: true,
    },
    {
      id: P.tehPucuk,
      storeId,
      defaultSupplierId: S.tirta,
      sku: 'SKU-TPC-350',
      name: 'Teh Pucuk 350ml',
      variant: '350ml',
      aliases: ['teh pucuk', 'pucuk harum'],
      category: 'Minuman Kemasan',
      unit: 'botol',
      packUnit: 'dus',
      packConversion: 24,
      costPrice: 2500,
      sellPrice: 3500,
      stock: 15,
      minStock: 24,
      isActive: true,
    },
    {
      id: P.kopiX,
      storeId,
      defaultSupplierId: S.nusantara,
      sku: 'SKU-KPX-01',
      name: 'Kopi Sachet X',
      variant: '20g sachet',
      aliases: ['kopi x'],
      category: 'Minuman Kemasan',
      unit: 'pcs',
      packUnit: 'renceng',
      packConversion: 10,
      costPrice: 1200,
      sellPrice: 2000,
      stock: 18,
      minStock: 5,
      isActive: true,
    },
    {
      id: P.bateraiAbc,
      storeId,
      defaultSupplierId: null,
      sku: 'SKU-ABC-AA',
      name: 'Baterai ABC AA',
      variant: 'Isi 2 (pasang)',
      aliases: ['batre abc', 'baterai jam'],
      category: 'Lainnya',
      unit: 'pasang',
      packUnit: 'pak',
      packConversion: 12,
      costPrice: 4000,
      sellPrice: 6000,
      stock: 2,
      minStock: 6,
      isActive: true,
    },
  ];

  const purchaseOrderRows = [
    {
      id: PO.po0142,
      storeId,
      poCode: 'PO-2026-0142',
      supplierId: S.tirta,
      status: 'sent', // FE: 'waiting'
      estimatedTotal: 126000,
      actualTotal: null,
      waMessageDraft:
        'Halo Agen Tirta Jaya, saya dari Warung Berkah Jaya mau pesan:\n- Aqua 600ml: 3 dus (72 botol)\nMohon info total harga terbaru dan jadwal kirim ya. Terima kasih.',
      waModeUsed: 'sandbox',
      sentAt: hoursAgo(6),
      receivedAt: null,
      createdAt: hoursAgo(6),
      updatedAt: hoursAgo(6),
    },
    {
      id: PO.po0141,
      storeId,
      poCode: 'PO-2026-0141',
      supplierId: S.makmur,
      status: 'sent', // FE: 'partial' (tercermin dari receivedQtyPacks: 1 < qtyPacks: 2)
      estimatedTotal: 408000,
      actualTotal: 204000,
      waMessageDraft:
        'Halo Grosir Sumber Makmur, Warung Berkah Jaya pesan Minyak Goreng Bimoli 1L sebanyak 2 dus. Mohon konfirmasi kirimnya.',
      waModeUsed: 'sandbox',
      sentAt: daysAgo(1, 4),
      receivedAt: null,
      createdAt: daysAgo(1, 4),
      updatedAt: daysAgo(1, 2),
    },
    {
      id: PO.po0139,
      storeId,
      poCode: 'PO-2026-0139',
      supplierId: S.makmur,
      status: 'received', // FE: 'completed'
      estimatedTotal: 216000,
      actualTotal: 216000,
      waMessageDraft:
        'Halo Grosir Sumber Makmur, pesan Indomie Goreng 2 dus untuk Warung Berkah Jaya ya.',
      waModeUsed: 'sandbox',
      sentAt: daysAgo(3, 6),
      receivedAt: daysAgo(3, 1),
      createdAt: daysAgo(3, 6),
      updatedAt: daysAgo(3, 1),
    },
    {
      id: PO.po0137,
      storeId,
      poCode: 'PO-2026-0137',
      supplierId: S.directMarket,
      status: 'received', // FE: 'completed' (source: 'direct')
      estimatedTotal: 155000,
      actualTotal: 155000,
      waMessageDraft: 'Pembelian langsung di pasar / toko tanpa PO WhatsApp.',
      waModeUsed: 'sandbox',
      sentAt: daysAgo(5, 5),
      receivedAt: daysAgo(5, 5),
      createdAt: daysAgo(5, 5),
      updatedAt: daysAgo(5, 5),
    },
  ];

  const purchaseOrderItemRows = [
    {
      purchaseOrderId: PO.po0142,
      productId: P.aqua600,
      qtyPacks: 3,
      packUnit: 'dus',
      qtyBaseUnits: 72,
      receivedQtyPacks: 0,
      refUnitPrice: 42000,
      actualUnitPrice: null,
    },
    {
      purchaseOrderId: PO.po0141,
      productId: P.bimoli1l,
      qtyPacks: 2,
      packUnit: 'dus',
      qtyBaseUnits: 24,
      receivedQtyPacks: 1,
      refUnitPrice: 204000,
      actualUnitPrice: 204000,
    },
    {
      purchaseOrderId: PO.po0139,
      productId: P.indomieGoreng,
      qtyPacks: 2,
      packUnit: 'dus',
      qtyBaseUnits: 80,
      receivedQtyPacks: 2,
      refUnitPrice: 108000,
      actualUnitPrice: 108000,
    },
    {
      purchaseOrderId: PO.po0137,
      productId: P.gula1kg,
      qtyPacks: 10,
      packUnit: 'kg',
      qtyBaseUnits: 10,
      receivedQtyPacks: 10,
      refUnitPrice: 15500,
      actualUnitPrice: 15500,
    },
  ];

  const priceHistoryRows = [
    // Agen Tirta Jaya
    {
      storeId,
      supplierId: S.tirta,
      productId: P.aqua600,
      unitLabel: 'dus',
      unitPrice: 42000,
      purchaseOrderId: null,
      recordedAt: daysAgo(4),
    },
    {
      storeId,
      supplierId: S.tirta,
      productId: P.aqua1000,
      unitLabel: 'dus',
      unitPrice: 42000,
      purchaseOrderId: null,
      recordedAt: daysAgo(6),
    },
    {
      storeId,
      supplierId: S.tirta,
      productId: P.tehPucuk,
      unitLabel: 'dus',
      unitPrice: 60000,
      purchaseOrderId: null,
      recordedAt: daysAgo(5),
    },
    // Grosir Sumber Makmur
    {
      storeId,
      supplierId: S.makmur,
      productId: P.indomieGoreng,
      unitLabel: 'dus',
      unitPrice: 108000,
      purchaseOrderId: PO.po0139,
      recordedAt: daysAgo(3),
    },
    {
      storeId,
      supplierId: S.makmur,
      productId: P.bimoli1l,
      unitLabel: 'dus',
      unitPrice: 204000,
      purchaseOrderId: null,
      recordedAt: daysAgo(7),
    },
    {
      storeId,
      supplierId: S.makmur,
      productId: P.gula1kg,
      unitLabel: 'karung',
      unitPrice: 775000,
      purchaseOrderId: null,
      recordedAt: daysAgo(10),
    },
    {
      storeId,
      supplierId: S.makmur,
      productId: P.nabati500,
      unitLabel: 'dus',
      unitPrice: 48000,
      purchaseOrderId: null,
      recordedAt: daysAgo(5),
    },
    // Distributor Nusantara
    {
      storeId,
      supplierId: S.nusantara,
      productId: P.surya16,
      unitLabel: 'slop',
      unitPrice: 315000,
      purchaseOrderId: null,
      recordedAt: daysAgo(4),
    },
    {
      storeId,
      supplierId: S.nusantara,
      productId: P.kapalApi,
      unitLabel: 'dus',
      unitPrice: 168000,
      purchaseOrderId: null,
      recordedAt: daysAgo(8),
    },
  ];

  const customerRows = [
    {
      id: C.siti,
      storeId,
      name: 'Bu Siti',
      phone: '6281398765401',
      notes: 'Pelanggan tetap, sisa kasbon awal Rp 45.000 (sudah cicil Rp 10.000 pagi ini).',
      createdAt: daysAgo(30),
      updatedAt: hoursAgo(2.2),
    },
    {
      id: C.dedi,
      storeId,
      name: 'Mas Dedi',
      phone: null, // Sengaja kosong untuk skenario "Nomor WA belum ada"
      notes: 'Nomor WhatsApp belum tercatat.',
      createdAt: daysAgo(25),
      updatedAt: daysAgo(11),
    },
    {
      id: C.joko,
      storeId,
      name: 'Pak Joko',
      phone: '6281398765402',
      notes: 'Kasbon barang dan pinjaman uang kembalian.',
      createdAt: daysAgo(20),
      updatedAt: daysAgo(2),
    },
    {
      id: C.ratna,
      storeId,
      name: 'Bu Ratna',
      phone: '6281398765404',
      notes: 'Bayar akhir minggu.',
      createdAt: daysAgo(15),
      updatedAt: hoursAgo(2),
    },
    {
      id: C.hendra,
      storeId,
      name: 'Pak Hendra',
      phone: '6281398765405',
      notes: 'Kasbon sudah lunas penuh.',
      createdAt: daysAgo(28),
      updatedAt: daysAgo(1, 3),
    },
  ];

  const transactionRows = [
    {
      id: T.today01,
      storeId,
      transactionCode: 'TRX-2026-0412',
      customerId: null,
      type: 'sale',
      paymentMethod: 'tunai',
      status: 'lunas',
      totalAmount: 14000,
      totalCost: 9800,
      paidAmount: 14000,
      dueDate: null,
      isCorrected: false,
      source: 'voice',
      notes: null,
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: hoursAgo(0.4),
      updatedAt: hoursAgo(0.4),
    },
    {
      id: T.today02,
      storeId,
      transactionCode: 'TRX-2026-0411',
      customerId: null,
      type: 'sale',
      paymentMethod: 'tunai',
      status: 'lunas',
      totalAmount: 79000,
      totalCost: 68250,
      paidAmount: 79000,
      dueDate: null,
      isCorrected: false,
      source: 'voice',
      notes: null,
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: hoursAgo(1.2),
      updatedAt: hoursAgo(1.2),
    },
    {
      id: T.today03,
      storeId,
      transactionCode: 'TRX-2026-0410',
      customerId: C.ratna,
      type: 'sale',
      paymentMethod: 'kasbon',
      status: 'kasbon',
      totalAmount: 19500,
      totalCost: 17000,
      paidAmount: 0,
      dueDate: daysFromNow(5),
      isCorrected: false,
      source: 'voice',
      notes: 'Bayar akhir minggu',
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: hoursAgo(2.0),
      updatedAt: hoursAgo(2.0),
    },
    {
      id: T.today04,
      storeId,
      transactionCode: 'TRX-2026-0409',
      customerId: C.siti,
      type: 'kasbon_payment',
      paymentMethod: 'tunai',
      status: 'lunas',
      totalAmount: 10000,
      totalCost: 0,
      paidAmount: 10000,
      dueDate: null,
      isCorrected: false,
      source: 'voice',
      notes: 'Cicil kasbon pagi',
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: hoursAgo(2.2),
      updatedAt: hoursAgo(2.2),
    },
    {
      id: T.today05,
      storeId,
      transactionCode: 'TRX-2026-0408',
      customerId: null,
      type: 'sale',
      paymentMethod: 'tunai',
      status: 'lunas',
      totalAmount: 70000,
      totalCost: 58000,
      paidAmount: 70000,
      dueDate: null,
      isCorrected: true,
      source: 'voice',
      notes: 'Koreksi: Pembeli tambah 2 bungkus Indomie Goreng (Rp 63.000 -> Rp 70.000).',
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: hoursAgo(3.5),
      updatedAt: hoursAgo(3.2),
    },
    {
      id: T.today06,
      storeId,
      transactionCode: 'TRX-2026-0407',
      customerId: null,
      type: 'sale',
      paymentMethod: 'tunai',
      status: 'lunas',
      totalAmount: 30000,
      totalCost: 18500,
      paidAmount: 30000,
      dueDate: null,
      isCorrected: false,
      source: 'manual',
      notes: null,
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: hoursAgo(4.8),
      updatedAt: hoursAgo(4.8),
    },
    {
      id: T.today07,
      storeId,
      transactionCode: 'TRX-2026-0406',
      customerId: null,
      type: 'sale',
      paymentMethod: 'tunai',
      status: 'dibatalkan',
      totalAmount: 10000,
      totalCost: 7000,
      paidAmount: 0,
      dueDate: null,
      isCorrected: false,
      source: 'voice',
      notes: 'Pembeli batal jadi beli',
      cancelReason: 'Pembeli batal jadi beli',
      cancelledAt: hoursAgo(5.3),
      lastRemindedAt: null,
      createdAt: hoursAgo(5.4),
      updatedAt: hoursAgo(5.3),
    },
    {
      id: T.yest01,
      storeId,
      transactionCode: 'TRX-2026-0398',
      customerId: C.hendra,
      type: 'kasbon_payment',
      paymentMethod: 'tunai',
      status: 'lunas',
      totalAmount: 35000,
      totalCost: 0,
      paidAmount: 35000,
      dueDate: null,
      isCorrected: false,
      source: 'manual',
      notes: 'Lunas penuh',
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: daysAgo(8),
      createdAt: daysAgo(1, 3),
      updatedAt: daysAgo(1, 3),
    },
    {
      id: T.yest02,
      storeId,
      transactionCode: 'TRX-2026-0395',
      customerId: null,
      type: 'sale',
      paymentMethod: 'tunai',
      status: 'lunas',
      totalAmount: 268500,
      totalCost: 231000,
      paidAmount: 268500,
      dueDate: null,
      isCorrected: false,
      source: 'voice',
      notes: null,
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: daysAgo(1, 5),
      updatedAt: daysAgo(1, 5),
    },
    // Transaksi kasbon historis yang direferensikan di buku kasbon FE (trx-101 s/d trx-105)
    {
      id: T.kasbon101,
      storeId,
      transactionCode: 'TRX-2026-0301',
      customerId: C.siti,
      type: 'sale',
      paymentMethod: 'kasbon',
      status: 'kasbon',
      totalAmount: 37000,
      totalCost: 32500,
      paidAmount: 7000, // Sisa Rp 30.000
      dueDate: daysAgo(2),
      isCorrected: false,
      source: 'voice',
      notes: 'Minyak Goreng Bimoli 1L (1x), Gula Pasir 1kg (1x)',
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: daysAgo(3),
      createdAt: daysAgo(9),
      updatedAt: hoursAgo(2.2),
    },
    {
      id: T.kasbon102,
      storeId,
      transactionCode: 'TRX-2026-0302',
      customerId: C.siti,
      type: 'sale',
      paymentMethod: 'kasbon',
      status: 'kasbon',
      totalAmount: 17000,
      totalCost: 11950,
      paidAmount: 2000, // Sisa Rp 15.000 -> total sisa Bu Siti Rp 45.000
      dueDate: daysFromNow(2),
      isCorrected: false,
      source: 'voice',
      notes: 'Nabati Keju 500g (2x), Indomie Goreng (2x), Aqua 600ml (1x)',
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: daysAgo(3),
      createdAt: daysAgo(5),
      updatedAt: daysAgo(5),
    },
    {
      id: T.kasbon103,
      storeId,
      transactionCode: 'TRX-2026-0303',
      customerId: C.dedi,
      type: 'sale',
      paymentMethod: 'kasbon',
      status: 'kasbon',
      totalAmount: 28000,
      totalCost: 21000,
      paidAmount: 0, // Sisa Mas Dedi Rp 28.000 (>7 hari jatuh tempo)
      dueDate: daysAgo(4),
      isCorrected: false,
      source: 'voice',
      notes: 'Indomie Goreng (5x), Teh Pucuk 350ml (3x)',
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: daysAgo(11),
      updatedAt: daysAgo(11),
    },
    {
      id: T.kasbon104,
      storeId,
      transactionCode: 'TRX-2026-0304',
      customerId: C.joko,
      type: 'sale',
      paymentMethod: 'kasbon',
      status: 'kasbon',
      totalAmount: 60500,
      totalCost: 50750,
      paidAmount: 0,
      dueDate: daysFromNow(2),
      isCorrected: false,
      source: 'voice',
      notes: 'Rokok Surya 16 (1x), Kopi Kapal Api Special (1x), Aqua 600ml (3x)',
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: daysAgo(5),
      updatedAt: daysAgo(5),
    },
    {
      id: T.kasbon105,
      storeId,
      transactionCode: 'TRX-2026-0305',
      customerId: C.joko,
      type: 'sale',
      paymentMethod: 'kasbon',
      status: 'kasbon',
      totalAmount: 1500,
      totalCost: 0,
      paidAmount: 0, // Total sisa Pak Joko Rp 62.000
      dueDate: daysFromNow(5),
      isCorrected: false,
      source: 'manual',
      notes: 'Pinjam uang kembalian (kasbon uang)',
      cancelReason: null,
      cancelledAt: null,
      lastRemindedAt: null,
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
  ];

  const transactionItemRows = [
    // TRX-2026-0412 (today01)
    {
      transactionId: T.today01,
      productId: P.nabati500,
      productNameSnapshot: 'Nabati Keju 500g',
      unitSnapshot: 'pcs',
      qty: 2,
      sellPrice: 3500,
      costPrice: 2400,
      subtotal: 7000,
    },
    {
      transactionId: T.today01,
      productId: P.tehPucuk,
      productNameSnapshot: 'Teh Pucuk 350ml',
      unitSnapshot: 'botol',
      qty: 2,
      sellPrice: 3500,
      costPrice: 2500,
      subtotal: 7000,
    },
    // TRX-2026-0411 (today02)
    {
      transactionId: T.today02,
      productId: P.surya16,
      productNameSnapshot: 'Rokok Surya 16',
      unitSnapshot: 'bungkus',
      qty: 2,
      sellPrice: 35000,
      costPrice: 31500,
      subtotal: 70000,
    },
    {
      transactionId: T.today02,
      productId: P.aqua600,
      productNameSnapshot: 'Aqua 600ml',
      unitSnapshot: 'botol',
      qty: 3,
      sellPrice: 3000,
      costPrice: 1750,
      subtotal: 9000,
    },
    // TRX-2026-0410 (today03)
    {
      transactionId: T.today03,
      productId: P.bimoli1l,
      productNameSnapshot: 'Minyak Goreng Bimoli 1L',
      unitSnapshot: 'pouch',
      qty: 1,
      sellPrice: 19500,
      costPrice: 17000,
      subtotal: 19500,
    },
    // TRX-2026-0408 (today05)
    {
      transactionId: T.today05,
      productId: P.indomieGoreng,
      productNameSnapshot: 'Indomie Goreng',
      unitSnapshot: 'bungkus',
      qty: 10,
      sellPrice: 3500,
      costPrice: 2700,
      subtotal: 35000,
    },
    {
      transactionId: T.today05,
      productId: P.gula1kg,
      productNameSnapshot: 'Gula Pasir 1kg',
      unitSnapshot: 'kg',
      qty: 2,
      sellPrice: 17500,
      costPrice: 15500,
      subtotal: 35000,
    },
    // TRX-2026-0407 (today06)
    {
      transactionId: T.today06,
      productId: P.aqua600,
      productNameSnapshot: 'Aqua 600ml',
      unitSnapshot: 'botol',
      qty: 6,
      sellPrice: 3000,
      costPrice: 1750,
      subtotal: 18000,
    },
    {
      transactionId: T.today06,
      productId: P.nabati250,
      productNameSnapshot: 'Nabati Keju 250g',
      unitSnapshot: 'pcs',
      qty: 4,
      sellPrice: 3000,
      costPrice: 2000,
      subtotal: 12000,
    },
    // TRX-2026-0406 (today07 - dibatalkan)
    {
      transactionId: T.today07,
      productId: P.aqua1000,
      productNameSnapshot: 'Aqua 1L',
      unitSnapshot: 'botol',
      qty: 2,
      sellPrice: 5000,
      costPrice: 3500,
      subtotal: 10000,
    },
    // TRX-2026-0395 (yest02)
    {
      transactionId: T.yest02,
      productId: P.indomieGoreng,
      productNameSnapshot: 'Indomie Goreng',
      unitSnapshot: 'bungkus',
      qty: 20,
      sellPrice: 3500,
      costPrice: 2700,
      subtotal: 70000,
    },
    {
      transactionId: T.yest02,
      productId: P.bimoli1l,
      productNameSnapshot: 'Minyak Goreng Bimoli 1L',
      unitSnapshot: 'pouch',
      qty: 3,
      sellPrice: 19500,
      costPrice: 17000,
      subtotal: 58500,
    },
    {
      transactionId: T.yest02,
      productId: P.surya16,
      productNameSnapshot: 'Rokok Surya 16',
      unitSnapshot: 'bungkus',
      qty: 4,
      sellPrice: 35000,
      costPrice: 31500,
      subtotal: 140000,
    },
    // TRX-2026-0301 (kasbon101 - Bu Siti)
    {
      transactionId: T.kasbon101,
      productId: P.bimoli1l,
      productNameSnapshot: 'Minyak Goreng Bimoli 1L',
      unitSnapshot: 'pouch',
      qty: 1,
      sellPrice: 19500,
      costPrice: 17000,
      subtotal: 19500,
    },
    {
      transactionId: T.kasbon101,
      productId: P.gula1kg,
      productNameSnapshot: 'Gula Pasir 1kg',
      unitSnapshot: 'kg',
      qty: 1,
      sellPrice: 17500,
      costPrice: 15500,
      subtotal: 17500,
    },
    // TRX-2026-0302 (kasbon102 - Bu Siti)
    {
      transactionId: T.kasbon102,
      productId: P.nabati500,
      productNameSnapshot: 'Nabati Keju 500g',
      unitSnapshot: 'pcs',
      qty: 2,
      sellPrice: 3500,
      costPrice: 2400,
      subtotal: 7000,
    },
    {
      transactionId: T.kasbon102,
      productId: P.indomieGoreng,
      productNameSnapshot: 'Indomie Goreng',
      unitSnapshot: 'bungkus',
      qty: 2,
      sellPrice: 3500,
      costPrice: 2700,
      subtotal: 7000,
    },
    {
      transactionId: T.kasbon102,
      productId: P.aqua600,
      productNameSnapshot: 'Aqua 600ml',
      unitSnapshot: 'botol',
      qty: 1,
      sellPrice: 3000,
      costPrice: 1750,
      subtotal: 3000,
    },
    // TRX-2026-0303 (kasbon103 - Mas Dedi)
    {
      transactionId: T.kasbon103,
      productId: P.indomieGoreng,
      productNameSnapshot: 'Indomie Goreng',
      unitSnapshot: 'bungkus',
      qty: 5,
      sellPrice: 3500,
      costPrice: 2700,
      subtotal: 17500,
    },
    {
      transactionId: T.kasbon103,
      productId: P.tehPucuk,
      productNameSnapshot: 'Teh Pucuk 350ml',
      unitSnapshot: 'botol',
      qty: 3,
      sellPrice: 3500,
      costPrice: 2500,
      subtotal: 10500,
    },
    // TRX-2026-0304 (kasbon104 - Pak Joko)
    {
      transactionId: T.kasbon104,
      productId: P.surya16,
      productNameSnapshot: 'Rokok Surya 16',
      unitSnapshot: 'bungkus',
      qty: 1,
      sellPrice: 35000,
      costPrice: 31500,
      subtotal: 35000,
    },
    {
      transactionId: T.kasbon104,
      productId: P.kapalApi,
      productNameSnapshot: 'Kopi Kapal Api Special',
      unitSnapshot: 'renceng',
      qty: 1,
      sellPrice: 16500,
      costPrice: 14000,
      subtotal: 16500,
    },
    {
      transactionId: T.kasbon104,
      productId: P.aqua600,
      productNameSnapshot: 'Aqua 600ml',
      unitSnapshot: 'botol',
      qty: 3,
      sellPrice: 3000,
      costPrice: 1750,
      subtotal: 9000,
    },
  ];

  const kasbonPaymentRows = [
    {
      id: DEMO_IDS.kasbonPayments.pay001,
      storeId,
      customerId: C.siti,
      transactionId: T.today04,
      amount: 10000,
      source: 'voice',
      notes: 'Cicil kasbon pagi',
      paidAt: hoursAgo(2.2),
    },
    {
      id: DEMO_IDS.kasbonPayments.pay002,
      storeId,
      customerId: C.hendra,
      transactionId: T.yest01,
      amount: 35000,
      source: 'manual',
      notes: 'Lunas penuh',
      paidAt: daysAgo(1, 3),
    },
  ];

  const stockOpnameRows = [
    {
      id: DEMO_IDS.stockOpnames.opnTehPucuk,
      storeId,
      productId: P.tehPucuk,
      systemStock: 17,
      physicalStock: 15,
      difference: -2,
      reason: 'forgot_sale',
      source: 'manual',
      createdAt: daysAgo(2, 3),
    },
  ];

  const waSandboxRows = [
    {
      id: DEMO_IDS.waMessages.wa001,
      storeId,
      recipientName: 'Agen Tirta Jaya',
      recipientPhone: '6281234567801',
      messageType: 'restock_po',
      referenceId: 'PO-2026-0142',
      messageBody:
        'Halo Agen Tirta Jaya, saya dari Warung Berkah Jaya mau pesan:\n- Aqua 600ml: 3 dus (72 botol)\nMohon info total harga terbaru dan jadwal kirim ya. Terima kasih.',
      status: 'sent_simulated',
      createdAt: hoursAgo(6),
    },
    {
      id: DEMO_IDS.waMessages.wa002,
      storeId,
      recipientName: 'Bu Siti',
      recipientPhone: '6281398765401',
      messageType: 'kasbon_reminder',
      referenceId: C.siti,
      messageBody:
        'Assalamualaikum Bu Siti, izin mengingatkan catatan kasbon di Warung Berkah Jaya sebesar Rp 55.000. Jika sudah sempat bisa mampir ke warung ya Bu. Terima kasih banyak.',
      status: 'sent_simulated',
      createdAt: daysAgo(3),
    },
  ];

  const auditLogRows = [
    {
      id: DEMO_IDS.auditLogs.log001,
      storeId,
      actionSummary: 'Mencatat penjualan tunai Nabati Keju 500g (2x) dan Teh Pucuk 350ml (2x)',
      toolName: 'recordSale',
      referenceCode: 'TRX-2026-0412',
      inputSource: 'voice',
      rawPrompt: 'Nabati keju gede dua sama teh pucuk dua tunai ya',
      riskLevel: 'low',
      approvalMethod: 'voice_ok',
      status: 'approved',
      reasoning:
        'Mencocokkan "nabati keju gede" ke Nabati Keju 500g dan "teh pucuk" ke Teh Pucuk 350ml. Stok mencukupi, total Rp 14.000.',
      actionPayload: {
        items: [
          { name: 'Nabati Keju 500g', qty: 2, subtotal: 7000 },
          { name: 'Teh Pucuk 350ml', qty: 2, subtotal: 7000 },
        ],
        totalAmount: 14000,
      },
      expiresAt: null,
      payloadBefore: null,
      payloadAfter: {
        executionResult: 'Transaksi TRX-2026-0412 tersimpan dan stok otomatis dipotong.',
        relatedEntityType: 'transaction',
        relatedEntityId: T.today01,
      },
      createdAt: hoursAgo(0.4),
    },
    {
      id: DEMO_IDS.auditLogs.log002,
      storeId,
      actionSummary: 'Mencatat cicilan kasbon Bu Siti sebesar Rp 10.000',
      toolName: 'recordKasbonPayment',
      referenceCode: 'TRX-2026-0409',
      inputSource: 'voice',
      rawPrompt: 'Bu Siti barusan bayar utang sepuluh ribu',
      riskLevel: 'low',
      approvalMethod: 'direct_click',
      status: 'approved',
      reasoning:
        'Ditemukan 1 pelanggan atas nama Bu Siti dengan sisa kasbon Rp 55.000. Setelah bayar Rp 10.000, sisa menjadi Rp 45.000.',
      actionPayload: {
        customerName: 'Bu Siti',
        beforeBalance: 55000,
        paidAmount: 10000,
        afterBalance: 45000,
      },
      expiresAt: null,
      payloadBefore: { balance: 55000 },
      payloadAfter: {
        balance: 45000,
        executionResult: 'Pelunasan sebagian tercatat pada kas masuk hari ini.',
        relatedEntityType: 'customer',
        relatedEntityId: C.siti,
      },
      createdAt: hoursAgo(2.2),
    },
    {
      id: DEMO_IDS.auditLogs.log003,
      storeId,
      actionSummary: 'Mengoreksi transaksi TRX-2026-0408 (Indomie Goreng 8 → 10 bungkus)',
      toolName: 'prepareTransactionCorrection',
      referenceCode: 'TRX-2026-0408',
      inputSource: 'text',
      rawPrompt: 'Koreksi transaksi Indomie tadi, harusnya 10 bungkus bukan 8',
      riskLevel: 'medium',
      approvalMethod: 'direct_click',
      status: 'approved',
      reasoning:
        'Perubahan jumlah Indomie Goreng dari 8 menjadi 10 mengurangi stok tambahan 2 bungkus dan menambah omzet +Rp 7.000.',
      actionPayload: {
        changes: [
          { item: 'Indomie Goreng', before: '8 bungkus', after: '10 bungkus' },
          { item: 'Total Omzet', before: 'Rp 63.000', after: 'Rp 70.000' },
        ],
        impact: ['Stok Indomie Goreng −2', 'Omzet +Rp 7.000'],
      },
      expiresAt: null,
      payloadBefore: { indomieQty: 8, totalAmount: 63000 },
      payloadAfter: {
        indomieQty: 10,
        totalAmount: 70000,
        executionResult: 'Stok dan omzet berhasil disesuaikan secara atomik.',
        relatedEntityType: 'transaction',
        relatedEntityId: T.today05,
      },
      createdAt: hoursAgo(3.2),
    },
    {
      id: DEMO_IDS.auditLogs.log004,
      storeId,
      actionSummary: 'Mengirim pesan WA pesanan restock PO-2026-0142 ke Agen Tirta Jaya',
      toolName: 'draftPurchaseOrder',
      referenceCode: 'PO-2026-0142',
      inputSource: 'text',
      rawPrompt: 'Stok Aqua 600ml menipis, carikan supplier dan buatkan draf pesanan restock',
      riskLevel: 'high',
      approvalMethod: 'pin_verified',
      status: 'approved',
      reasoning:
        'Aqua 600ml laku 14/hari dengan sisa 18 botol (±1 hari lagi). Agen Tirta Jaya cocok di sektor Air Mineral dengan harga terakhir Rp 42.000/dus.',
      actionPayload: {
        triggerType: 'proactive',
        poCode: 'PO-2026-0142',
        supplierName: 'Agen Tirta Jaya',
        phone: '6281234567801',
        estimatedTotal: 126000,
        waMode: 'sandbox',
      },
      expiresAt: null,
      payloadBefore: null,
      payloadAfter: {
        executionResult: 'PO tersimpan berstatus Menunggu Barang. Pesan WA masuk Simulasi Inbox.',
        relatedEntityType: 'purchase_order',
        relatedEntityId: PO.po0142,
      },
      createdAt: hoursAgo(6),
    },
    {
      id: DEMO_IDS.auditLogs.log005,
      storeId,
      actionSummary: 'Menolak penghapusan produk Kopi Sachet X',
      toolName: 'deleteProduct',
      referenceCode: 'SKU-KPX-01',
      inputSource: 'voice',
      rawPrompt: 'Hapus aja produk Kopi Sachet X',
      riskLevel: 'high',
      approvalMethod: 'direct_click',
      status: 'cancelled',
      reasoning: 'Permintaan hapus produk bersifat destruktif dan memerlukan verifikasi PIN.',
      actionPayload: {
        productId: P.kopiX,
        productName: 'Kopi Sachet X',
      },
      expiresAt: null,
      payloadBefore: null,
      payloadAfter: {
        executionResult: 'Dibatalkan oleh pemilik warung sebelum eksekusi.',
        relatedEntityType: 'product',
        relatedEntityId: P.kopiX,
      },
      createdAt: daysAgo(1, 2),
    },
  ];

  return {
    supplierRows,
    productRows,
    purchaseOrderRows,
    purchaseOrderItemRows,
    priceHistoryRows,
    customerRows,
    transactionRows,
    transactionItemRows,
    kasbonPaymentRows,
    stockOpnameRows,
    waSandboxRows,
    auditLogRows,
  };
}

async function ensureDemoOwnerAndStore(tx) {
  let [demoUser] = await tx
    .select()
    .from(users)
    .where(or(eq(users.id, DEMO_IDS.user), eq(users.email, DEMO_ACCOUNT.email)))
    .limit(1);

  if (!demoUser) {
    const passwordHash = await bcrypt.hash(DEMO_ACCOUNT.password, 10);
    [demoUser] = await tx
      .insert(users)
      .values({
        id: DEMO_IDS.user,
        name: DEMO_ACCOUNT.name,
        email: DEMO_ACCOUNT.email,
        phone: null,
        passwordHash,
        isOnboardingComplete: true,
      })
      .returning();
  }

  let [demoStore] = await tx
    .select()
    .from(stores)
    .where(
      or(
        eq(stores.id, DEMO_IDS.store),
        and(eq(stores.ownerId, demoUser.id), eq(stores.isDemo, true)),
      ),
    )
    .limit(1);

  if (!demoStore) {
    const pinHash = await bcrypt.hash(DEMO_ACCOUNT.pin, 10);
    [demoStore] = await tx
      .insert(stores)
      .values({
        id: DEMO_IDS.store,
        ownerId: demoUser.id,
        name: DEMO_ACCOUNT.storeName,
        address: DEMO_ACCOUNT.address,
        phone: DEMO_ACCOUNT.adminWaNumber,
        pinHash,
        isDemo: true,
        waMode: DEMO_ACCOUNT.waMode,
        ttsProvider: DEMO_ACCOUNT.ttsProvider,
        ttsAutoPlay: DEMO_ACCOUNT.ttsAutoPlay,
      })
      .returning();
  }

  return { demoUser, demoStore };
}

async function clearStoreChildren(tx, storeId) {
  const existingTransactions = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(eq(transactions.storeId, storeId));
  const transactionIds = existingTransactions.map((t) => t.id);

  const existingOrders = await tx
    .select({ id: purchaseOrders.id })
    .from(purchaseOrders)
    .where(eq(purchaseOrders.storeId, storeId));
  const purchaseOrderIds = existingOrders.map((po) => po.id);

  await tx.delete(agentAuditLogs).where(eq(agentAuditLogs.storeId, storeId));
  await tx.delete(waSandboxMessages).where(eq(waSandboxMessages.storeId, storeId));
  await tx.delete(stockOpnames).where(eq(stockOpnames.storeId, storeId));
  await tx.delete(supplierPriceHistory).where(eq(supplierPriceHistory.storeId, storeId));
  await tx.delete(kasbonPayments).where(eq(kasbonPayments.storeId, storeId));

  if (transactionIds.length > 0) {
    await tx
      .delete(transactionItems)
      .where(inArray(transactionItems.transactionId, transactionIds));
  }
  await tx.delete(transactions).where(eq(transactions.storeId, storeId));

  if (purchaseOrderIds.length > 0) {
    await tx
      .delete(purchaseOrderItems)
      .where(inArray(purchaseOrderItems.purchaseOrderId, purchaseOrderIds));
  }
  await tx.delete(purchaseOrders).where(eq(purchaseOrders.storeId, storeId));

  await tx.delete(customers).where(eq(customers.storeId, storeId));
  await tx.delete(products).where(eq(products.storeId, storeId));
  await tx.delete(suppliers).where(eq(suppliers.storeId, storeId));
}

async function insertDemoFixtures(tx, storeId) {
  const fixtures = buildDemoFixtures(storeId);

  await tx.insert(suppliers).values(fixtures.supplierRows);
  await tx.insert(products).values(fixtures.productRows);
  await tx.insert(purchaseOrders).values(fixtures.purchaseOrderRows);
  await tx.insert(purchaseOrderItems).values(fixtures.purchaseOrderItemRows);
  await tx.insert(supplierPriceHistory).values(fixtures.priceHistoryRows);
  await tx.insert(customers).values(fixtures.customerRows);
  await tx.insert(transactions).values(fixtures.transactionRows);
  await tx.insert(transactionItems).values(fixtures.transactionItemRows);
  await tx.insert(kasbonPayments).values(fixtures.kasbonPaymentRows);
  await tx.insert(stockOpnames).values(fixtures.stockOpnameRows);
  await tx.insert(waSandboxMessages).values(fixtures.waSandboxRows);
  await tx.insert(agentAuditLogs).values(fixtures.auditLogRows);
}

/**
 * Mengisi data demo secara idempoten.
 * Tidak menimpa data toko demo jika sudah terisi, dan tidak menyentuh toko non-demo.
 */
export async function seedDemoData() {
  return db.transaction(async (tx) => {
    const { demoUser, demoStore } = await ensureDemoOwnerAndStore(tx);

    const [{ value: existingProductCount }] = await tx
      .select({ value: count() })
      .from(products)
      .where(eq(products.storeId, demoStore.id));

    if (Number(existingProductCount) > 0) {
      return {
        seeded: false,
        user: demoUser,
        store: demoStore,
      };
    }

    await clearStoreChildren(tx, demoStore.id);
    await insertDemoFixtures(tx, demoStore.id);

    return {
      seeded: true,
      user: demoUser,
      store: demoStore,
    };
  });
}

/**
 * Mereset data milik toko demo saja ke kondisi awal (mempertahankan preferensi TTS).
 * Toko non-demo lain sama sekali tidak tersentuh.
 */
export async function resetDemoData() {
  return db.transaction(async (tx) => {
    const { demoUser, demoStore } = await ensureDemoOwnerAndStore(tx);

    const pinHash = await bcrypt.hash(DEMO_ACCOUNT.pin, 10);
    const [updatedStore] = await tx
      .update(stores)
      .set({
        name: DEMO_ACCOUNT.storeName,
        address: DEMO_ACCOUNT.address,
        phone: DEMO_ACCOUNT.adminWaNumber,
        pinHash,
        isDemo: true,
        waMode: DEMO_ACCOUNT.waMode,
        // Pertahankan preferensi suara TTS sesuai aturan aplikasi
        ttsProvider: demoStore.ttsProvider || DEMO_ACCOUNT.ttsProvider,
        ttsAutoPlay:
          typeof demoStore.ttsAutoPlay === 'boolean'
            ? demoStore.ttsAutoPlay
            : DEMO_ACCOUNT.ttsAutoPlay,
        updatedAt: new Date(),
      })
      .where(and(eq(stores.id, demoStore.id), eq(stores.isDemo, true)))
      .returning();

    await clearStoreChildren(tx, demoStore.id);
    await insertDemoFixtures(tx, demoStore.id);

    return {
      reset: true,
      user: demoUser,
      store: updatedStore,
    };
  });
}

async function getDemoTableCounts(storeId) {
  const queries = [
    ['users', sqlCount(users)],
    ['stores', sqlCount(stores)],
    ['suppliers', sqlCount(suppliers, eq(suppliers.storeId, storeId))],
    ['products', sqlCount(products, eq(products.storeId, storeId))],
    ['supplier_price_history', sqlCount(supplierPriceHistory, eq(supplierPriceHistory.storeId, storeId))],
    ['customers', sqlCount(customers, eq(customers.storeId, storeId))],
    ['transactions', sqlCount(transactions, eq(transactions.storeId, storeId))],
    ['transaction_items', pool.query('SELECT COUNT(*)::int AS total FROM transaction_items ti JOIN transactions t ON t.id = ti.transaction_id WHERE t.store_id = $1', [storeId]).then((r) => r.rows[0].total)],
    ['kasbon_payments', sqlCount(kasbonPayments, eq(kasbonPayments.storeId, storeId))],
    ['purchase_orders', sqlCount(purchaseOrders, eq(purchaseOrders.storeId, storeId))],
    ['purchase_order_items', pool.query('SELECT COUNT(*)::int AS total FROM purchase_order_items poi JOIN purchase_orders po ON po.id = poi.purchase_order_id WHERE po.store_id = $1', [storeId]).then((r) => r.rows[0].total)],
    ['stock_opnames', sqlCount(stockOpnames, eq(stockOpnames.storeId, storeId))],
    ['wa_sandbox_messages', sqlCount(waSandboxMessages, eq(waSandboxMessages.storeId, storeId))],
    ['agent_audit_logs', sqlCount(agentAuditLogs, eq(agentAuditLogs.storeId, storeId))],
  ];

  const counts = {};
  for (const [label, promise] of queries) {
    counts[label] = await promise;
  }
  return counts;
}

function sqlCount(table, whereClause) {
  const base = db.select({ value: count() }).from(table);
  const query = whereClause ? base.where(whereClause) : base;
  return query.then((rows) => Number(rows[0]?.value ?? 0));
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  seedDemoData()
    .then(async (result) => {
      const counts = await getDemoTableCounts(result.store.id);
      console.log(
        result.seeded
          ? 'Seed data demo Warung Berkah Jaya berhasil dimasukkan.'
          : 'Data demo sudah ada (idempoten, tidak menimpa data).',
      );
      console.table(counts);
    })
    .catch((err) => {
      console.error('Gagal menjalankan seeder:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}
