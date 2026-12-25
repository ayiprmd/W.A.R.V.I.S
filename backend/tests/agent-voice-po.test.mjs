import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildPendingHitlReply,
  clearAllModelCooldowns,
  executeWithModelFallback,
  getAttemptTimeoutMs,
  getProviderAgentProfile,
  isFallbackEligibleError,
  isLikelyReadOnlyQuery,
} from '../src/ai/jarvis.agent.js';
import { getAgentModelCandidates } from '../src/ai/model.js';
import {
  buildWaPoDraft,
  computeRefPackPrice,
  extractPackConversionFromPrompt,
  extractPhoneNumberFromPrompt,
  extractRequestedUnitFromPrompt,
  isExplicitSkipCustomerPhone,
  isGenericPlaceholderCustomerName,
  normalizeWarungUnit,
  resolvePoItemUnitAndConversion,
  validateKasbonCustomerInput,
} from '../src/ai/tools/write.tools.js';
import { parseConfirmationIntent } from '../src/controllers/agent.controller.js';
import {
  formatProductDisplayName,
  serializeProduct,
  serializePurchaseOrderItem,
} from '../src/utils/serializers.js';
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
  assert.ok(groqGptOss.historyLimit >= 3 && groqGptOss.historyLimit <= 6);
  assert.ok(groqGptOss.maxOutputTokens <= 550);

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

  // Groq read-only query detection trims write tool schemas cleanly without false positives
  assert.equal(
    isLikelyReadOnlyQuery('Eh karyawan, cek in dong sasetan sampo yang udah abis stoknya.'),
    true,
  );
  assert.equal(isLikelyReadOnlyQuery('Cek kasbon jatuh tempo'), true);
  assert.equal(isLikelyReadOnlyQuery('Omzet hari ini berapa?'), true);
  assert.equal(
    isLikelyReadOnlyQuery('Cek stok habis, sekalian buatin draf PO'),
    false,
  );
  assert.equal(isLikelyReadOnlyQuery('Catat Aqua 600ml laku 5'), false);
  assert.equal(
    isLikelyReadOnlyQuery('Ini ada customer yang mau ngutang, beli sampo 2'),
    false,
  );
  assert.equal(isLikelyReadOnlyQuery('Eh stok Aqua sisa 3 nih'), false);
  assert.equal(
    isLikelyReadOnlyQuery('Cek kasbon jatuh tempo', { hasPendingActions: true }),
    false,
  );
});

test('Automatic AI model fallback chain, cooldown circuit breaker & safety guards', async () => {
  clearAllModelCooldowns();
  const candidates = getAgentModelCandidates({
    AI_PROVIDER: 'google',
    GOOGLE_GENERATIVE_AI_API_KEY: 'test-google-key',
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
    GROQ_API_KEY: 'gsk_test_key',
    GROQ_CHAT_MODEL: 'openai/gpt-oss-120b',
  });
  assert.deepEqual(
    candidates.map((c) => `${c.provider}:${c.modelName}:${c.isFallback}`),
    [
      'google:gemini-3.5-flash-lite:false',
      'google:gemini-2.5-flash:true',
      'google:gemini-2.5-flash-lite:true',
      'google:gemini-3-flash-preview:true',
      'groq:openai/gpt-oss-120b:true',
      'groq:openai/gpt-oss-20b:true',
    ],
  );

  const googleProf = getProviderAgentProfile({ provider: 'google', modelName: 'gemini-3.5-flash-lite' });
  const groqProf = getProviderAgentProfile({ provider: 'groq', modelName: 'openai/gpt-oss-120b' });
  assert.equal(getAttemptTimeoutMs(googleProf, { index: 0, totalCandidates: 6 }), 8000);
  assert.equal(getAttemptTimeoutMs(googleProf, { index: 1, totalCandidates: 6 }), 8000);
  assert.equal(getAttemptTimeoutMs(groqProf, { index: 5, totalCandidates: 6 }), 18000);
  assert.equal(
    getAttemptTimeoutMs(groqProf, { index: 5, totalCandidates: 6, remainingBudgetMs: 9000 }),
    9000,
  );
  assert.equal(getAttemptTimeoutMs(googleProf, { index: 0, totalCandidates: 1 }), 30000);

  const disabledCandidates = getAgentModelCandidates({
    AI_PROVIDER: 'google',
    GOOGLE_GENERATIVE_AI_API_KEY: 'test-google-key',
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
    GROQ_API_KEY: 'gsk_test_key',
    AI_FALLBACK_ENABLED: 'false',
  });
  assert.equal(disabledCandidates.length, 1);

  const highDemandErr = Object.assign(
    new Error('This model is currently experiencing high demand.'),
    { name: 'AI_APICallError', statusCode: 503 },
  );
  assert.equal(isFallbackEligibleError(highDemandErr), true);

  // 1. 503 high demand pada primary -> otomatis pindah ke gemini-2.5-flash (GA) & aktifkan cooldown
  let fakeNow = 1000;
  const tried1 = [];
  const res1 = await executeWithModelFallback({
    candidates,
    now: () => fakeNow,
    runAttempt: async (cand) => {
      tried1.push(`${cand.provider}:${cand.modelName}`);
      if (cand.modelName === 'gemini-3.5-flash-lite') throw highDemandErr;
      return { text: 'ok-from-fallback' };
    },
  });
  assert.equal(res1.usedFallback, true);
  assert.equal(res1.candidate.modelName, 'gemini-2.5-flash');
  assert.deepEqual(tried1, [
    'google:gemini-3.5-flash-lite',
    'google:gemini-2.5-flash',
  ]);

  // 2. Request berikutnya selama cooldown (5 detik kemudian) LANGSUNG lompati gemini-3.5-flash-lite tanpa buang waktu!
  fakeNow = 6000;
  const triedCooldown = [];
  const resCooldown = await executeWithModelFallback({
    candidates,
    now: () => fakeNow,
    runAttempt: async (cand) => {
      triedCooldown.push(`${cand.provider}:${cand.modelName}`);
      return { text: 'fast-hit-on-healthy-fallback' };
    },
  });
  assert.equal(resCooldown.usedFallback, true);
  assert.equal(resCooldown.candidate.modelName, 'gemini-2.5-flash');
  assert.deepEqual(triedCooldown, ['google:gemini-2.5-flash']);

  // 3. Setelah cooldown habis (> 90 detik), primary otomatis dicoba kembali
  fakeNow = 100_000;
  const triedAfterCooldown = [];
  const resAfterCooldown = await executeWithModelFallback({
    candidates,
    now: () => fakeNow,
    runAttempt: async (cand) => {
      triedAfterCooldown.push(`${cand.provider}:${cand.modelName}`);
      return { text: 'primary-recovered' };
    },
  });
  assert.equal(resAfterCooldown.usedFallback, false);
  assert.equal(resAfterCooldown.candidate.modelName, 'gemini-3.5-flash-lite');
  assert.deepEqual(triedAfterCooldown, ['google:gemini-3.5-flash-lite']);

  // 4. 401 auth error pada Google -> lompati sisa model Google dan langsung ke Groq
  clearAllModelCooldowns();
  const authErr = Object.assign(new Error('API key invalid'), {
    name: 'AI_APICallError',
    statusCode: 401,
  });
  const tried2 = [];
  const res2 = await executeWithModelFallback({
    candidates,
    runAttempt: async (cand) => {
      tried2.push(`${cand.provider}:${cand.modelName}`);
      if (cand.provider === 'google') throw authErr;
      return { text: 'ok-from-groq' };
    },
  });
  assert.equal(res2.usedFallback, true);
  assert.equal(res2.candidate.provider, 'groq');
  assert.deepEqual(tried2, [
    'google:gemini-3.5-flash-lite',
    'groq:openai/gpt-oss-120b',
  ]);

  // 5. Jika state sudah termutasi (write tool sudah jalan), jangan fallback
  clearAllModelCooldowns();
  let attempts3 = 0;
  await assert.rejects(
    () =>
      executeWithModelFallback({
        candidates,
        hasMutatedState: () => true,
        runAttempt: async () => {
          attempts3 += 1;
          throw highDemandErr;
        },
      }),
    /high demand/,
  );
  assert.equal(attempts3, 1);
  clearAllModelCooldowns();
});

test('Kasbon guardrails: reject generic names like "Umum" and require debtor name & phone/WA', () => {
  // 1. Generic placeholder names must be rejected
  for (const placeholder of [
    '',
    '   ',
    '-',
    'Umum',
    'Pelanggan Umum',
    'Customer',
    'Customer 1',
    'Pembeli',
    'Pelanggan Baru',
    'Ibu',
    'Ibu-ibu',
    'Orang itu',
    'Unknown',
  ]) {
    assert.equal(
      isGenericPlaceholderCustomerName(placeholder),
      true,
      `Expected "${placeholder}" to be rejected as generic placeholder`,
    );
  }

  for (const validName of [
    'Bu Siti',
    'Pak Budi',
    'Mas Agus',
    'Andi',
    'Rina',
    'Ibu Ratna',
    'Bang Udin',
    'Li',
  ]) {
    assert.equal(
      isGenericPlaceholderCustomerName(validName),
      false,
      `Expected "${validName}" to be accepted as real customer name`,
    );
  }

  // 2. Phone extraction from prompt avoids Rupiah amounts
  assert.equal(
    extractPhoneNumberFromPrompt('Atas nama Mas Rudi, nomor 0812-3456-7890'),
    '6281234567890',
  );
  assert.equal(
    extractPhoneNumberFromPrompt('WA +62 813 9988 7766'),
    '6281399887766',
  );
  assert.equal(
    extractPhoneNumberFromPrompt('Total Rp 6.000 beli sampo Pantene 2'),
    '',
  );

  // 3. Explicit skip phone detection without false positives on money/debt phrases
  for (const skipPhrase of [
    'Namanya Rudi, gak punya nomor HP',
    'Nomor WA-nya belum ada',
    'HP-nya gak ada',
    'Atas nama Rudi, tanpa nomor WA',
    'Kosongin aja dulu',
    'Nanti aja nomornya',
    'Skip',
    'Gak ada',
    'Dia ga punya',
    'Belum ada bos',
    'Namanya Rudi, lupa',
  ]) {
    assert.equal(
      isExplicitSkipCustomerPhone(skipPhrase),
      true,
      `Expected explicit phone skip for "${skipPhrase}"`,
    );
  }
  for (const nonSkipPhrase of [
    'Ini ada customer yang mau ngutang bos, dia beli sampo Pantene 2 sama Head & Shoulder 2 nih.',
    'Gak ada duit nih, Pak Agus mau ngutang sampo Pantene 2',
    'Pak Agus belum bayar, catat kasbon sampo Pantene 2',
    'Atas nama Pak Agus',
  ]) {
    assert.equal(
      isExplicitSkipCustomerPhone(nonSkipPhrase),
      false,
      `Did not expect explicit phone skip for "${nonSkipPhrase}"`,
    );
  }

  // 4. End-to-end validateKasbonCustomerInput cases
  // 4a. LLM guesses "Umum" on anonymous kasbon request -> ask name AND phone
  const anonUmum = validateKasbonCustomerInput({
    customerName: 'Umum',
    rawPrompt:
      'Ini ada customer yang mau ngutang bos, dia beli sampo Pantene 2 sama Head & Shoulder 2 nih.',
    itemSummaryText: 'Sampo Pantene 2 saset, Head and Shoulders 2 saset',
    totalAmount: 6000,
  });
  assert.equal(anonUmum.ok, false);
  assert.equal(anonUmum.code, 'MISSING_CUSTOMER_IDENTITY');
  assert.deepEqual(anonUmum.missingFields, ['nama pelanggan', 'nomor telepon/WA']);

  // 4b. Even if an old "Umum" row exists in DB, reject reusing it
  const existingUmumRow = validateKasbonCustomerInput({
    customerId: '50000000-0000-4000-8000-000000000099',
    customerName: 'Umum',
    resolvedCustomer: {
      id: '50000000-0000-4000-8000-000000000099',
      name: 'Umum',
      phone: null,
    },
    rawPrompt: 'Ini ada customer yang mau ngutang bos',
  });
  assert.equal(existingUmumRow.ok, false);
  assert.equal(existingUmumRow.code, 'MISSING_CUSTOMER_IDENTITY');

  // 4c. Phone provided without name -> ask for name only
  const phoneOnly = validateKasbonCustomerInput({
    customerName: '',
    customerPhone: '081234567890',
    rawPrompt: 'Nomornya 081234567890',
  });
  assert.equal(phoneOnly.ok, false);
  assert.equal(phoneOnly.code, 'MISSING_CUSTOMER_NAME');

  // 4d. New customer with name only -> ask for phone
  const newNoPhone = validateKasbonCustomerInput({
    customerName: 'Mas Rudi',
    rawPrompt: 'Atas nama Mas Rudi',
  });
  assert.equal(newNoPhone.ok, false);
  assert.equal(newNoPhone.code, 'MISSING_CUSTOMER_PHONE');

  // 4e. Existing customer without phone -> ask for phone
  const existingNoPhone = validateKasbonCustomerInput({
    customerName: 'Pak Dedi',
    resolvedCustomer: {
      id: '50000000-0000-4000-8000-000000000002',
      name: 'Pak Dedi',
      phone: null,
    },
    rawPrompt: 'Catat kasbon Pak Dedi beli Indomie 2',
  });
  assert.equal(existingNoPhone.ok, false);
  assert.equal(existingNoPhone.code, 'MISSING_CUSTOMER_PHONE');

  // 4f. Existing customer WITH saved phone -> immediately OK
  const existingWithPhone = validateKasbonCustomerInput({
    customerName: 'Bu Siti',
    resolvedCustomer: {
      id: '50000000-0000-4000-8000-000000000001',
      name: 'Bu Siti',
      phone: '6281234567891',
    },
    rawPrompt: 'Catat kasbon Bu Siti beli Indomie 2',
  });
  assert.equal(existingWithPhone.ok, true);
  assert.equal(existingWithPhone.customerName, 'Bu Siti');
  assert.equal(existingWithPhone.customerPhone, '6281234567891');

  // 4g. New customer with name + valid phone -> OK with normalized 628...
  const newWithPhone = validateKasbonCustomerInput({
    customerName: 'Mas Rudi',
    customerPhone: '0812-3456-7890',
    rawPrompt: 'Namanya Mas Rudi, 0812-3456-7890',
  });
  assert.equal(newWithPhone.ok, true);
  assert.equal(newWithPhone.customerName, 'Mas Rudi');
  assert.equal(newWithPhone.customerPhone, '6281234567890');

  // 4h. Phone present in rawPrompt even if LLM forgot customerPhone arg -> OK
  const fallbackPromptPhone = validateKasbonCustomerInput({
    customerName: 'Mas Rudi',
    customerPhone: '',
    rawPrompt: 'Namanya Mas Rudi 081234567890',
  });
  assert.equal(fallbackPromptPhone.ok, true);
  assert.equal(fallbackPromptPhone.customerPhone, '6281234567890');

  // 4i. Invalid phone format -> ask again
  const invalidPhone = validateKasbonCustomerInput({
    customerName: 'Mas Rudi',
    customerPhone: '0812',
    rawPrompt: 'Namanya Mas Rudi, 0812',
  });
  assert.equal(invalidPhone.ok, false);
  assert.equal(invalidPhone.code, 'INVALID_CUSTOMER_PHONE');

  // 4j. Placeholder phone ("-") without explicit skip -> still asks for phone
  const placeholderPhone = validateKasbonCustomerInput({
    customerName: 'Mas Rudi',
    customerPhone: '-',
    rawPrompt: 'Atas nama Mas Rudi',
  });
  assert.equal(placeholderPhone.ok, false);
  assert.equal(placeholderPhone.code, 'MISSING_CUSTOMER_PHONE');

  // 4k. Explicit skip phone -> OK with empty phone
  const explicitSkip = validateKasbonCustomerInput({
    customerName: 'Mas Rudi',
    rawPrompt: 'Atas nama Mas Rudi, gak punya nomor HP',
  });
  assert.equal(explicitSkip.ok, true);
  assert.equal(explicitSkip.customerName, 'Mas Rudi');
  assert.equal(explicitSkip.customerPhone, '');

  // 4l. Editing existing pending kasbon card for same customer -> OK without re-asking
  const pendingEdit = validateKasbonCustomerInput({
    customerName: 'Mas Rudi',
    rawPrompt: 'Ganti sampo Pantene jadi 3',
    allowMissingPhoneFromExistingPending: true,
  });
  assert.equal(pendingEdit.ok, true);
  assert.equal(pendingEdit.customerPhone, '');
});

test('Confirmation parser: casual urgency/filler after "Oke" (e.g. "Oke, bos, cepet.") resolves as pure approve, never approve_and_chain', () => {
  const pendingKasbon = [
    {
      toolName: 'recordSale',
      actionSummary: 'Catat kasbon Isan: Head and Shoulders 5 saset (Rp 10.000)',
      actionPayload: { cardTitle: 'Catat Kasbon · Isan' },
    },
  ];

  // Exact repro from user screenshot + similar Indonesian casual approvals
  const pureApproveCases = [
    'Oke, bos, cepet.',
    'Oke cepet',
    'Oke cepat ya bos',
    'Oke buruan dong',
    'Siap bro gercep',
    'Oke, makasih banyak ya!',
    'Oke mantap jiwa',
    'Gas satset bos',
    'Oke yuk segera',
    'Oke, bagus sekali',
    'Oke bos, gasspol',
  ];
  for (const phrase of pureApproveCases) {
    const res = parseConfirmationIntent(phrase, pendingKasbon);
    assert.equal(
      res.kind,
      'approve',
      `Expected pure approve (not approve_and_chain) for "${phrase}", got ${JSON.stringify(res)}`,
    );
  }

  // Genuine actionable follow-ups after "Oke" MUST still chain
  const validChainCases = [
    ['Okei terus buat PO 3 dus Aqua besar', 'buat PO 3 dus Aqua besar'],
    ['Oke, kirim WA-nya ke supplier', 'kirim WA-nya ke supplier'],
    ['Oke, sekalian cek stok habis', 'cek stok habis'],
    ['Oke, terus catat Indomie 2', 'catat Indomie 2'],
  ];
  for (const [phrase, expectedFollowUp] of validChainCases) {
    const res = parseConfirmationIntent(phrase, pendingKasbon);
    assert.equal(
      res.kind,
      'approve_and_chain',
      `Expected approve_and_chain for "${phrase}", got ${JSON.stringify(res)}`,
    );
    assert.equal(res.followUpMessage, expectedFollowUp);
  }

  // Long non-command chatter after "Oke" should not blindly chain
  const longNonCommand = parseConfirmationIntent(
    'Oke, nanti sore kayaknya mau hujan deras banget nih',
    pendingKasbon,
  );
  assert.equal(longNonCommand.kind, 'none');
});

test('Product variant display name: combines name + variant cleanly without duplicating existing size tokens', () => {
  assert.equal(formatProductDisplayName('Aqua', 'Kecil'), 'Aqua Kecil');
  assert.equal(formatProductDisplayName('Aqua', 'Sedang'), 'Aqua Sedang');
  assert.equal(formatProductDisplayName('Aqua', 'Besar'), 'Aqua Besar');
  assert.equal(formatProductDisplayName('Aqua', ''), 'Aqua');
  assert.equal(formatProductDisplayName('Aqua 600ml', '600ml'), 'Aqua 600ml');
  assert.equal(formatProductDisplayName('Aqua 1L', '1 liter'), 'Aqua 1L');
  assert.equal(formatProductDisplayName('Minyak Goreng Bimoli 1L', '1 liter pouch'), 'Minyak Goreng Bimoli 1L');
  assert.equal(formatProductDisplayName('Rokok Surya 16', 'Isi 16 batang'), 'Rokok Surya 16');
  assert.equal(formatProductDisplayName('Gula Pasir 1kg', '1 kg curah'), 'Gula Pasir 1kg');
  assert.equal(formatProductDisplayName('Nabati Keju 250g', '250 gram'), 'Nabati Keju 250g');

  const serProd = serializeProduct({
    id: 'prod-1',
    storeId: 'store-1',
    sku: 'SKU-AQA-001',
    name: 'Aqua',
    variant: 'Kecil',
    aliases: [],
    category: 'Air Mineral',
    unit: 'pcs',
    packUnit: null,
    packConversion: 1,
    sellPrice: 3000,
    costPrice: 2000,
    stock: 20,
    minStock: 10,
    isActive: true,
  });
  assert.equal(serProd.name, 'Aqua');
  assert.equal(serProd.variant, 'Kecil');
  assert.equal(serProd.displayName, 'Aqua Kecil');

  const serPoItem = serializePurchaseOrderItem(
    {
      id: 'poi-1',
      purchaseOrderId: 'po-1',
      productId: 'prod-1',
      qtyPacks: 3,
      packUnit: 'dus',
      qtyBaseUnits: 3,
      receivedQtyPacks: 0,
      refUnitPrice: null,
      actualUnitPrice: null,
    },
    { name: 'Aqua', variant: 'Sedang', sku: 'SKU-AQA-002', unit: 'pcs', packUnit: null, packConversion: 1 },
  );
  assert.equal(serPoItem.productName, 'Aqua Sedang');
  assert.equal(serPoItem.variant, 'Sedang');

  const poUnitRes = resolvePoItemUnitAndConversion({
    product: { name: 'Aqua', variant: 'Sedang', unit: 'pcs', packUnit: null, packConversion: 1 },
    requestedUnit: null,
    rawPrompt: 'buat draf untuk pesen aqua sedang sejumlah 3 dus',
    qtyPacks: 3,
    isSingleItem: true,
  });
  assert.deepEqual(poUnitRes, {
    purchaseUnit: 'dus',
    unitsPerPurchase: 1,
    conversionUnknown: true,
  });
});
