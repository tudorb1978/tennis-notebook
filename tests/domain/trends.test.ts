import assert from 'node:assert/strict';
import { test } from 'node:test';
import { presets } from '../../src/domain/presets.ts';
import { emptyObservations } from '../../src/domain/points.ts';
import { emptyDraft } from '../../src/storage/model.ts';
import type { StartedMatchRecord } from '../../src/storage/model.ts';
import { findMetric, metricGroups } from '../../src/reports/trendMetrics.ts';
import { trendPeriods, trendSeries, rateLabel } from '../../src/reports/trends.ts';

function game(date: string, winner: 0 | 1, recorded = 0): StartedMatchRecord {
  const createdAt = date + 'T10:00:00Z';
  return {
    id: date, createdAt, updatedAt: createdAt, date, schemaVersion: 1, revision: 1,
    players: [{ id: 'own', name: 'Alex' }, { id: null, name: 'Sam' }],
    group: '', round: '', venue: '', surface: '', conditions: '', mode: 'detailed',
    format: presets['single-tiebreak'], firstServer: 0, draft: emptyDraft(),
    events: Array.from({ length: 7 }, (_, i) => ({
      type: 'point', id: String(i), input: { type: 'winner-only', winner,
        ...(i < recorded && { observations: { ...emptyObservations(), firstServe: 'in',
          playerNotes: [['positive-attitude', 'great-effort'], []] } }),
      },
    })),
  };
}

test('Adjacent weeks follow the last completed match and include both boundary dates', () => {
  const unfinished = game('2026-12-25', 0);
  const matches = [
    { ...unfinished, events: unfinished.events.slice(0, 2) },
    game('2026-12-19', 0), game('2026-11-21', 1), game('2026-10-25', 0),
    game('2026-11-22', 1), game('2026-10-24', 0),
  ];
  assert.equal(trendPeriods(matches, 'other', '4w'), null);
  const periods = trendPeriods(matches, 'own', '4w')!;
  assert.deepEqual(periods.previous.entries.map(e => e.match.date), ['2026-10-25', '2026-11-21']);
  assert.deepEqual(periods.recent.entries.map(e => e.match.date), ['2026-11-22', '2026-12-19']);
  assert.equal(trendSeries(periods.recent, findMetric('sets').item).rate, null);
  assert.equal(trendSeries(periods.recent, findMetric('matches').item).rate, 50);
});

test('Unequal samples are weighted by opportunities, with genuine zeroes and missing observations kept distinct', () => {
  const games = [game('2026-10-01', 0, 7), game('2026-10-02', 1, 1), game('2026-10-03', 0)];
  const periods = trendPeriods(games, 'own', '5m')!;
  const series = (id: string) => trendSeries(periods.recent, findMetric(id).item);
  const first = series('ownFirst');
  assert.deepEqual(first.matches.map(m => m.rate), [100, 0, null]);
  assert.equal(first.contributing, 2);
  assert.equal(first.rate, 75);
  assert.equal(first.coverage.serves, 8);
  assert.equal(series('facingFirst').count, 4);
  assert.equal(series('serving').total, 9);
  assert.equal(series('returning').total, 12);
  assert.equal(series('Positive').count, 8);
  assert.equal(series('great-effort').count, 8);
  assert.equal(series('unforcedErrors-backhand').rate, null);
  assert.equal(series('ownSecond').rate, null);
  assert.equal(rateLabel(series('points').rate), '66.7%');
  assert.equal(periods.previous.entries.length, 0);
  const metrics = metricGroups.flatMap(group => group.metrics);
  assert.equal(new Set(metrics.map(m => m.id)).size, metrics.length);
  for (const metric of metrics) {
    const value = series(metric.id);
    assert.ok(value.count >= 0 && value.count <= value.total, metric.label);
  }
});

test('Last N matches are sorted within the day and do not overlap the previous period', () => {
  const games = Array.from({ length: 12 }, (_, i) => ({
    ...game('2026-09-30', 0), id: String(i), createdAt: new Date(1000 * i).toISOString(),
  })).reverse();
  const periods = trendPeriods(games, 'own', '5m')!;
  assert.deepEqual(periods.recent.entries.map(e => e.match.id), ['7', '8', '9', '10', '11']);
  assert.deepEqual(periods.previous.entries.map(e => e.match.id), ['2', '3', '4', '5', '6']);
});
