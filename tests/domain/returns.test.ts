import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyObservations, recordPoint, summarisePoints, type PointInput, type PointObservations } from '../../src/domain/points.ts';
import { countPointNotes } from '../../src/domain/pointNotes.ts';
import { poolSummaries } from '../../src/domain/poolSummaries.ts';
import { presets } from '../../src/domain/presets.ts';
import { createScore } from '../../src/domain/scoring.ts';
import { returnInsight } from '../../src/reports/matchComparison.ts';
import { returnReport, returnRows, strokeColumns } from '../../src/reports/returns.ts';

const score = createScore(presets['fast4-single'], 0);
const point = (input: PointInput) => recordPoint(score, input).point;
const observations = (obs: Partial<PointObservations>) => ({ ...emptyObservations(), ...obs });
const first = observations({ firstServe: 'in', returnStroke: 'forehand', returnResult: 'in' });
const second = observations({ firstServe: 'fault', returnStroke: 'backhand', returnResult: 'error' });
const inPlay = point({ type: 'winner-only', winner: 1, observations: first });
const missed = point({ type: 'ending', actor: 1, ending: 'unforced-error', stroke: 'backhand', observations: second });

test('Returns separate outright winners, misses and subsequent rallies, using the return stroke', () => {
  const { players: [, receiver] } = summarisePoints([
    point({ type: 'ace', actor: 0 }), point({ type: 'double-fault', actor: 0 }),
    point({ type: 'winner-only', winner: 1 }),
    point({ type: 'ending', actor: 1, ending: 'winner', stroke: 'forehand', observations: { ...first, returnResult: 'winner' } }),
    inPlay, point({ type: 'ending', actor: 0, ending: 'winner', stroke: 'backhand', observations: first }),
    missed, point({ type: 'ending', actor: 1, ending: 'forced-error', stroke: 'backhand', observations: second }),
    point({ type: 'winner-only', winner: 0, observations: observations({ returnResult: 'error' }) }),
  ]);
  const report = returnReport(receiver);
  assert.deepEqual(report.all.total, { attempts: 6, won: 2, winners: 1, returned: 3, missed: 3,
    rallies: 2, ralliesWon: 1, forced: 1, unforced: 1, unclassified: 1 });
  assert.equal(report.all.skipped, 1);
  assert.equal(report.unknownServe, 1);
  assert.equal(report.first.forehand.attempts, 3);
  assert.equal(report.second.backhand.attempts, 2);
  assert.equal(report.all.unknown.unclassified, 1);
  assert.equal(receiver.byStroke.forehand.winners, 1);
  assert.equal(receiver.byStroke.backhand.unforcedErrors, 1);
  const columns = strokeColumns(report.all);
  const rows = returnRows(columns.map(c => c.figures), report.all.total.attempts);
  assert.deepEqual(rows.find(row => row.label === 'Attempts')?.values, ['3 (50%)', '2 (33%)', '1 (17%)']);
  assert.deepEqual(rows.find(row => row.label === 'Points won')?.values, ['2 (67%)', '0 (0%)', '0 (0%)']);
  assert.deepEqual(rows.find(row => row.label === 'Rallies won')?.values, ['1 (50%)', '—', '—']);
});

test('Actual server determines the receiver and pooled rates use all attempts', () => {
  const switched = point({ type: 'winner-only', actualServer: 1, winner: 0, observations: first });
  const parts = [[inPlay, inPlay, inPlay], [missed, switched]];
  const { stats } = poolSummaries(parts.map(points => ({ stats: summarisePoints(points), noteCounts: countPointNotes(points) })));
  assert.deepEqual(stats, summarisePoints(parts.flat()));
  assert.equal(returnReport(stats.players[0]).first.forehand.ralliesWon, 1);
  const rows = returnRows(stats.players.map(p => returnReport(p).all.total));
  assert.deepEqual(rows.find(row => row.label === 'Returns in')?.values, ['1 (100%)', '3 (75%)']);
});

test('Return comparisons need enough attempts on both sides and enough known strokes', () => {
  const fh = Array(16).fill(inPlay);
  const bh = Array(8).fill(missed);
  const skipped = point({ type: 'winner-only', winner: 0 });
  const compare = (points: typeof inPlay[]) => returnInsight(summarisePoints(points).players[1], 'Harry');
  assert.equal(compare([...fh, ...bh.slice(1)]), null);
  assert.equal(compare([...fh, ...bh, ...Array(11).fill(skipped)]), null);
  assert.match(compare([...fh, ...bh])!, /100% of forehand returns .*0% of backhand returns .*All 8 unforced return errors came on the backhand/);
  const made = point({ type: 'winner-only', winner: 1, observations: { ...first, returnStroke: 'backhand' } });
  assert.match(compare([...fh, ...Array(8).fill(made)])!, /forehand on 16 of 24 return attempts/);
  assert.equal(compare([...fh, ...Array(16).fill(made)]), null);
});
