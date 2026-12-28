import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replayMatch } from '../../src/domain/history.ts';
import type { MatchEvent } from '../../src/domain/history.ts';
import { emptyObservations } from '../../src/domain/points.ts';
import { presets } from '../../src/domain/presets.ts';
import { buildMomentumChart, chartStops, nearestStop, pointAtOffset } from '../../src/reports/momentumChart.ts';
import { buildPointByPoint, matchesFilter } from '../../src/reports/pointByPoint.ts';

const format = presets['fast4-match-tiebreak'];
const names = ['Stefan', 'Harry'] as const;

test('Point-by-point reports preserve point order, stage scores and the recorded details', () => {
  const events: MatchEvent[] = [
    { id: 'first-score', type: 'correction', reason: 'Recording started late', correction: { games: [3, 3], points: [6, 5], nextServer: 1 } },
    { id: 'first-point', type: 'point', input: {
      type: 'ending', actor: 0, ending: 'winner', stroke: 'forehand', actualServer: 0,
      observations: { ...emptyObservations(), firstServe: 'fault', secondServe: 'in', returnResult: 'in', returnStroke: 'backhand',
        rallyLength: 'very-long', disputed: true, callIncorrect: true, callBy: 'official',
        playerNotes: [['great-effort'], ['frustration']], notes: 'Recovered after chasing a drop shot.' },
    } },
    { id: 'second-score', type: 'correction', reason: 'Missed games', correction: { games: [2, 3], points: [2, 3], nextServer: 0 } },
    { id: 'second-point', type: 'point', input: { type: 'winner-only', winner: 1 } },
    { id: 'third-score', type: 'correction', reason: 'Missed points', correction: { games: [0, 0], points: [9, 8], nextServer: 1 } },
    { id: 'third-point', type: 'point', input: { type: 'double-fault', actor: 1 } },
  ];
  const stages = buildPointByPoint(replayMatch(format, 0, events), names);

  assert.deepEqual(stages.map(stage => stage.rows[0]), [
    { id: 'first-score', scoreBefore: '0–0 · 0–0', scoreAfter: '3–3 · TB 6–5', reason: 'Recording started late' },
    { id: 'second-score', scoreBefore: '0–0 · 0–0', scoreAfter: '2–3 · 30–40', reason: 'Missed games' },
    { id: 'third-score', scoreBefore: '0–0', scoreAfter: '9–8', reason: 'Missed points' },
  ]);
  assert.deepEqual(stages.map(({ title, score, setTieBreak, status, points }) => [title, score, setTieBreak, status, points[0]?.number]), [
    ['Set 1', '4–3', '[5]', 'completed', 1],
    ['Set 2', '2–4', '', 'completed', 2],
    ['Match tie-break', '10–8', '', 'completed', 3],
  ]);
  assert.deepEqual(stages[0]?.points[0], {
    number: 1,
    scoreBefore: '3–3 6–5',
    winnerSide: 0,
    ending: 'Stefan · Winner · Forehand',
    serve: 'Stefan served out of turn · First serve fault · Second serve in · Return in (backhand)',
    pressure: ['Set point for Stefan'],
    labels: [
      { measurement: true, text: 'Very long rally (est. over 25 shots)', tone: 'rally' },
      { measurement: false, text: 'Call was disputed and incorrect · Call by Official', tone: 'neutral' },
      { measurement: false, text: 'Stefan · Great effort', tone: 'positive' },
      { measurement: false, text: 'Harry · Anger or frustration (racket smashing or tears)', tone: 'negative' },
    ],
    notes: 'Recovered after chasing a drop shot.',
  });
  const [shared] = buildPointByPoint(replayMatch(format, 0, events), names, false);
  assert.deepEqual(shared?.rows[0], { id: 'first-score', scoreBefore: '0–0 · 0–0', scoreAfter: '3–3 · TB 6–5', reason: 'Other' });
  assert.deepEqual(shared?.points[0]?.labels, [{ measurement: true, text: 'Very long rally (est. over 25 shots)', tone: 'rally' }]);
  assert.equal(shared?.points[0]?.notes, '');
  assert.equal(matchesFilter(shared!.points[0]!, 'pressure'), true);
  assert.equal(matchesFilter(shared!.points[0]!, 'notable'), false);
  assert.equal(matchesFilter(stages[0]!.points[0]!, 'notable'), true);
  assert.deepEqual(shared?.stats, stages[0]?.stats);
  assert.equal(stages[1]?.points[0]?.scoreBefore, '2–3 30–40');
  assert.equal(stages[1]?.points[0]?.winnerSide, 1);
  assert.equal(stages[2]?.points[0]?.scoreBefore, '9–8');
  assert.deepEqual(stages.map(stage => stage.stats.players.map(player => player.pointsWon)), [[1, 0], [0, 1], [1, 0]]);
  assert.equal(stages[2]?.stats.players[1].byStroke.serve.unforcedErrors, 1);
});

test('A score-only correction can describe an unfinished stage without inventing any points', () => {
  const events: MatchEvent[] = [
    { id: 'score', type: 'correction', reason: 'Recording started late', correction: { games: [2, 1], points: [1, 2], nextServer: 0 } },
    { id: 'stop', type: 'lifecycle', action: { type: 'abandon' } },
  ];
  const [stage] = buildPointByPoint(replayMatch(format, 0, events), names);
  assert.equal(stage?.score, '2–1 · Points 15–30');
  assert.equal(stage?.status, 'unfinished');
  assert.deepEqual(stage?.points, []);
  assert.deepEqual(stage?.rows, [
    { id: 'score', scoreBefore: '0–0 · 0–0', scoreAfter: '2–1 · 15–30', reason: 'Recording started late' },
  ]);
  assert.equal(stage?.stats.coverage.points, 0);
  assert.deepEqual(buildPointByPoint(replayMatch(format, 0, []), names), []);
});

test('Consecutive and trailing adjustments keep their order, exclude undo and never count as points', () => {
  const events: MatchEvent[] = [
    { id: 'one', type: 'point', input: { type: 'winner-only', winner: 0 } },
    { id: 'a', type: 'correction', reason: 'Different score on court', correction: { games: [2, 1], points: [3, 3], nextServer: 1 } },
    { id: 'b', type: 'correction', reason: 'I made a mistake', correction: { games: [2, 1], points: [4, 3], nextServer: 1 } },
    { id: 'two', type: 'point', input: { type: 'winner-only', winner: 1 } },
    { id: 'c', type: 'correction', reason: 'Missed a game during the rain delay', correction: { games: [2, 2], points: [0, 0], nextServer: 0 } },
    { id: 'd', type: 'correction', reason: 'Other', correction: { games: [3, 2], points: [0, 0], nextServer: 1 } },
    { id: 'undo', type: 'undo', targetId: 'd' },
  ];
  const [stage] = buildPointByPoint(replayMatch(presets['normal-best-of-three'], 0, events), names);
  assert.deepEqual(stage?.rows.map(row => 'number' in row ? row.number : 'from' in row ? row : [row.scoreBefore, row.scoreAfter, row.reason]), [
    1,
    ['0–0 · 15–0', '2–1 · 40–40', 'Different score on court'],
    ['2–1 · 40–40', '2–1 · Ad–40', 'I made a mistake'],
    2,
    ['2–1 · 40–40', '2–2 · 0–0', 'Missed a game during the rain delay'],
  ]);
  assert.equal(stage?.points.length, 2);
  assert.deepEqual(stage?.stats.players.map(player => player.pointsWon), [1, 1]);
});

test('Server changes share the adjustment timeline and do not alter set statistics or point numbers', () => {
  const events: MatchEvent[] = [
    { id: 'a', type: 'correction', correction: { games: [3, 0], points: [3, 0], nextServer: 1 }, reason: 'Other' },
    { id: 'b', type: 'server-change', from: 1, reason: 'score-adjustment' },
    { id: 'c', type: 'point', input: { type: 'ace', actor: 0, actualServer: 0 } },
    { id: 'd', type: 'server-change', from: 1, reason: 'new-set' },
    { id: 'e', type: 'point', input: { type: 'ace', actor: 0, actualServer: 0 } },
    { id: 'f', type: 'server-change', from: 0, reason: 'manual' },
    { id: 'undo', type: 'undo', targetId: 'f' },
  ];
  const stages = buildPointByPoint(replayMatch(format, 0, events), names);
  assert.deepEqual(stages.map(stage => stage.rows.map(row => 'number' in row ? row.number : row.id)), [['a', 'b', 1], ['d', 2]]);
  assert.deepEqual(stages[0]?.rows[1], { id: 'b', from: 'Harry', to: 'Stefan', score: '3–0 · 40–0', reason: 'Score adjustment' });
  assert.deepEqual(stages[1]?.rows[0], { id: 'd', from: 'Harry', to: 'Stefan', score: '0–0 · 0–0', reason: 'New set' });
  assert.deepEqual(stages.map(stage => stage.stats.players.map(player => player.aces)), [[1, 0], [1, 0]]);
});

test('A return winner stays distinct from a winner on a later shot with the same stroke', () => {
  const events = (['winner', 'in'] as const).map((returnResult): MatchEvent => ({
    id: returnResult, type: 'point', input: {
      type: 'ending', actor: 1, ending: 'winner', stroke: 'forehand',
      observations: { ...emptyObservations(), firstServe: 'in', returnStroke: 'forehand', returnResult },
    },
  }));
  const projection = replayMatch(format, 0, events);
  const [stage] = buildPointByPoint(projection, names);
  assert.deepEqual(stage?.points.map(point => [point.ending, point.serve]), [
    ['Harry · Return winner · Forehand', 'Stefan served · First serve in'],
    ['Harry · Winner · Forehand', 'Stefan served · First serve in · Return in (forehand)'],
  ]);
  assert.equal(stage?.stats.players[1].returnsIn, 2);
  assert.equal(stage?.stats.players[1].returnWinners, 1);
  assert.equal(stage?.stats.players[1].byStroke.forehand.winners, 2);
  assert.equal(stage?.stats.details.serveAndReturn.lost, 1);
  assert.equal(stage?.stats.details.unknownRallies.lost, 1);
});

test('A known miss with an unknown error type describes the receiver once without guessing the classification', () => {
  const match = replayMatch(format, 1, [
    { type: 'point', id: 'p', input: { type: 'winner-only', winner: 1,
      observations: { ...emptyObservations(), firstServe: 'in', returnResult: 'error', returnStroke: 'forehand' } } },
  ]);
  const entry = buildPointByPoint(match, names)[0]!.points[0]!;
  assert.equal(entry.ending, 'Stefan · Missed return · Forehand · Error type unknown');
  assert.equal(entry.serve, 'Harry served · First serve in');
  assert.equal(match.stats.players[0].returnsObserved, 1);
  assert.deepEqual(match.stats.players[0].byStroke.forehand, { winners: 0, unforcedErrors: 0, forcedErrors: 0 });
  assert.equal(match.stats.details.serveAndReturn.lost, 1);
});

test('Momentum uses a rolling five-point balance even across sets, with no synthetic points for adjustments', () => {
  const winners = [0, 0, 0, 0, 1, 0, 1, 1, 0] as const;
  const events: MatchEvent[] = winners.map((winner, i) => ({
    id: String(i), type: 'point', input: { type: 'winner-only', winner,
      observations: { ...emptyObservations(), notes: i === 3 || i === 6 ? 'Note' : '' } },
  }));
  events.splice(7, 0, { type: 'correction', reason: 'Other', id: 'gap', correction: { games: [1, 2], points: [1, 0], nextServer: 0 } });
  events.splice(4, 0, { type: 'server-change', id: 'server', reason: 'new-set', from: 0 });
  events.unshift({ type: 'correction', reason: 'Other', id: 'late', correction: { games: [3, 1], points: [0, 0], nextServer: 0 } });
  const data = buildMomentumChart(buildPointByPoint(replayMatch(format, 0, events), names));
  assert.deepEqual(data.map(d => d.balance), [1, 2, 3, 4, 3, 3, 1, -1, 0]);
  assert.deepEqual(data.map(d => d.start), [0, 0, 0, 0, 0, 1, 2, 7, 7]);
  assert.equal(data[4]?.stage, 1);
  assert.equal(data[4]?.changes[0]?.id, 'server');
  assert.equal(data[7]?.changes[0]?.id, 'gap');
  const notes = chartStops(data, 'notable');
  assert.deepEqual(notes.map(d => d.point.number), [4, 7]);
  assert.equal(nearestStop(notes, 6), data[6]);
  assert.equal(nearestStop(notes, 1), data[3]);
  assert.equal(pointAtOffset(data, 0, 90), data[0]);
  assert.equal(pointAtOffset(data, 90, 90), data[8]);
  assert.equal(pointAtOffset(data.slice(4), 20, 100), data[5]);
  assert.equal(chartStops(data, 'pressure')[0]?.point.number, 4);
  assert.deepEqual(buildMomentumChart([]), []);
});
