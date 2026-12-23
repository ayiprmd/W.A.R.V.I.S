import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildPendingHitlReply,
  getProviderAgentProfile,
} from '../src/ai/jarvis.agent.js';
import {
  buildWaPoDraft,
  computeRefPackPrice,
  extractPackConversionFromPrompt,
  extractRequestedUnitFromPrompt,
  normalizeWarungUnit,
  resolvePoItemUnitAndConversion,
} from '../src/ai/tools/write.tools.js';
import { parseConfirmationIntent } from '../src/controllers/agent.controller.js';
import { serializePurchaseOrderItem } from '../src/utils/serializers.js';
import { normalizeTextForIndonesianTTS } from '../src/utils/tts-normalizer.js';

test('Problem 1: Multi-card Tambah Produk reply is natural, grouped, and free of middle-dots', () => {
  const cards = [
    { toolName: 'manageProduct', riskLevel: 'medium', title: 'Tambah Produk · Aqua sedang' },
    { toolName: 'manageProduct', riskLevel: 'medium', title: 'Tambah Produk · Aqua kecil' },
    { toolName: 'manageProduct', riskLevel: 'medium', title: 'Tambah Produk · Aqua besar' },
  ];

  const replyVoice = buildPendingHitlReply(cards, { inputSource: 'voice' });
  assert.doesNotMatch(replyVoice, /·/);
  assert.match(replyVoice, /3 kartu tambah produk untuk Aqua sedang, Aqua kecil, dan Aqua besar/);
  assert.match(replyVoice, /ucapkan oke/);
  assert.equal((replyVoice.match(/tambah produk/gi) || []).length, 1);

  const spoken = normalizeTextForIndonesianTTS(replyVoice);
  assert.doesNotMatch(spoken, /[·•()]/);
  assert.match(spoken, /tiga kartu tambah produk untuk Aqua sedang, Aqua kecil, dan Aqua besar/i);
  assert.doesNotMatch(spoken, /\.\.\./);
});

test('Problem 1b & Audit 5: TTS normalizer cleans middle dots, parentheses, OK -> oke, ref. -> referensi, and unit abbreviations', () => {
  const legacyText =
    'Ada 3 kartu konfirmasi siap (Tambah Produk · Aqua sedang, Tambah Produk · Aqua kecil). Silakan cek lalu tekan Konfirmasi atau ucapkan OK.';
  const spoken = normalizeTextForIndonesianTTS(legacyText);
  assert.doesNotMatch(spoken, /[·•()]/);
  assert.match(spoken, /\boke\b/);
  assert.doesNotMatch(spoken, /\bOK\b/);

  const refText = 'Harga belum ada ref. untuk barang ini, refresh halaman nanti.';
  const spokenRef = normalizeTextForIndonesianTTS(refText);
  assert.match(spokenRef, /belum ada referensi untuk barang ini/i);
  assert.match(spokenRef, /refresh halaman nanti/i);

  const refEndText = 'Belum ada ref.';
  assert.equal(normalizeTextForIndonesianTTS(refEndText), 'Belum ada referensi');

  const unitsText = 'Pesan 3 btl, 5 bks, 2 rtg, 4 krt, 1 lsn, 6 sct, 2 ltr, dan 10 pcs.';
  const spokenUnits = normalizeTextForIndonesianTTS(unitsText);
  assert.match(spokenUnits, /tiga botol/);
  assert.match(spokenUnits, /lima bungkus/);
  assert.match(spokenUnits, /dua renceng/);
  assert.match(spokenUnits, /empat karton/);
  assert.match(spokenUnits, /satu lusin/);
  assert.match(spokenUnits, /enam saset/);
  assert.match(spokenUnits, /dua liter/);
  assert.match(spokenUnits, /sepuluh buah/);
});

test('Problem 1c: Single card replies for PO, Sale, Supplier+linked products, and deduplicated card', () => {
  const poCard = {
    toolName: 'draftPurchaseOrder',
    riskLevel: 'medium',
    title: 'Draf PO · Air Jaya',
    args: {
      supplierName: 'Air Jaya',
      items: [
        {
          productName: 'Aqua besar',
          qtyPacks: 3,
          purchaseUnit: 'dus',
          unitsPerPurchase: 1,
          conversionUnknown: true,
          sellUnit: 'pcs',
        },
      ],
    },
  };
  const poReply = buildPendingHitlReply([poCard], { inputSource: 'text' });
  assert.doesNotMatch(poReply, /·/);
  assert.match(poReply, /draf pesanan ke Air Jaya untuk Aqua besar 3 dus/);
  assert.match(poReply, /isi per dus Aqua besar belum diatur/);
  assert.match(poReply, /ketik oke/);

  const supCard = {
    toolName: 'manageSupplier',
    riskLevel: 'medium',
    title: 'Tambah Supplier · Air Jaya',
    args: {
      supplierName: 'Air Jaya',
      linkedProducts: ['Aqua besar', 'Aqua kecil', 'Aqua sedang'],
    },
  };
  const supReply = buildPendingHitlReply([supCard], { inputSource: 'voice' });
  assert.match(
    supReply,
    /tambah supplier Air Jaya sekaligus menghubungkan Aqua besar, Aqua kecil, dan Aqua sedang/,
  );

  const dupSaleCard = {
    toolName: 'recordSale',
    riskLevel: 'low',
    deduplicated: true,
    updated: false,
    title: 'Catat Penjualan Tunai',
    args: {
      items: [{ productName: 'Aqua 600ml', qty: 10, sellUnit: 'botol' }],
      totalAmount: 30000,
    },
  };
  const dupReply = buildPendingHitlReply([dupSaleCard], { inputSource: 'text' });
  assert.match(dupReply, /masih menunggu di layar/);
  assert.doesNotMatch(dupReply, /sudah siap/);
});

test('Problem 2: PO unit extraction & conversion preserves "3 dus Aqua besar" without "3 pcs (3 pcs)"', () => {
  const aquaBesarNew = {
    name: 'Aqua besar',
    unit: 'pcs',
    packUnit: null,
    packConversion: 1,
  };

  const inferred = extractRequestedUnitFromPrompt(
    'Bisa buatin pesan draft PO nya nggak buat mesen 3 dus Aqua besar?',
    'Aqua besar',
    3,
    { isSingleItem: true },
  );
  assert.equal(inferred, 'dus');

  const resolvedFallback = resolvePoItemUnitAndConversion({
    product: aquaBesarNew,
    requestedUnit: null,
    requestedUnitsPerPack: null,
    rawPrompt: 'Bisa buatin pesan draft PO nya nggak buat mesen 3 dus Aqua besar?',
    qtyPacks: 3,
    isSingleItem: true,
  });
  assert.deepEqual(resolvedFallback, {
    purchaseUnit: 'dus',
    unitsPerPurchase: 1,
    conversionUnknown: true,
  });

  const waMsg = buildWaPoDraft(
    'Warung Ardy',
    'Air Jaya',
    [
      {
        productName: 'Aqua besar',
        qtyPacks: 3,
        purchaseUnit: resolvedFallback.purchaseUnit,
        unitsPerPurchase: resolvedFallback.unitsPerPurchase,
        conversionUnknown: resolvedFallback.conversionUnknown,
        sellUnit: aquaBesarNew.unit,
        unitPriceEstimate: null,
      },
    ],
    0,
  );
  assert.match(waMsg, /- Aqua besar: 3 dus\n/);
  assert.doesNotMatch(waMsg, /\(3 pcs\)/);

  const aqua600 = {
    name: 'Aqua 600ml',
    unit: 'botol',
    packUnit: 'dus',
    packConversion: 24,
  };
  const resolvedWithConv = resolvePoItemUnitAndConversion({
    product: aqua600,
    requestedUnit: 'dus',
    rawPrompt: 'Pesan 3 dus Aqua 600ml',
    qtyPacks: 3,
    isSingleItem: true,
  });
  assert.deepEqual(resolvedWithConv, {
    purchaseUnit: 'dus',
    unitsPerPurchase: 24,
    conversionUnknown: false,
  });
  const waMsgConv = buildWaPoDraft(
    'Warung Ardy',
    'Air Jaya',
    [
      {
        productName: 'Aqua 600ml',
        qtyPacks: 3,
        ...resolvedWithConv,
        sellUnit: 'botol',
        unitPriceEstimate: 48000,
      },
    ],
    144000,
  );
  assert.match(waMsgConv, /- Aqua 600ml: 3 dus \(72 botol\)/);

  const resolvedRetail = resolvePoItemUnitAndConversion({
    product: aqua600,
    requestedUnit: 'botol',
    rawPrompt: 'Pesan 10 botol Aqua 600ml',
    qtyPacks: 10,
    isSingleItem: true,
  });
  assert.deepEqual(resolvedRetail, {
    purchaseUnit: 'botol',
    unitsPerPurchase: 1,
    conversionUnknown: false,
  });

  assert.equal(
    extractPackConversionFromPrompt('pesan 3 dus Aqua besar 1 dus isi 12 botol', 'dus'),
    12,
  );
  assert.equal(normalizeWarungUnit('kardus'), 'dus');
  assert.equal(normalizeWarungUnit('btl'), 'botol');

  const wrongPrice = computeRefPackPrice(
    { unitLabel: 'pcs', unitPrice: 6000 },
    aquaBesarNew,
    { purchaseUnitOverride: 'dus', unitsPerPurchaseOverride: 1, conversionUnknown: true },
  );
  assert.equal(wrongPrice, null);

  const serUnknown = serializePurchaseOrderItem(
    {
      id: '1',
      purchaseOrderId: 'p1',
      productId: 'pr1',
      qtyPacks: 3,
      packUnit: 'dus',
      qtyBaseUnits: 3,
      receivedQtyPacks: 0,
      refUnitPrice: null,
      actualUnitPrice: null,
    },
    aquaBesarNew,
  );
  assert.equal(serUnknown.purchaseUnit, 'dus');
  assert.equal(serUnknown.conversionUnknown, true);
  assert.equal(serUnknown.unitsPerPurchase, 1);

  const serRetail = serializePurchaseOrderItem(
    {
      id: '2',
      purchaseOrderId: 'p2',
      productId: 'pr2',
      qtyPacks: 10,
      packUnit: 'botol',
      qtyBaseUnits: 10,
      receivedQtyPacks: 0,
      refUnitPrice: null,
      actualUnitPrice: null,
    },
    aqua600,
  );
  assert.equal(serRetail.purchaseUnit, 'botol');
  assert.equal(serRetail.unitsPerPurchase, 1);
  assert.equal(serRetail.conversionUnknown, false);
});

test('Problem 3 & Audit 2: parseConfirmationIntent detects "Okei." and strictly guards "bungkus" with digits/items', () => {
  const pendingSale = [
    {
      toolName: 'recordSale',
      actionSummary: 'Catat penjualan tunai: Aqua 600ml 10 botol (Rp 30.000)',
      actionPayload: { cardTitle: 'Catat Penjualan Tunai' },
    },
  ];

  const positiveCases = [
    'Okei.',
    'okei',
    'Okeii!',
    'okeee',
    'okey',
    'okay',
    'okeh',
    'okie',
    'oki',
    'okesip',
    'oksip',
    'okelah',
    'oklah',
    'okke',
    'Oke, simpan, simpan.',
    'okei notara',
    'Oke bosku simpan aja',
    'siappp',
    'sippp',
    'gaskeun',
    'gasss',
    'yoi',
    'yap',
    'yup',
    'hooh',
    'baiklah',
    'bungkus',
    'bungkus deh',
    'oke bungkus',
    'deal',
    'fix',
    'mantul',
    'iyaaa udah sesuai',
    'udah benerr kok',
    'okei makasih notara',
    'oke2',
    'ok2',
    'iya2',
    'sip2',
    'siap laksanakan',
  ];
  for (const phrase of positiveCases) {
    const res = parseConfirmationIntent(phrase, pendingSale);
    assert.equal(
      res.kind,
      'approve',
      `Expected approve for "${phrase}", got ${JSON.stringify(res)}`,
    );
  }

  const multiPending = [
    {
      toolName: 'manageProduct',
      actionSummary: 'Tambah produk Aqua sedang',
      actionPayload: { cardTitle: 'Tambah Produk · Aqua sedang' },
    },
    {
      toolName: 'manageProduct',
      actionSummary: 'Tambah produk Aqua kecil',
      actionPayload: { cardTitle: 'Tambah Produk · Aqua kecil' },
    },
  ];
  assert.equal(parseConfirmationIntent('Okei simpan semuanya', multiPending).kind, 'approve_all');
  assert.equal(parseConfirmationIntent('bungkus semuanya', multiPending).kind, 'approve_all');

  const chained = parseConfirmationIntent('Okei terus buat PO 3 dus Aqua besar', pendingSale);
  assert.equal(chained.kind, 'approve_and_chain');
  assert.equal(chained.followUpMessage, 'buat PO 3 dus Aqua besar');

  const rejectCases = [
    'batal',
    'batalll',
    'gak',
    'gk',
    'ngga',
    'nggakkk',
    'tdk',
    'jgn',
    'gausah',
    'gakjadi',
    'skip aja',
    'cansel',
    'gak oke',
    'tidak setuju',
    'okei gak jadi',
    'iya ga usah',
    'nanti dulu',
  ];
  for (const phrase of rejectCases) {
    const res = parseConfirmationIntent(phrase, pendingSale);
    assert.equal(
      res.kind,
      'reject',
      `Expected reject for "${phrase}", got ${JSON.stringify(res)}`,
    );
  }
  assert.equal(parseConfirmationIntent('batal semua aja', multiPending).kind, 'reject_all');

  // Strict guards including "bungkus" with digits/product names
  const noneCases = [
    '2 bungkus',
    'sama rokok 1 bungkus',
    'bungkus 2 indomie',
    'bungkus rokok surya 1',
    'bungkus indomie goreng',
    'Okei tapi ganti jadi 5 botol',
    'Oke, kecuali Aqua kecil jangan dulu',
    'Sudah sesuai?',
    'Okei berapa totalnya?',
    'belum sesuai',
    'kurang pas harganya',
    'tidak sesuai',
    'ga bener tuh',
    'salah jumlahnya',
    'lanjut buat PO 3 dus Aqua besar',
    'tambah Indomie 2',
  ];
  for (const phrase of noneCases) {
    const res = parseConfirmationIntent(phrase, pendingSale);
    assert.equal(
      res.kind,
      'none',
      `Expected none for "${phrase}", got ${JSON.stringify(res)}`,
    );
  }
});

test('Audit 4: Provider-adaptive agent profile keeps Groq within 8K TPM while giving Google/DeepSeek full capacity', () => {
  const groqGptOss = getProviderAgentProfile({
    provider: 'groq',
    modelName: 'openai/gpt-oss-120b',
  });
  assert.equal(groqGptOss.reasoningEffort, 'low');
  assert.ok(groqGptOss.historyLimit >= 6 && groqGptOss.historyLimit <= 8);
  assert.ok(groqGptOss.maxOutputTokens <= 700);

  const googleProfile = getProviderAgentProfile({
    provider: 'google',
    modelName: 'gemini-2.5-flash',
  });
  assert.equal(googleProfile.historyLimit, 12);
  assert.equal(googleProfile.maxOutputTokens, 1200);
  assert.equal(googleProfile.reasoningEffort, null);

  const deepseekProfile = getProviderAgentProfile({
    provider: 'deepseek',
    modelName: 'deepseek-chat',
  });
  assert.equal(deepseekProfile.historyLimit, 12);
  assert.equal(deepseekProfile.maxOutputTokens, 1200);
});
