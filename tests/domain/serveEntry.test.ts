import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyObservations, recordPoint, summarisePoints } from '../../src/domain/points.ts';
import { answerServeEntry, missedReturnInput, previousServeEntryStep, serveEntryStep, skipServeEntry, skipToWinner } from '../../src/domain/serveEntry.ts';
import { createScore } from '../../src/domain/scoring.ts';
import { presets } from '../../src/domain/presets.ts';

test('Skipping the serve still asks about the return without inventing service statistics', () => {
  const skipped = skipServeEntry({ observations: emptyObservations() });
  assert.equal(skipped.serveStep, 'return-result');
  assert.deepEqual(skipped.observations, emptyObservations());
  assert.equal(serveEntryStep(JSON.parse(JSON.stringify(skipped))), 'return-result');
  const returned = answerServeEntry(skipped, { ...skipped.observations, returnResult: 'in' });
  assert.equal(returned.serveStep, 'return-stroke');
  const finished = answerServeEntry(returned, { ...returned.observations, returnStroke: 'backhand' });
  assert.equal(finished.serveStep, 'point-ending');
  const point = recordPoint(createScore(presets['fast4-single'], 0), {
    type: 'ending', actor: 0, ending: 'winner', stroke: 'forehand', observations: finished.observations,
  }).point;
  const stats = summarisePoints([point]);
  assert.equal(stats.players[0].firstServesObserved, 0);
  assert.equal(stats.players[0].secondServesObserved, 0);
  assert.equal(stats.players[1].returnsObserved, 1);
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
    returnResult: 'error', returnStroke: 'backhand', notes: 'Keep this note.' } as const;
  const draft = { observations, serveStep: 'point-ending' as const };
  assert.equal(previousServeEntryStep(draft), 'return-result');
  assert.equal(draft.observations, observations);
  const first = answerServeEntry({ ...draft, serveStep: 'first-serve' }, { ...observations, firstServe: 'in' });
  assert.equal(first.serveStep, 'return-result');
  assert.equal(first.observations.secondServe, 'unknown');
  assert.equal(first.observations.returnResult, 'unknown');
  assert.equal(first.observations.returnStroke, 'unknown');
  assert.equal(first.observations.notes, observations.notes);
  const result = answerServeEntry({ ...draft, serveStep: 'return-result' }, { ...observations, returnResult: 'in' });
  assert.equal(result.serveStep, 'return-stroke');
  assert.equal(result.observations.returnStroke, 'unknown');
  const skipped = skipServeEntry({ ...draft, serveStep: 'return-result' });
  assert.equal(skipped.observations.returnResult, 'unknown');
  assert.equal(skipped.observations.returnStroke, 'unknown');
});

test('Legacy drafts resume conservatively and pending winner or shot choices retain their place', () => {
  const empty = { observations: emptyObservations() };
  assert.equal(serveEntryStep(empty), 'first-serve');
  assert.equal(serveEntryStep({ observations: { ...empty.observations, firstServe: 'in' } }), 'return-result');
  assert.equal(serveEntryStep({ observations: { ...empty.observations, returnResult: 'error' } }), 'point-ending');
  assert.equal(serveEntryStep({ observations: { ...empty.observations, returnStroke: 'forehand' } }), 'point-ending');
  assert.equal(serveEntryStep({ ...empty, pending: { winner: 0 } }), 'point-ending');
  assert.equal(serveEntryStep({ ...empty, pending: { actor: 1, ending: 'forced-error' } }), 'point-ending');
});

test('Missed returns go directly to the combined ending, including a draft from the old stroke question', () => {
  const observations = { ...emptyObservations(), firstServe: 'in' } as const;
  const missed = answerServeEntry({ observations }, { ...observations, returnResult: 'error' });
  assert.equal(missed.serveStep, 'point-ending');
  assert.equal(serveEntryStep({ ...missed, serveStep: 'return-stroke' }), 'point-ending');
  assert.equal(previousServeEntryStep(missed), 'return-result');
  const changed = answerServeEntry({ ...missed, serveStep: 'return-result' }, { ...observations, returnResult: 'in' });
  assert.equal(changed.serveStep, 'return-stroke');
  assert.throws(() => missedReturnInput(changed.observations, 0, 'forced-error', 'forehand'));
});

test('Each missed return choice awards the actual server and records only known details', () => {
  const observations = { ...emptyObservations(), firstServe: 'fault', secondServe: 'in', returnResult: 'error' } as const;
  for (const server of [0, 1] as const) {
    const receiver = server === 0 ? 1 : 0;
    for (const ending of ['unforced-error', 'forced-error', 'unknown'] as const) {
      for (const stroke of ['forehand', 'backhand', 'unknown'] as const) {
        const input = missedReturnInput(observations, server, ending, stroke);
        const { point } = recordPoint(createScore(presets['fast4-single'], 0), { ...input, actualServer: server });
        assert.deepEqual(point.observations, { ...observations, returnStroke: stroke });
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
    const result = skipToWinner({ observations, serveStep: step });
    assert.equal(result.serveStep, 'point-ending');
    assert.deepEqual(result.observations, { ...emptyObservations(), firstServe: step === 'first-serve' ? 'unknown' : 'fault', notes: 'Fast point' });
  }
  assert.throws(() => skipToWinner({ observations, serveStep: 'return-stroke' }));
});
