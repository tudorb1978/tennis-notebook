import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { playerPerformance } from '../../src/reports/playerPerformance.ts';
import { formattedRates } from '../../src/reports/metrics.ts';
import { createMatchPDF, createPlayerPerformancePDF } from '../../src/reports/pdf.ts';
import { presets } from '../../src/domain/presets.ts';
import { emptyDraft } from '../../src/storage/model.ts';
import type { MatchRecord, StartedMatchRecord } from '../../src/storage/model.ts';
const [regular, bold, mark, wordmark] = await Promise.all([
  readFile(new URL('../../assets/DejaVuSans.ttf', import.meta.url)),
  readFile(new URL('../../assets/DejaVuSans-Bold.ttf', import.meta.url)),
  readFile(new URL('../../assets/tennis-notebook-mark.png', import.meta.url)),
  readFile(new URL('../../assets/tennis-notebook-wordmark.png', import.meta.url)),
]);
const assets = { regular, bold, mark, wordmark };
function fixture(): StartedMatchRecord {
  return { schemaVersion: 1, id: 'pdf-test', revision: 1, createdAt: '2026-11-04T12:00:00Z', updatedAt: '2026-11-04T12:00:00Z', players: [{ id: 'p1', name: 'Ștefan' }, { id: null, name: 'Émilie' }], date: '2026-11-04', group: 'Practice', round: '', venue: '', surface: 'Hard', conditions: '', format: presets['fast4-match-tiebreak'], firstServer: 0, mode: 'endings', events: [], draft: emptyDraft() };
}
test('A local PDF embeds the font, preserves Unicode names, and has valid A4 pages', async () => {
  const bytes = await createMatchPDF(fixture(), assets);
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getTitle(), 'Ștefan vs Émilie');
  assert.equal(pdf.getPageCount(), 1);
  assert.ok(bytes.length > 5000);
  assert.ok(Math.abs(pdf.getPages()[0]!.getWidth() - 595.28) < .01);
});
test('Match and set summaries require a multi-set format even when called outside the menu', async () => {
  const match = { ...fixture(), format: presets['fast4-single'] };
  await assert.rejects(createMatchPDF(match, assets, 'match-and-sets'), /unavailable for the selected match format/);
});
test('Long point notes paginate into a valid report without a native print renderer', async () => {
  const match = fixture();
  match.events = Array.from({ length: 20 }, (_, i) => ({ id: `point-${i}`, type: 'point' as const, input: { type: 'winner-only' as const, winner: 0 as const, observations: { ...emptyDraft().observations, notes: 'Backhand depth under pressure. '.repeat(30) } } }));
  const pdf = await PDFDocument.load(await createMatchPDF(match, assets, 'combined', { includeObservations: true }));
  assert.ok(pdf.getPageCount() > 2);
});
test('An adjustment without any recorded points can carry a multi-page reason', async () => {
  const match = fixture();
  match.events = [{ type: 'correction', id: 'adjust', reason: 'Score agreed after the break. '.repeat(300),
    correction: { games: [2, 1], points: [0, 0], nextServer: 1 } }];
  const pdf = await PDFDocument.load(await createMatchPDF(match, assets, 'point-by-point', { includeObservations: true }));
  assert.ok(pdf.getPageCount() > 1);
});
test('Multi-page match notes start below their heading without wasting a page', async () => {
  const match = fixture();
  match.matchNotes = Array(48).fill('Use more depth on the return.').join('\n');
  const pdf = await PDFDocument.load(await createMatchPDF(match, assets, 'combined', { includeObservations: true }));
  assert.equal(pdf.getPageCount(), 2);
});
test('Unsupported font characters fail explicitly rather than losing player names', async () => {
  const match = fixture(); match.players[0].name = '\u{10FFFF}';
  await assert.rejects(createMatchPDF(match, assets, 'combined', { includeObservations: true }), /font cannot display/);
});

test('Event results exclude unstarted matches and pool attempts from both sides before calculating rates', async () => {
  const started = fixture();
  const waiting = { ...fixture(), firstServer: null, timingStartedAt: null, id: 'waiting' };
  const first = { ...started, events: [
    { id: 'ace', type: 'point', input: { type: 'ace', actor: 0, observations: { ...emptyDraft().observations, firstServe: 'in' } } },
  ] } satisfies MatchRecord;
  const second: MatchRecord = { ...started, id: 'second', events: Array.from({ length: 3 }, (_, i) => ({
    id: 'return-' + i, type: 'point', input: {
      type: 'ending', actor: 1, ending: 'winner', stroke: 'forehand',
      observations: { ...emptyDraft().observations, firstServe: 'fault', secondServe: 'in',
        returnResult: 'winner', returnStroke: 'forehand' },
    },
  })) };
  const report = playerPerformance([first, second, waiting], 'Ștefan', 'Practice · 2026-11-04', 'Practice');
  assert.equal(report.matchCount, 2);
  assert.deepEqual(report.results.map(row => row.points), [1, 3]);
  assert.equal(report.undecided, 2);
  assert.equal(report.stats.players[1].returnWinners, 3);
  assert.deepEqual(report.stats.details.serveAndReturn, { won: 1, lost: 3 });
  assert.deepEqual(formattedRates(report.stats.players, '—')[0]?.values, ['25% (1/4)', '—']);
  const pdf = await PDFDocument.load(await createPlayerPerformancePDF(report, assets));
  assert.equal(pdf.getTitle(), 'Event report · Ștefan · Practice');
});
