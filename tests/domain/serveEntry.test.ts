import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyObservations, recordPoint, summarisePoints } from '../../src/domain/points.ts';
import { answerServeEntry, returnEndingInput, previousServeEntryStep, serveEntryStep, serveInObservations, skipServeEntry, skipToLastShot } from '../../src/domain/serveEntry.ts';
import { questionsForPoint } from '../../src/domain/pointDetails.ts';
import { decidePoint } from '../../src/domain/pointDecision.ts';
import { createScore } from '../../src/domain/scoring.ts';
import { presets } from '../../src/domain/presets.ts';

test('Skipping the serve still asks about the return without inventing service statistics', () => {
  const skipped = skipServeEntry({ observations: emptyObservations() });
  assert.equal(skipped.serveStep, 'return-result');
  assert.deepEqual(skipped.observations, emptyObservations());
  assert.equal(serveEntryStep(JSON.parse(JSON.stringify(skipped))), 'return-result');
  const finished = answerServeEntry(skipped, { ...skipped.observations, returnResult: 'in', returnStroke: 'backhand' });
  assert.equal(finished.observations.returnStroke, 'backhand');
  assert.equal(finished.serveStep, 'point-ending');
  const point = recordPoint(createScore(presets['fast4-single'], 0), {
    type: 'ending', actor: 0, ending: 'winner', stroke: 'forehand', observations: finished.observations,
  }).point;
  const stats = summarisePoints([point]);
  assert.equal(stats.players[0].firstServesObserved, 0);
  assert.equal(stats.players[0].secondServesObserved, 0);
  assert.equal(stats.players[1].returnsObserved, 1);
});

test('A direct second serve and a live fault followed by In produce identical observations and stats', () => {
  const observations = { ...emptyObservations(), firstServe: 'in', returnResult: 'in',
    returnStroke: 'forehand', notes: 'Keep me' } as const;
  const draft = { observations, serveStep: 'first-serve' as const };
  const direct = answerServeEntry(draft, serveInObservations(observations, 'second'));
  const fault = answerServeEntry(draft, { ...observations, firstServe: 'fault' });
  assert.deepEqual(direct, answerServeEntry(fault, serveInObservations(fault.observations, 'second')));
  assert.equal(direct.serveStep, 'return-result');
  assert.deepEqual(direct.observations, { ...emptyObservations(), firstServe: 'fault', secondServe: 'in', notes: 'Keep me' });
  const { point } = recordPoint(createScore(presets['fast4-single'], 0), {
    type: 'winner-only', winner: 1, observations: direct.observations,
  });
  const server = summarisePoints([point]).players[0];
  assert.equal(server.firstServesObserved, 1);
  assert.equal(server.firstServesIn, 0);
  assert.equal(server.secondServesObserved, 1);
  assert.equal(server.secondServesIn, 1);
});

test('Skipping second serve preserves the first fault and unknown return results bypass the stroke question', () => {
  const fault = answerServeEntry({ observations: emptyObservations() }, { ...emptyObservations(), firstServe: 'fault' });
  assert.equal(fault.serveStep, 'second-serve');
  const skipped = skipServeEntry(fault);
  assert.equal(skipped.serveStep, 'return-result');
  assert.equal(skipped.observations.firstServe, 'fault');
  assert.equal(skipped.observations.secondServe, 'unknown');
  const ended = skipServeEntry(skipped);
  assert.equal(ended.serveStep, 'point-ending');
  assert.equal(previousServeEntryStep(ended), 'return-result');
  assert.equal(previousServeEntryStep(skipped), 'second-serve');
  assert.equal(previousServeEntryStep(fault), 'first-serve');
});

test('Changing an earlier answer clears dependent observations while Back alone preserves them', () => {
  const observations = { ...emptyObservations(), firstServe: 'fault', secondServe: 'in',
    returnResult: 'in', returnStroke: 'backhand', notes: 'Keep this note.' } as const;
  const draft = { observations, serveStep: 'point-ending' as const };
  assert.equal(previousServeEntryStep(draft), 'return-result');
  assert.equal(draft.observations, observations);
  const first = answerServeEntry({ ...draft, serveStep: 'first-serve' }, { ...observations, firstServe: 'in' });
  assert.equal(first.serveStep, 'return-result');
  assert.equal(first.observations.secondServe, 'unknown');
  assert.equal(first.observations.returnResult, 'unknown');
  assert.equal(first.observations.returnStroke, 'unknown');
  assert.equal(first.observations.notes, observations.notes);
  const result = answerServeEntry({ ...draft, serveStep: 'return-result' }, { ...observations, returnResult: 'in', returnStroke: 'unknown' });
  assert.equal(result.serveStep, 'point-ending');
  assert.equal(result.observations.returnStroke, 'unknown');
  const skipped = skipServeEntry({ ...draft, serveStep: 'return-result' });
  assert.equal(skipped.observations.returnResult, 'unknown');
  assert.equal(skipped.observations.returnStroke, 'unknown');
});

test('Legacy drafts resume conservatively and pending winner or shot choices retain their place', () => {
  const empty = { observations: emptyObservations() };
  assert.equal(serveEntryStep(empty), 'first-serve');
  assert.equal(serveEntryStep({ observations: { ...empty.observations, firstServe: 'in' } }), 'return-result');
  assert.equal(serveEntryStep({ observations: { ...empty.observations, returnResult: 'error' } }), 'return-result');
  assert.equal(serveEntryStep({ observations: { ...empty.observations, returnStroke: 'forehand' } }), 'point-ending');
  assert.equal(serveEntryStep({ ...empty, pending: { winner: 0 } }), 'point-ending');
  assert.equal(serveEntryStep({ ...empty, pending: { actor: 1, ending: 'forced-error' } }), 'point-ending');
});

test('A successful return goes straight to the last shot, even if only the result was seen', () => {
  const observations = { ...emptyObservations(), firstServe: 'in' } as const;
  for (const returnStroke of ['forehand', 'backhand', 'unknown'] as const) {
    const result = answerServeEntry({ observations }, { ...observations, returnResult: 'in', returnStroke });
    assert.equal(serveEntryStep(result), 'point-ending');
    assert.equal(previousServeEntryStep(result), 'return-result');
    assert.equal(result.observations.returnStroke, returnStroke);
    const point = recordPoint(createScore(presets['fast4-single'], 0), {
      type: 'winner-only', winner: 1, observations: result.observations,
    }).point;
    assert.equal(summarisePoints([point]).players[1].returnsIn, 1);
  }
});

test('Older return drafts resume without awarding a point or repeating the serve', () => {
  const observations = { ...emptyObservations(), firstServe: 'in' } as const;
  for (const serveStep of ['return-stroke', 'point-ending'] as const) {
    assert.equal(serveEntryStep({ observations: { ...observations, returnResult: 'in' }, serveStep }), 'point-ending');
    assert.equal(serveEntryStep({ observations: { ...observations, returnResult: 'error' }, serveStep }), 'return-result');
  }
});

test('One-tap return winners record the receiver’s stroke and keep serve details, even after a server switch', () => {
  for (const server of [0, 1] as const) {
    const receiver = server === 0 ? 1 : 0;
    for (const stroke of ['forehand', 'backhand', 'unknown'] as const) {
      const obs = { ...emptyObservations(), firstServe: 'fault', secondServe: 'in', returnResult: 'in',
        returnStroke: 'backhand', ...(server === 0 && { firstFaultDirection: 'long' as const }) } as const;
      const input = returnEndingInput(obs, server, 'winner', stroke);
      assert.equal('input' in decidePoint(input, server), true);
      assert.equal('issue' in decidePoint(input, receiver), true);
      assert.deepEqual(questionsForPoint(input, { rallyLength: true, errorDirection: true }),
        { rallyLength: false, errorDirection: false });
      const { point } = recordPoint(createScore(presets['fast4-single'], 0), { ...input, actualServer: server });
      assert.deepEqual(point.observations, { ...obs, returnResult: 'winner', returnStroke: stroke });
      assert.equal(point.winner, receiver);
      assert.equal(point.ending, 'winner');
      assert.equal(point.stroke, stroke);
      const { players, details } = summarisePoints([point]);
      assert.equal(players[receiver].returnsObserved, 1);
      assert.equal(players[receiver].returnsIn, 1);
      assert.equal(players[receiver].returnWinners, 1);
      assert.equal(players[server].returnWinners, 0);
      assert.equal(players[receiver].byStroke[stroke].winners, 1);
      assert.equal(details.rallies['under-5'][receiver === 0 ? 'won' : 'lost'], 1);
      assert.equal(details.recordedRallies, 1);
    }
  }
});

test('Each missed return choice awards the actual server and records only known details', () => {
  const observations = { ...emptyObservations(), firstServe: 'fault', secondServe: 'in', returnResult: 'in', returnStroke: 'backhand' } as const;
  for (const server of [0, 1] as const) {
    const receiver = server === 0 ? 1 : 0;
    for (const ending of ['unforced-error', 'forced-error', 'unknown'] as const) {
      for (const stroke of ['forehand', 'backhand', 'unknown'] as const) {
        const input = returnEndingInput(observations, server, ending, stroke);
        const { point } = recordPoint(createScore(presets['fast4-single'], 0), { ...input, actualServer: server });
        assert.deepEqual(point.observations, { ...observations, returnResult: 'error', returnStroke: stroke });
        assert.equal(point.winner, server);
        assert.equal(point.ending, ending);
        assert.equal(point.actor, ending === 'unknown' ? null : receiver);
        assert.equal(point.stroke, ending === 'unknown' ? null : stroke);
        const { players, coverage } = summarisePoints([point]);
        assert.equal(players[receiver].returnsObserved, 1);
        assert.equal(players[receiver].returnsIn, 0);
        assert.equal(coverage.endings, ending === 'unknown' ? 0 : 1);
        assert.equal(players[receiver].byStroke[stroke].forcedErrors, ending === 'forced-error' ? 1 : 0);
        assert.equal(players[receiver].byStroke[stroke].unforcedErrors, ending === 'unforced-error' ? 1 : 0);
      }
    }
  }
});

test('Skipping the start clears abandoned answers but retains a known first fault and notes', () => {
  const observations = { ...emptyObservations(), firstServe: 'fault', secondServe: 'in', returnResult: 'error',
    returnStroke: 'backhand', notes: 'Fast point' } as const;
  for (const step of ['first-serve', 'second-serve'] as const) {
    const result = skipToLastShot({ observations, serveStep: step });
    assert.equal(result.serveStep, 'point-ending');
    assert.deepEqual(result.observations, { ...emptyObservations(), firstServe: step === 'first-serve' ? 'unknown' : 'fault', notes: 'Fast point' });
  }
  assert.throws(() => skipToLastShot({ observations, serveStep: 'return-stroke' }));
});
