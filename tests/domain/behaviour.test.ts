import { test } from 'node:test';
import assert from 'node:assert/strict';
import { replayMatch, type MatchEvent } from '../../src/domain/history.ts';
import { emptyObservations } from '../../src/domain/points.ts';
import { presets } from '../../src/domain/presets.ts';
import { behaviourSummary } from '../../src/reports/behaviour.ts';

const format = presets['fast4-match-tiebreak'];
const point = (i: number): MatchEvent => ({
  id: 'p' + i, type: 'point', input: {
    type: 'winner-only', winner: i <= 16 ? 0 : 1,
    observations: { ...emptyObservations(), incidents: i === 16 ? [['reset', 'great-effort'], ['frustration']] : [[], []] },
  },
});
const period = (id: string, side: 0 | 1, active: boolean): MatchEvent =>
  ({ id, type: 'observation', side, key: 'frustration', active });

test('A period spanning two sets counts once in the match and only includes the relevant points in each set', () => {
  const events: MatchEvent[] = [
    ...Array.from({ length: 14 }, (_, i) => point(i + 1)),
    period('a', 0, true), point(15), point(16), period('b', 1, true), point(17),
    period('c', 0, false), point(18), period('d', 0, true), point(19), period('e', 0, false),
    ...Array.from({ length: 14 }, (_, i) => point(i + 20)),
  ];
  const projection = replayMatch(format, 0, events);
  const all = behaviourSummary(projection, null);
  assert.equal(all.pointCount, 33);
  assert.deepEqual(all.players[0]?.rows, [{ key: 'frustration', occurrences: 2, covered: 4 }]);
  assert.deepEqual(all.players[1]?.rows, [{ key: 'frustration', occurrences: 1, covered: 17 }]);
  const first = behaviourSummary(projection, 0);
  assert.deepEqual(first.incidents, [
    { key: 'great-effort', values: [1, 0] }, { key: 'reset', values: [1, 0] }, { key: 'frustration', values: [0, 1] },
  ]);
  assert.deepEqual(first.players[1]?.rows, []);
  assert.deepEqual(first.ranges.map(p => [p.start, p.end]), [[14, 16]]);
  const second = behaviourSummary(projection, 1);
  assert.deepEqual(second.incidents, []);
  assert.deepEqual(second.players[0]?.rows, [{ key: 'frustration', occurrences: 2, covered: 2 }]);
  assert.deepEqual(second.ranges.map(p => [p.start, p.end]), [[16, 17], [16, 32], [18, 19]]);
  const decider = behaviourSummary(projection, 2);
  assert.deepEqual(decider.ranges.map(p => [p.start, p.end]), [[32, null]]);
  assert.deepEqual(decider.players[1]?.rows, [{ key: 'frustration', occurrences: 1, covered: 1 }]);
  assert.deepEqual(behaviourSummary(projection, null), all);
});

test('Unmarked points and periods waiting for their first point contribute no observations', () => {
  const projection = replayMatch(format, 0, [point(1), period('pending', 1, true)]);
  for (const scope of [null, 0, 1]) {
    const result = behaviourSummary(projection, scope);
    assert.deepEqual(result.incidents, []);
    assert.deepEqual(result.ranges, []);
    assert.deepEqual(result.players.flatMap(p => p.rows), []);
  }
});
