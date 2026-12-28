import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyObservations, summarisePoints } from '../../src/domain/points.ts';
import { replayMatch } from '../../src/domain/history.ts';
import { presets } from '../../src/domain/presets.ts';
import { countRows, coverageLabel, formattedRates, observedRate, strokeRows, strokeValues } from '../../src/reports/metrics.ts';

test('An unobserved serve differs from an observed fault and half percentages round consistently', () => {
  assert.equal(observedRate(0, 0), null);
  assert.deepEqual(observedRate(0, 1), { count: 0, total: 1, percent: 0 });
  assert.deepEqual(observedRate(1, 1), { count: 1, total: 1, percent: 100 });
  assert.deepEqual(observedRate(23, 40), { count: 23, total: 40, percent: 58 });
  const players = summarisePoints([]).players;
  players[0].firstServesObserved = 40;
  players[0].firstServesIn = 23;
  assert.deepEqual(formattedRates(players, '—')[0]?.values, ['58% (23/40)', '—']);
});

test('Single and paired stroke rows use the same order, recorded strokes and totals', () => {
  const { stats: { players } } = replayMatch(presets['fast4-single'], 0, [
    { type: 'point', id: 'a', input: { type: 'ace', actor: 0 } },
    { type: 'point', id: 'b', input: { type: 'double-fault', actor: 0 } },
    { type: 'point', id: 'c', input: { type: 'ending', actor: 1, stroke: 'unknown', ending: 'forced-error' } },
    { type: 'point', id: 'd', input: { type: 'winner-only', winner: 1 } },
  ]);
  assert.deepEqual(countRows(players).map(row => row.values), [[2, 2], [1, '—'], [1, '—'], ['—', '—']]);
  assert.deepEqual(strokeRows([players[0]]).map(row => row.stroke), ['serve', 'total']);
  assert.deepEqual(strokeRows(players).map(row => row.stroke), ['serve', 'unknown', 'total']);
  assert.deepEqual(strokeRows(players).at(-1)!.values.map(strokeValues), [[1, 1, 0], [0, 0, 1]]);
});

test('Score-only points are distinct from known zero counts in a mixed report', () => {
  const { stats } = replayMatch(presets['fast4-single'], 0, [
    { type: 'point', id: 'a', input: { type: 'winner-only', winner: 0 } },
  ]);
  assert.deepEqual(countRows(stats.players).map(row => row.values), [[1, 0], ['—', '—'], ['—', '—'], ['—', '—']]);
  assert.equal(coverageLabel(stats), 'No serve, return or shot outcomes recorded.');
  const mixed = replayMatch(presets['fast4-single'], 0, [
    { type: 'point', id: 'b', input: { type: 'winner-only', winner: 1 } },
    { type: 'point', id: 'c', input: { type: 'ending', actor: 0, ending: 'winner', stroke: 'backhand',
      observations: { ...emptyObservations(), firstServe: 'in', returnResult: 'in' } } },
  ]).stats;
  assert.deepEqual(countRows(mixed.players).map(row => row.values), [[1, 1], [0, '—'], [0, '—'], ['—', 0]]);
  assert.match(coverageLabel(mixed), /Serve outcomes 1\/2 .*Returns observed 1 .*Endings 1\/2 .*Strokes 1\/1/);
});
