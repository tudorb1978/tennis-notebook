import { test } from 'node:test';
import assert from 'node:assert/strict';
import { replayMatch, type MatchEvent } from '../../src/domain/history.ts';
import { emptyObservations } from '../../src/domain/points.ts';
import { presets } from '../../src/domain/presets.ts';
import type { Incident } from '../../src/domain/observations.ts';
import { periodPerformance } from '../../src/reports/periodPerformance.ts';
import { incidentResponse } from '../../src/reports/incidentResponse.ts';
import { behaviourSummary } from '../../src/reports/behaviour.ts';
import { behaviourTimeline, observationsAt, nearestBandPoint } from '../../src/reports/behaviourTimeline.ts';
import { buildMomentumChart } from '../../src/reports/momentumChart.ts';
import { buildPointByPoint } from '../../src/reports/pointByPoint.ts';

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

test('Timeline keeps momentum and full ranges across sets and groups simultaneous tags into one stop', () => {
  const projection = replayMatch(format, 0, [
    ...Array.from({ length: 14 }, (_, i) => point(i + 1)),
    period('a', 0, true), point(15),
    { id: 'b', type: 'observation', side: 0, key: 'tired', active: true },
    point(16), point(17), period('c', 0, false), point(18),
  ]);
  const momentum = buildMomentumChart(buildPointByPoint(projection, ['Stefan', 'Harry']));
  const match = behaviourTimeline(projection, momentum, null, 0);
  assert.deepEqual(match.sections, [{ stage: 0, offset: 0 }, { stage: 1, offset: 16 }]);
  assert.deepEqual(match.stops.map(e => e.point.number), [15, 16]);
  assert.deepEqual(match.markers[0]?.tones, ['positive']);
  assert.deepEqual(observationsAt(match, 16).keys, ['reset', 'great-effort']);
  assert.deepEqual(observationsAt(match, 16).periods.map(p => p.key), ['frustration', 'tired']);
  assert.deepEqual(observationsAt(match, 14), { keys: [], periods: [] });
  const other = behaviourTimeline(projection, momentum, null, 1);
  assert.deepEqual(observationsAt(other, 16), { keys: ['frustration'], periods: [] });
  assert.deepEqual(other.markers[0]?.tones, ['negative']);
  const zoom = behaviourTimeline(projection, momentum, 1, 0);
  assert.equal(zoom.data[0]?.balance, 3);
  assert.deepEqual(zoom.stops.map(e => e.point.number), [17]);
  assert.deepEqual(zoom.tracks.flatMap(t => t.bands.map(b => [b.from, b.to])), [[17, 17], [17, 18]]);
  assert.deepEqual(observationsAt(zoom, 17).periods.map(p => [p.start, p.end]), [[14, 17], [15, null]]);
  assert.deepEqual(observationsAt(zoom, 18).periods.map(p => p.key), ['tired']);
  assert.equal(behaviourTimeline(projection, momentum, 1, 1).stops.length, 0);
  assert.equal(behaviourTimeline(projection, momentum, 2, 0).data.length, 0);
});

test('Tapping a band picks the actual point inside it or snaps to the closest endpoint in gaps', () => {
  const bands = [{ from: 3, to: 6 }, { from: 11, to: 15 }];
  assert.deepEqual([1, 5, 8, 9, 11, 18].map(n => nearestBandPoint(bands, n)), [3, 5, 6, 11, 11, 15]);
});

const tagged = (id: string, winner: 0 | 1, own: Incident[], opponent: Incident[] = []): MatchEvent => ({
  id, type: 'point', input: {
    type: 'winner-only', winner, observations: { ...emptyObservations(), incidents: [own, opponent] },
  },
});

test('Incident responses separate wins and losses, count overlapping groups and keep other tags in the comparison', () => {
  const match = replayMatch(format, 0, [
    tagged('1', 1, ['frustration', 'reset']), tagged('2', 0, ['frustration']),
    tagged('3', 1, ['frustration']), tagged('4', 1, ['reset'], ['frustration', 'distress']),
    tagged('5', 0, []), tagged('6', 1, ['frustration']),
  ]);
  const { losses, wins } = incidentResponse(match, null);
  assert.deepEqual(losses.map(r => r.key), ['frustration', 'reset']);
  assert.deepEqual(wins.map(r => r.key), ['frustration']);
  assert.deepEqual(wins[0]!.recorded.next, { count: 0, total: 1 });
  const { recorded, other } = losses[0]!;
  assert.deepEqual(recorded.points, [
    { index: 0, following: 3 }, { index: 2, following: 3 }, { index: 5, following: 0 },
  ]);
  assert.deepEqual(recorded.next, { count: 1, total: 2 });
  assert.deepEqual(recorded.three, { count: 2, total: 6 });
  assert.deepEqual(other.points, [{ index: 3, following: 2 }]);
  assert.deepEqual(other.next, { count: 1, total: 1 });
  assert.deepEqual(other.three, { count: 0, total: 0 });
});

test('Match responses cross sets, set responses stop, and periods and opponent tags never trigger a response', () => {
  const match = replayMatch(format, 0, [
    period('a', 0, true), ...Array.from({ length: 19 }, (_, i) => point(i + 1)),
  ]);
  const all = incidentResponse(match, null);
  assert.deepEqual(all.wins.map(row => row.key), ['great-effort', 'reset']);
  assert.deepEqual(all.wins[0]!.recorded.three, { count: 0, total: 3 });
  const first = incidentResponse(match, 0).wins[0]!;
  assert.deepEqual(first.recorded.points, [{ index: 15, following: 0 }]);
  assert.equal(first.recorded.next.total, 0);
  assert.equal(first.other.next.total, 15);
  assert.equal(first.other.three.total, 39);
  assert.deepEqual(incidentResponse(match, 1), { losses: [], wins: [] });
});

test('Server changes preserve the response, score adjustments interrupt it for both groups', () => {
  const match = replayMatch(format, 0, [
    tagged('1', 1, ['rushing']),
    { id: 'change', type: 'server-change', from: 0, reason: 'manual' },
    tagged('2', 1, []),
    { id: 'adjust', type: 'correction', reason: 'Other', correction: { games: [0, 0], points: [1, 1], nextServer: 1 } },
    tagged('3', 0, []), tagged('4', 0, []),
  ]);
  const { recorded, other } = incidentResponse(match, null).losses[0]!;
  assert.deepEqual(recorded.points, [{ index: 0, following: 1 }]);
  assert.deepEqual(recorded.next, { count: 0, total: 1 });
  assert.equal(recorded.three.total, 0);
  assert.equal(other.next.total, 0);
});

test('Period performance pools points, separates overlaps and ignores incidents and opponent periods', () => {
  const projection = replayMatch(format, 0, [
    period('opponent', 1, true), tagged('1', 0, ['frustration']),
    period('first', 0, true), tagged('2', 0, []), period('stop', 0, false),
    tagged('3', 1, []), period('second', 0, true),
    { id: 'overlap', type: 'observation', key: 'tired', side: 0, active: true },
    tagged('4', 1, []), tagged('5', 1, []), tagged('6', 1, []), period('end', 0, false),
    tagged('7', 0, []),
  ]);
  const rows = periodPerformance(projection, null);
  const { during, outside } = rows.find(r => r.key === 'frustration')!;
  assert.deepEqual(during.rates.won, { count: 1, total: 4 });
  assert.deepEqual(outside.rates.won, { count: 2, total: 3 });
  assert.deepEqual(during.ranges.map(r => [r.start, r.end, r.won]), [[1, 2, 1], [3, 6, 0]]);
  assert.deepEqual(outside.ranges.map(r => [r.start, r.end, r.won]), [[0, 1, 1], [2, 3, 0], [6, 7, 1]]);
  assert.deepEqual(rows.find(r => r.key === 'tired')!.during.ranges, [{ start: 3, end: 7, won: 1, active: true }]);
  assert.deepEqual(periodPerformance(replayMatch(format, 0, [period('opp', 1, true),
    tagged('1', 0, ['frustration']), period('pending', 0, true)]), null), []);
});

test('Period performance clips at set boundaries, keeps match point numbers and handles full coverage', () => {
  const projection = replayMatch(format, 0, [
    ...Array.from({ length: 14 }, (_, i) => point(i + 1)),
    period('span', 0, true), point(15), point(16), point(17), point(18),
  ]);
  assert.deepEqual(periodPerformance(projection, null)[0]!.during.rates.won, { count: 2, total: 4 });
  const first = periodPerformance(projection, 0)[0]!;
  assert.deepEqual(first.during.ranges, [{ start: 14, end: 16, active: false, won: 2 }]);
  assert.equal(first.outside.rates.won.total, 14);
  const second = periodPerformance(projection, 1)[0]!;
  assert.deepEqual(second.during.ranges, [{ start: 16, end: 18, active: true, won: 0 }]);
  assert.deepEqual(second.outside.ranges, []);
  assert.equal(second.outside.rates.won.total, 0);
  assert.deepEqual(periodPerformance(projection, 2), []);
});

test('Period rates use known outcomes and actual servers, and a score adjustment adds no points', () => {
  const projection = replayMatch(format, 0, [
    period('span', 0, true),
    { id: '1', type: 'point', input: { type: 'ace', actor: 0, observations: { ...emptyObservations(), firstServe: 'in' } } },
    { id: '2', type: 'point', input: { type: 'double-fault', actor: 0 } },
    { id: 'adjust', type: 'correction', reason: 'Other', correction: { games: [0, 0], points: [2, 1], nextServer: 1 } },
    tagged('3', 0, []),
  ]);
  const rates = periodPerformance(projection, null)[0]!.during.rates;
  assert.deepEqual(rates.won, { count: 2, total: 3 });
  assert.deepEqual(rates.serving, { count: 1, total: 2 });
  assert.deepEqual(rates.returning, { count: 1, total: 1 });
  for (const sample of [rates.firstIn, rates.doubleFaults, rates.winners, rates.errors]) {
    assert.deepEqual(sample, { count: 1, total: 2 });
  }
});
