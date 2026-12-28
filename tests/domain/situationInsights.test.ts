import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fact as f } from '../../src/domain/situations.ts';
import { playerInsights } from '../../src/reports/playerInsights.ts';
import { trendPeriods } from '../../src/reports/trends.ts';
import { situationLibrary } from '../fixtures/situationLibrary.ts';

function period() {
  const { matches, players } = situationLibrary();
  return trendPeriods(matches, players[0]!.id, '10m')!;
}

test('Pressure compares the same serving role and overlapping stakes only count once', () => {
  const { recent, previous } = period();
  const cards = playerInsights(recent, previous, '10m', 'pressure');
  const totals = (id: string) => {
    const card = cards.find(c => c.id === id)!;
    return [card.recent.count, card.recent.total, card.comparison?.count, card.comparison?.total];
  };
  assert.deepEqual(totals('pressure-breakChance'), [10, 120, 90, 90]);
  assert.deepEqual(totals('pressure-breakFaced'), [30, 30, 90, 180]);
  assert.deepEqual(totals('pressure-stakes'), [40, 150, 180, 270]);
  assert.equal(cards.length, 3);
});

test('Next-point results match the observed losses and count each run only once', () => {
  const { recent, previous } = period();
  const cards = playerInsights(recent, previous, '10m');
  const recovery = cards.find(c => c.id === 'recovery-unforced')!;
  assert.equal(recovery.recent.count, 60);
  assert.equal(recovery.recent.total, 60);
  assert.equal(recovery.comparison?.total, 140);
  assert.equal(recovery.comparison?.count, 0);
  const runs = cards.find(c => c.id === 'momentum-runs')!;
  assert.equal(runs.recent.count, 40);
  assert.equal(runs.recent.total, 60);
  assert.equal(runs.comparison?.count, 30);
  assert.equal(runs.comparison?.total, 60);
  assert.ok(cards.every(c => !('question' in c)));
});

test('Unknown losses suppress recovery comparisons, while score-based pressure still works', () => {
  const { recent, previous } = period();
  for (const entry of recent.entries.slice(0, 4)) {
    entry.summary = { ...entry.summary, situations: entry.summary.situations.map(flags =>
      flags & ~(f.knownEnding | f.unforced)) };
  }
  assert.ok(!playerInsights(recent, previous, '10m', 'recovery').some(c => c.id === 'recovery-unforced'));
  assert.ok(playerInsights(recent, previous, '10m', 'pressure').some(c => c.id === 'pressure-stakes'));
});

test('Score adjustments interrupt runs and next-point observations', () => {
  const { recent, previous } = period();
  for (const entry of recent.entries) {
    const situations = entry.summary.situations.map((flags, i, points) =>
      i % 7 === 3 || (points[i - 1]! & f.unforced) ? flags | f.adjusted : flags);
    entry.summary = { ...entry.summary, situations };
  }
  const cards = playerInsights(recent, previous, '10m');
  assert.ok(!cards.some(c => c.id === 'recovery-unforced' || c.id === 'momentum-runs'));
  assert.ok(cards.some(c => c.id === 'pressure-breakChance'));
});
