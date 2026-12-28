import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replayMatch, type MatchEvent } from '../../src/domain/history.ts';
import { emptyObservations, type PointInput } from '../../src/domain/points.ts';
import { presets, type PresetId } from '../../src/domain/presets.ts';
import type { Pair, Side } from '../../src/domain/scoring.ts';
import { indexSituations } from '../../src/domain/situations.ts';
import { analyseMomentum } from '../../src/reports/momentum.ts';
import { analyseSituations, initialSituation, type SituationSelection } from '../../src/reports/situations.ts';

const win = (winner: Side): PointInput => ({ type: 'winner-only', winner });
const fault: PointInput = { type: 'double-fault', actor: 0 };
const adjust = (games: Pair, points: Pair, nextServer: Side = 0): MatchEvent =>
  ({ type: 'correction', reason: 'Other', correction: { games, points, nextServer }, id: '' });
function play(events: (PointInput | MatchEvent)[], preset: PresetId = 'fast4-single') {
  return indexSituations(replayMatch(presets[preset], 0, events.map((event, i): MatchEvent =>
    'id' in event ? { ...event, id: String(i) } : { type: 'point', id: String(i), input: event })));
}
function read(index: Uint32Array, options: Partial<SituationSelection> = {}) {
  return analyseSituations([index], { ...initialSituation, ...options }, true);
}
function pressure(index: Uint32Array, context: SituationSelection['context']) {
  return read(index, { view: 'pressure', context }).chosen;
}

test('Recovery uses complete windows, honours actual servers and excludes unknown losses from the reference', () => {
  const index = play([fault, win(0), win(1), fault, win(0), win(1), win(1)]);
  const { chosen, points, other } = read(index);
  assert.deepEqual(points, [{ index: 0, following: 3 }, { index: 3, following: 3 }]);
  assert.deepEqual(chosen.next, { count: 2, total: 2 });
  assert.deepEqual(chosen.three, { count: 2, total: 6 });
  assert.equal(other.next.total, 0);
  assert.equal(read(index, { sameGame: true }).chosen.three.total, 3);
  const switched = play([fault, { ...win(0), actualServer: 1 }]);
  assert.equal(read(switched, { sameGame: true }).chosen.next.total, 0);
  assert.equal(read(switched).chosen.next.count, 1);
  const changed = play([fault, win(0), adjust([1, 1], [0, 0]), win(0), win(0), fault]);
  const aggregate = analyseSituations([changed, play([win(0)])], initialSituation);
  assert.deepEqual(aggregate.chosen.next, { count: 1, total: 1 });
  assert.equal(aggregate.chosen.three.total, 0);
  assert.equal(aggregate.chosen.occurrences, 2);
});

test('Edits, undo and personal tags use the effective point log and exclude the opponent’s frustration', () => {
  const input: PointInput = { type: 'ending', actor: 0, ending: 'unforced-error', stroke: 'forehand',
    observations: { ...emptyObservations(), disputed: true, playerNotes: [['frustration'], []] } };
  const index = play([win(1), { ...win(0), observations: { ...emptyObservations(), playerNotes: [[], ['frustration']] } },
    { type: 'edit-point', id: '', targetId: '0', input }, fault, { type: 'undo', id: '', targetId: '3' }]);
  for (const trigger of ['disputed', 'frustration', 'unforced'] as const) {
    const { chosen } = read(index, { trigger });
    assert.equal(chosen.occurrences, 1);
    assert.deepEqual(chosen.next, { count: 1, total: 1 });
  }
  assert.equal(read(index).chosen.occurrences, 0);
});

test('One deciding point can be break, set and match point for different players without double counting', () => {
  const index = play([adjust([3, 2], [3, 3]), fault, win(0)]);
  for (const context of ['stakes', 'breakFaced', 'setChance', 'matchChance', 'deciding'] as const)
    assert.equal(pressure(index, context).occurrences, 1);
  assert.deepEqual(pressure(index, 'stakes').doubleFaults, { count: 1, total: 1 });
  assert.deepEqual(pressure(index, 'stakes').errors, { count: 1, total: 1 });
  assert.deepEqual(pressure(index, 'servingForMatch').held, { count: 0, total: 1 });
  assert.equal(pressure(index, 'deuce').occurrences, 0);
  assert.equal(read(index, { trigger: 'broken' }).chosen.next.count, 1);
  const missed = play([adjust([2, 3], [3, 3]), { ...win(1), actualServer: 1 }]);
  assert.equal(pressure(missed, 'breakChance').occurrences, 1);
  assert.equal(pressure(missed, 'matchFaced').occurrences, 1);
  assert.equal(read(missed, { trigger: 'missedBreak' }).chosen.occurrences, 1);
  assert.equal(pressure(missed, 'servingForSet').occurrences, 0);
});

test('Closing games depend on prior sets, format and margin, and missing serve data is not a fault', () => {
  const index = play([adjust([5, 5], [3, 3]), win(0), win(0), adjust([6, 5], [3, 0]), win(0),
    adjust([5, 4], [3, 0]), { type: 'ace', actor: 0, observations: { ...emptyObservations(), firstServe: 'in' } }],
    'normal-match-tiebreak');
  assert.equal(pressure(index, 'deuce').occurrences, 1);
  assert.deepEqual(pressure(index, 'servingForSet').held, { count: 2, total: 2 });
  assert.deepEqual(pressure(index, 'servingForMatch').held, { count: 1, total: 1 });
  assert.deepEqual(pressure(index, 'servingForSet').firstIn, { count: 1, total: 1 });
  assert.equal(pressure(index, 'servingForSet').errors.total, 1);
});

test('Tie-break service rotation never creates a break or a service game', () => {
  const index = play([fault, win(0), adjust([0, 0], [6, 5]), win(0)], 'single-tiebreak');
  assert.equal(pressure(index, 'tieBreak').occurrences, 3);
  assert.equal(pressure(index, 'stakes').occurrences, 1);
  assert.equal(pressure(index, 'breakChance').occurrences, 0);
  assert.equal(pressure(index, 'servingForMatch').occurrences, 0);
  assert.equal(read(index, { sameGame: true }).chosen.occurrences, 0);
  assert.equal(read(index).chosen.next.count, 1);
});

const run = (side: Side, n = 4) => Array.from({ length: n }, () => win(side));

test('Runs count each threshold once across games, with separate matches and no phantom next point', () => {
  const a = play([...run(1, 7), win(0), win(0), ...run(1, 3)]);
  const b = play([...run(1, 3), win(0)]);
  const result = analyseMomentum([a, b], 'loss3');
  assert.deepEqual(result.longest, { win: 2, loss: 7 });
  assert.deepEqual(result.row('loss3'), { occurrences: 3, score: { count: 1, total: 2 } });
  assert.deepEqual(result.row('loss7'), { occurrences: 1, score: { count: 1, total: 1 } });
  assert.deepEqual(result.row('win2').score, { count: 0, total: 1 });
  assert.equal(result.points.length, 0);
  assert.deepEqual(result.matches.map(m => m.occurrences), [2, 1]);
  assert.deepEqual(analyseMomentum([a], 'loss3', true).points, [
    { index: 0, following: 3, response: 3 }, { index: 9, following: 2 },
  ]);
  const tie = analyseMomentum([play(run(0, 7), 'single-tiebreak')], 'win7', true);
  assert.equal(tie.row('win7').occurrences, 1);
  assert.equal(tie.row('win7').score.total, 0);
  assert.equal(tie.regular.won.total, 0);
});

test('A lead after a hold differs from a break and position is measured before the point', () => {
  const index = play([...run(0), ...run(0), ...run(1), ...run(1)]);
  const { row, points, rates } = analyseMomentum([index], 'hold', true);
  assert.deepEqual(row('level').score, { count: 4, total: 4 });
  assert.deepEqual(row('ahead').score, { count: 4, total: 12 });
  assert.deepEqual(row('farAhead').score, { count: 0, total: 4 });
  assert.equal(row('upBreak').score.total, 4);
  assert.deepEqual(row('hold').score, { count: 0, total: 1 });
  assert.deepEqual(row('breakBack').score, { count: 0, total: 1 });
  assert.deepEqual(points, [{ index: 7, following: 4, response: 4 }]);
  assert.equal(rates.won.total, 0);
  const comeback = analyseMomentum([play([...run(1), ...run(0), ...run(0)])], 'downBreak');
  assert.deepEqual(comeback.row('breakBack').score, { count: 1, total: 1 });
  assert.deepEqual(comeback.row('hold').score, { count: 1, total: 1 });
  assert.deepEqual(comeback.rates.returning, { count: 4, total: 4 });
  assert.equal(comeback.rates.errors.total, 0);
  assert.equal(comeback.rates.firstIn.total, 0);
  assert.equal(pressure(index, 'stakes').held.total, 1);
});

test('Server switches use the actual game point server and interrupted games do not count', () => {
  const switched = play([...run(1), { type: 'server-change', from: 1, reason: 'manual', id: '' },
    ...run(0).map(point => ({ ...point, actualServer: 0 as const }))]);
  assert.equal(analyseMomentum([switched], 'breakBack').matches.length, 0);
  const gap = play([...run(1), ...run(1, 2), adjust([0, 2], [0, 0]), ...run(1, 4)]);
  const { row, longest } = analyseMomentum([gap], 'loss5');
  assert.equal(longest.loss, 6);
  assert.equal(row('breakBack').score.total, 0);
  assert.equal(row('downBreak').score.total, 2);
  assert.equal(row('farBehind').score.total, 4);
  const interrupted = play([...run(0, 3), adjust([0, 0], [2, 0]), win(0)]);
  assert.equal(analyseMomentum([interrupted], 'win3').row('win3').score.total, 0);
});

test('New sets reset breaks, and a deciding tie-break counts for recovery but never as a service game', () => {
  const index = play([...run(1, 16), ...run(0, 16), ...run(0, 10)], 'fast4-match-tiebreak');
  const { row, longest } = analyseMomentum([index], 'afterLoss');
  assert.deepEqual(row('afterLoss').score, { count: 1, total: 1 });
  assert.equal(row('afterWin').score.total, 0);
  assert.equal(row('downBreak').score.total, 12);
  assert.equal(longest.win, 26);
  const tie = play([adjust([3, 3], [6, 7]), win(1), ...run(1)], 'fast4-match-tiebreak');
  assert.deepEqual(analyseMomentum([tie], 'afterTieBreak').row('afterTieBreak').score, { count: 0, total: 1 });
  const decider = play([...run(0, 16), adjust([3, 3], [6, 7]), win(1), ...run(0, 3)], 'fast4-match-tiebreak');
  assert.deepEqual(read(decider, { trigger: 'lostTieBreak' }).chosen.three, { count: 3, total: 3 });
  assert.equal(analyseMomentum([decider], 'afterTieBreak').matches.length, 0);
});

test('Score comparisons use observed denominators for serves and shots, including aces and double faults', () => {
  const index = play([fault, { type: 'ace', actor: 0, observations: { ...emptyObservations(), firstServe: 'in' } },
    win(1), { type: 'ending', actor: 0, ending: 'unforced-error', stroke: 'backhand' }]);
  const { rates } = analyseMomentum([index], 'level');
  assert.deepEqual(rates.firstIn, { count: 1, total: 2 });
  assert.deepEqual(rates.doubleFaults, { count: 1, total: 3 });
  assert.deepEqual(rates.winners, { count: 1, total: 3 });
  assert.deepEqual(rates.errors, { count: 2, total: 3 });
  assert.deepEqual(rates.serving, { count: 1, total: 4 });
});
