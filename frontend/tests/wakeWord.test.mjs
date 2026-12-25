import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWakeClosingReply,
  buildWakeGreeting,
  extractOwnerCallName,
  getWibTimeGreeting,
  hasClosingCue,
  isStandaloneGoodbyePhrase,
  levenshteinDistance,
  matchWakeWord,
  normalizeTranscript,
  shouldContinueHandsFreeConversation,
} from '../src/lib/wakeWord.js';

test('normalizeTranscript cleans case, punctuation, diacritics, and whitespace', () => {
  assert.equal(normalizeTranscript('  Hi, Notara!!  '), 'hi notara');
  assert.equal(normalizeTranscript('Héy...   Notara?'), 'hey notara');
  assert.equal(normalizeTranscript(''), '');
});

test('levenshteinDistance computes accurate edit distances', () => {
  assert.equal(levenshteinDistance('notara', 'notara'), 0);
  assert.equal(levenshteinDistance('notora', 'notara'), 1);
  assert.equal(levenshteinDistance('notaris', 'notara'), 2);
  assert.equal(levenshteinDistance('warung', 'notara'), 6);
});

test('matchWakeWord matches exact and natural Indonesian/English greetings', () => {
  const validPhrases = [
    'Hi Notara',
    'hai notara',
    'Hey Notara!',
    'Hei, Notara.',
    'Halo Notara',
    'Hello Notara',
    'High Notara',
    'Haii Notara',
  ];

  for (const phrase of validPhrases) {
    const res = matchWakeWord(phrase);
    assert.equal(res.matched, true, `Expected "${phrase}" to match`);
    assert.equal(res.wakePhrase, 'Hi Notara');
    assert.equal(res.command, '');
  }
});

test('matchWakeWord handles common Indonesian STT phonetic, split, and merged errors', () => {
  const sttVariations = [
    'hi not tara',
    'hai no tara',
    'hai nota ra',
    'hai utara',
    'halo notaris',
    'hai tara',
    'hai nota',
    'hainotara',
    'hinotara',
    'heynotara',
    'hai notora',
    'hi nodara',
    'hai nutara',
  ];

  for (const phrase of sttVariations) {
    const res = matchWakeWord(phrase);
    assert.equal(res.matched, true, `Expected STT variation "${phrase}" to match`);
    assert.equal(res.command, '');
  }
});

test('matchWakeWord extracts trailing one-shot command while preserving casing and numbers', () => {
  const res1 = matchWakeWord('Hi Notara, catat Aqua 600ml Rp5.000 laku 5');
  assert.equal(res1.matched, true);
  assert.equal(res1.command, 'catat Aqua 600ml Rp5.000 laku 5');

  const res2 = matchWakeWord('eh bentar, hai notara cek stok menipis');
  assert.equal(res2.matched, true);
  assert.equal(res2.command, 'cek stok menipis');

  const res3 = matchWakeWord('hai no tara! buat PO Indomie 2 dus');
  assert.equal(res3.matched, true);
  assert.equal(res3.command, 'buat PO Indomie 2 dus');

  const res4 = matchWakeWord('hainotara omzet hari ini berapa');
  assert.equal(res4.matched, true);
  assert.equal(res4.command, 'omzet hari ini berapa');
});

test('matchWakeWord rejects false positives from everyday warung speech', () => {
  const nonWakePhrases = [
    '',
    '   ',
    'minta nota pak',
    'buat nota belanja bu siti',
    'arah utara dekat pasar',
    'catat aqua 600ml laku dua',
    'antara lain indomie dan gula',
    'hai pak budi mau beli apa',
    'halo bu siti utangnya sudah lunas',
    'aplikasi notara ini enak dipakai',
    'notara tadi bilang stok aman',
    'tolong cek kasbon jatuh tempo',
    'hei bro ambilkan teh pucuk',
  ];

  for (const phrase of nonWakePhrases) {
    const res = matchWakeWord(phrase);
    assert.equal(res.matched, false, `Expected "${phrase}" NOT to match`);
  }
});

test('getWibTimeGreeting returns proper WIB greetings across day periods', () => {
  // WIB = UTC+7
  assert.equal(getWibTimeGreeting(new Date('2026-12-24T01:00:00Z')), 'Selamat pagi'); // 08:00 WIB
  assert.equal(getWibTimeGreeting(new Date('2026-12-24T05:30:00Z')), 'Selamat siang'); // 12:30 WIB
  assert.equal(getWibTimeGreeting(new Date('2026-12-24T09:00:00Z')), 'Selamat sore'); // 16:00 WIB
  assert.equal(getWibTimeGreeting(new Date('2026-12-24T13:30:00Z')), 'Selamat malam'); // 20:30 WIB
  assert.equal(getWibTimeGreeting(new Date('2026-12-24T18:00:00Z')), 'Selamat malam'); // 01:00 WIB
});

test('extractOwnerCallName formats honorifics and filters generic placeholders', () => {
  assert.equal(extractOwnerCallName('Pak Budi Santoso'), 'Pak Budi');
  assert.equal(extractOwnerCallName('Ibu Siti Aminah'), 'Ibu Siti');
  assert.equal(extractOwnerCallName('Andi Wijaya'), 'Andi');
  assert.equal(extractOwnerCallName('Pemilik Warung'), '');
  assert.equal(extractOwnerCallName(''), '');
});

test('buildWakeGreeting produces clean TTS-safe contextual replies with variant rotation', () => {
  const afternoon = new Date('2026-12-24T09:00:00Z'); // 16:00 WIB

  const v0 = buildWakeGreeting({ ownerName: 'Pak Budi Santoso', date: afternoon, variantIndex: 0 });
  const v1 = buildWakeGreeting({ ownerName: 'Pak Budi Santoso', date: afternoon, variantIndex: 1 });
  const v2 = buildWakeGreeting({ ownerName: '', date: afternoon, variantIndex: 2 });
  const v3 = buildWakeGreeting({ ownerName: 'Pak Budi Santoso', date: afternoon, variantIndex: 3 });

  assert.match(v0.text, /Pak Budi/);
  assert.match(v0.text, /Selamat sore/);
  assert.equal(v0.text, v0.spokenText);
  assert.notEqual(v0.text, v1.text);
  assert.equal(v3.text, v0.text); // wraps around cleanly
  assert.doesNotMatch(v2.text, /  /); // no double spaces when ownerName empty

  // Ensure TTS-clean (no markdown bullets, bold, headers, or middle dots)
  for (const g of [v0, v1, v2]) {
    assert.doesNotMatch(g.text, /[*#_·`]/);
  }
});

test('isStandaloneGoodbyePhrase detects pure closing phrases and rejects commands', () => {
  const goodbyes = [
    'terima kasih',
    'makasih ya Notara',
    'sudah cukup dulu',
    'udah cukup',
    'selesai',
    'udahan',
    'stop',
    'berhenti',
    'oke makasih',
    'matur nuwun',
  ];
  for (const phrase of goodbyes) {
    assert.equal(isStandaloneGoodbyePhrase(phrase), true, `Expected "${phrase}" to be goodbye`);
  }

  const nonGoodbyes = [
    '',
    'oke',
    'sudah',
    'catat aqua 5',
    'makasih cek stok menipis',
    'cukup 3 pcs aja',
    'selesai transaksi aqua',
    'terima barang PO kemarin',
  ];
  for (const phrase of nonGoodbyes) {
    assert.equal(
      isStandaloneGoodbyePhrase(phrase),
      false,
      `Expected "${phrase}" NOT to be goodbye`,
    );
  }
});

test('hasClosingCue detects trailing closing words without matching plain approvals', () => {
  assert.equal(hasClosingCue('oke makasih'), true);
  assert.equal(hasClosingCue('sip terima kasih ya'), true);
  assert.equal(hasClosingCue('oke'), false);
  assert.equal(hasClosingCue('catat indomie dua'), false);
});

test('buildWakeClosingReply adapts to wakeWordEnabled and ownerName cleanly', () => {
  const withWake = buildWakeClosingReply({
    ownerName: 'Pak Budi Santoso',
    wakeWordEnabled: true,
  });
  assert.match(withWake.text, /Pak Budi/);
  assert.match(withWake.text, /Hi Notara/);
  assert.doesNotMatch(withWake.text, /[*#_·`]/);

  const withoutWake = buildWakeClosingReply({
    ownerName: '',
    wakeWordEnabled: false,
  });
  assert.match(withoutWake.text, /mikrofon/i);
  assert.doesNotMatch(withoutWake.text, /  /);
});

test('shouldContinueHandsFreeConversation enforces active-loop rules and guardrails', () => {
  const base = {
    isHandsFreeSession: true,
    isDrawerOpen: true,
    isOnline: true,
    hasResponse: true,
    hasHighRiskPending: false,
    hasPendingAfterTurn: false,
    userText: 'Catat Aqua 600ml laku 5',
  };

  assert.equal(shouldContinueHandsFreeConversation(base), true);
  assert.equal(
    shouldContinueHandsFreeConversation({ ...base, hasPendingAfterTurn: true }),
    true,
  );
  // Stop on high-risk PIN card
  assert.equal(
    shouldContinueHandsFreeConversation({
      ...base,
      hasHighRiskPending: true,
      hasPendingAfterTurn: true,
    }),
    false,
  );
  // Stop when user said "oke makasih" and no pending cards remain
  assert.equal(
    shouldContinueHandsFreeConversation({
      ...base,
      userText: 'oke makasih',
      hasPendingAfterTurn: false,
    }),
    false,
  );
  // Continue if pending card still exists even with polite thanks
  assert.equal(
    shouldContinueHandsFreeConversation({
      ...base,
      userText: 'oke makasih',
      hasPendingAfterTurn: true,
    }),
    true,
  );
  // Stop when drawer closed, offline, or non-hands-free
  assert.equal(shouldContinueHandsFreeConversation({ ...base, isDrawerOpen: false }), false);
  assert.equal(shouldContinueHandsFreeConversation({ ...base, isOnline: false }), false);
  assert.equal(
    shouldContinueHandsFreeConversation({ ...base, isHandsFreeSession: false }),
    false,
  );
});
