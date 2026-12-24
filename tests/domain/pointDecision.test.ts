import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendEvent, editImpact, replayMatch, undoLast } from '../../src/domain/history.ts';
import type { MatchEvent } from '../../src/domain/history.ts';
import { canChooseServe, decidePoint, finalHitter } from '../../src/domain/pointDecision.ts';
import { clearReturn, emptyObservations, pointWinner } from '../../src/domain/points.ts';
import type { PointInput } from '../../src/domain/points.ts';
import { presets } from '../../src/domain/presets.ts';
import { other } from '../../src/domain/scoring.ts';

const format = presets['fast4-match-tiebreak'];

test('Changing the detail level keeps the award for either player across all ending types', () => {
  for (const server of [0, 1] as const) {
    for (const outcome of ['winner', 'forced-error', 'unforced-error', 'ace', 'double-fault'] as const) {
      const input: PointInput = outcome === 'ace' || outcome === 'double-fault'
        ? { type: outcome, actor: server, actualServer: server }
        : { type: 'ending', ending: outcome, stroke: 'backhand', actor: server, actualServer: server };
      const winner = pointWinner(input);
      assert.equal(winner, outcome === 'ace' || outcome === 'winner' ? server : other(server));
      const events: MatchEvent[] = [{ id: 'p', type: 'point', input }];
      const edited = appendEvent(format, 0, events, { type: 'edit-point', targetId: 'p', id: 'e', input: { type: 'winner-only', winner } });
      assert.deepEqual(replayMatch(format, 0, edited).score, replayMatch(format, 0, events).score);
      assert.equal(replayMatch(format, 0, edited).points[0]!.server, server);
      for (const ending of ['winner', 'forced-error', 'unforced-error'] as const) {
        const actor = finalHitter(winner, ending);
        assert.equal(pointWinner({ type: 'ending', actor, ending, stroke: 'forehand' }), winner);
      }
    }
  }
});

test('Live and edited serve strokes share eligibility, normalisation and statistics', () => {
  for (const server of [0, 1] as const) {
    const obs = emptyObservations();
    assert.equal(canChooseServe(server, 'forced-error', server, obs), false);
    assert.equal(canChooseServe(other(server), 'winner', server, obs), false);
    assert.equal(canChooseServe(server, 'winner', server, { ...obs, returnResult: 'in' }), false);
    for (const ending of ['winner', 'unforced-error', 'forced-error'] as const) {
      const input: PointInput = { type: 'ending', ending, actor: server, actualServer: server, stroke: 'serve', observations: obs };
      const original: MatchEvent[] = [{ type: 'point', id: 'p', input: { type: 'winner-only', winner: server, actualServer: server } }];
      const edit: MatchEvent = { type: 'edit-point', targetId: 'p', id: 'e', input };
      if (ending === 'forced-error') {
        assert.throws(() => appendEvent(format, 0, original, edit), /forced error/);
        assert.throws(() => appendEvent(format, 0, [], { id: 'p', type: 'point', input }), /forced error/);
        continue;
      }
      assert.ok(canChooseServe(server, ending, server, obs));
      const saved = appendEvent(format, 0, original, edit);
      assert.equal(appendEvent(format, 0, saved, edit), saved);
      const result = replayMatch(format, 0, saved);
      const live = replayMatch(format, 0, appendEvent(format, 0, [], { id: 'p', type: 'point', input }));
      assert.deepEqual(result.points, live.points);
      assert.deepEqual(result.stats, live.stats);
      const stats = result.stats.players[server];
      assert.equal(ending === 'winner' ? stats.aces : stats.doubleFaults, 1);
      assert.equal(stats.firstServesObserved, ending === 'winner' ? 0 : 1);
    }
  }
});

test('A missed return must agree with the winner and final shot until explicitly cleared', () => {
  const observations = { ...emptyObservations(), firstServe: 'in', returnResult: 'error', returnStroke: 'forehand', notes: 'Windy' } as const;
  for (const server of [0, 1] as const) {
    const receiver = other(server);
    const wrong = { type: 'winner-only', winner: receiver, observations, actualServer: server } as const;
    const right = { ...wrong, winner: server };
    const error = { type: 'ending', actor: receiver, ending: 'forced-error', stroke: 'forehand', observations } as const;
    assert.ok('input' in decidePoint(right, server));
    assert.ok('input' in decidePoint(error, server));
    assert.ok('issue' in decidePoint({ ...error, stroke: 'backhand' }, server));
    assert.ok('issue' in decidePoint({ ...error, ending: 'winner', actor: server }, server));
    assert.throws(() => appendEvent(format, 0, [], { id: 'p', type: 'point', input: wrong }), /missed return/);
    assert.deepEqual(clearReturn(observations), { ...emptyObservations(), firstServe: 'in', notes: 'Windy' });
    const old: MatchEvent[] = [{ id: 'p', type: 'point', input: wrong }];
    const notes = { ...wrong, observations: { ...observations, notes: 'Old point' } };
    const saved = appendEvent(format, 0, old, { id: 'e', type: 'edit-point', targetId: 'p', input: notes });
    assert.equal(replayMatch(format, 0, saved).points[0]!.observations?.notes, 'Old point');
  }
});

test('An edit across sets previews point 17 and preserves later service through reload and undo', () => {
  for (const actualServer of [undefined, 0, 1] as const) {
    const events: MatchEvent[] = Array.from({ length: 16 }, (_, i) => ({
      id: String(i + 1), type: 'point', input: { type: 'winner-only', winner: 0 },
    }));
    events.push({ id: '17', type: 'point', input: { type: 'winner-only', winner: 1, ...(actualServer === undefined ? {} : { actualServer }) } });
    const before = replayMatch(format, 0, events);
    const edited = appendEvent(format, 0, events, { id: 'edit', type: 'edit-point', targetId: '16', input: { type: 'winner-only', winner: 1 } });
    const after = replayMatch(format, 0, JSON.parse(JSON.stringify(edited)));
    const impact = editImpact(before, after, '16')!;
    assert.deepEqual([impact.first, impact.last, impact.count], [17, 17, 1]);
    assert.equal(impact.before.current!.index, 1);
    assert.equal(impact.after.current!.index, 0);
    assert.deepEqual(impact.after.current!.games, [3, 0]);
    assert.deepEqual(impact.after.current!.points, [3, 2]);
    assert.equal(before.points[16]!.server, after.points[16]!.server);
    assert.deepEqual(replayMatch(format, 0, undoLast(format, 0, edited, 'undo')).points, before.points);
  }
});

test('In-game edits stay quiet, while entering or leaving a tie-break shows the affected range', () => {
  const events: MatchEvent[] = [{ type: 'correction', id: 's', reason: 'Catch up',
    correction: { games: [3, 2], points: [0, 3], nextServer: 1 } }];
  for (const id of ['a', 'b', 'c']) events.push({ type: 'point', id, input: { type: 'winner-only', winner: 1 } });
  const before = replayMatch(format, 0, events);
  const change = (targetId: string) => replayMatch(format, 0, appendEvent(format, 0, events,
    { id: 'e', type: 'edit-point', targetId, input: { type: 'winner-only', winner: 0 } }));
  assert.equal(editImpact(before, change('b'), 'b'), null);
  const impact = editImpact(before, change('a'), 'a')!;
  assert.deepEqual([impact.first, impact.last], [2, 3]);
});

test('Correcting the last point to finish a match requires review even without later points', () => {
  const single = presets['fast4-single'];
  const events: MatchEvent[] = [
    { id: 's', type: 'correction', reason: 'Catch up', correction: { games: [3, 0], points: [3, 0], nextServer: 0 } },
    { id: 'p', type: 'point', input: { type: 'winner-only', winner: 1 } },
  ];
  const before = replayMatch(single, 0, events);
  const edited = appendEvent(single, 0, events, { id: 'e', type: 'edit-point', targetId: 'p', input: { type: 'winner-only', winner: 0 } });
  const impact = editImpact(before, replayMatch(single, 0, edited), 'p')!;
  assert.equal(impact.count, 0);
  assert.equal(impact.after.status, 'completed');
});
