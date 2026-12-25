import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVoiceMeterBars,
  extractRecognitionTranscript,
  mergeCommittedTranscript,
} from '../src/lib/liveTranscript.js';

test('extractRecognitionTranscript separates finalized and interim speech segments', () => {
  const fakeResults = [
    { isFinal: true, 0: { transcript: '  Catat Aqua 600ml ' } },
    { isFinal: true, 0: { transcript: 'laku lima' } },
    { isFinal: false, 0: { transcript: 'sama teh pucuk' } },
  ];

  const out = extractRecognitionTranscript(fakeResults);
  assert.equal(out.finalText, 'Catat Aqua 600ml laku lima');
  assert.equal(out.interimText, 'sama teh pucuk');
  assert.equal(out.combinedText, 'Catat Aqua 600ml laku lima sama teh pucuk');
});

test('extractRecognitionTranscript handles empty or malformed inputs safely', () => {
  assert.deepEqual(extractRecognitionTranscript(null), {
    finalText: '',
    interimText: '',
    combinedText: '',
  });
  assert.deepEqual(extractRecognitionTranscript([]), {
    finalText: '',
    interimText: '',
    combinedText: '',
  });
});

test('mergeCommittedTranscript joins across restarts without duplicating prefixes', () => {
  const merged = mergeCommittedTranscript('Catat Indomie goreng', 'tiga bungkus', 'dan telur');
  assert.equal(merged.finalText, 'Catat Indomie goreng tiga bungkus');
  assert.equal(merged.interimText, 'dan telur');
  assert.equal(merged.combinedText, 'Catat Indomie goreng tiga bungkus dan telur');

  // Mobile Chrome prefix repetition guard
  const deduped = mergeCommittedTranscript(
    'Catat Indomie goreng',
    'Catat Indomie goreng tiga bungkus',
    'Catat Indomie goreng tiga bungkus satu lagi',
  );
  assert.equal(deduped.finalText, 'Catat Indomie goreng tiga bungkus');
  assert.equal(deduped.interimText, 'satu lagi');
  assert.equal(deduped.combinedText, 'Catat Indomie goreng tiga bungkus satu lagi');
});

test('computeVoiceMeterBars stays bounded between 5px and 16px across audio levels', () => {
  const quiet = computeVoiceMeterBars(0, false);
  const loud = computeVoiceMeterBars(1, true);
  assert.equal(quiet.length, 4);
  assert.equal(loud.length, 4);
  for (const h of quiet) {
    assert.ok(h >= 5 && h <= 16, `Expected quiet height in 5..16, got ${h}`);
  }
  for (const h of loud) {
    assert.ok(h >= 5 && h <= 16, `Expected loud height in 5..16, got ${h}`);
  }
  assert.ok(loud[1] > quiet[1], 'Loud voice should render taller peak bar than silence');
});
