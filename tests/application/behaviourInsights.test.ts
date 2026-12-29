import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replayMatch, type MatchEvent } from '../../src/domain/history.ts';
import { emptyObservations } from '../../src/domain/points.ts';
import { presets } from '../../src/domain/presets.ts';
import { matchBehaviourAnalysis, playerBehaviourAnalysis, selectedBehaviour } from '../../src/reports/behaviourAnalysis.ts';
import { behaviourPatterns } from '../../src/reports/behaviourPatterns.ts';
import { trendPeriods } from '../../src/reports/trends.ts';
import { emptyDraft, type StartedMatchRecord } from '../../src/storage/model.ts';

function fixture(id: string, games = 8, reverse = false): StartedMatchRecord {
  const date = '2026-11-01', createdAt = date + 'T12:00:00Z';
  const events = Array.from({ length: 48 }, (_, i): MatchEvent => ({
    type: 'point', id: 'p' + i, input: {
      type: 'winner-only', winner: i % 6 < 2 ? 1 : 0,
      observations: { ...emptyObservations(), notes: 'Private comment',
        incidents: [i % 6 === (reverse ? 0 : 1) && i < games * 6 ? ['reset'] : [], ['outburst']] },
    },
  }));
  return { id, date, createdAt, updatedAt: createdAt, schemaVersion: 1, revision: 1, firstServer: 0,
    players: [{ id: 'p', name: 'Alex' }, { id: null, name: 'Opponent' }], group: '', venue: '', round: '',
    surface: '', conditions: '', format: presets['fast4-match-tiebreak'], mode: 'detailed', draft: emptyDraft(), events };
}

function analyse(matches: StartedMatchRecord[]) {
  return playerBehaviourAnalysis(behaviourPatterns(trendPeriods(matches, 'p', 'all')!.recent));
}

test('An incident needs eight next results on both sides. Sets and opponents stay separate', () => {
  const m = fixture('match');
  const projection = replayMatch(m.format, 0, m.events);
  const result = matchBehaviourAnalysis(projection);
  assert.equal(result.insights.length, 1);
  assert.deepEqual(result.insights[0]?.focus, { kind: 'losses', key: 'reset' });
  assert.match(result.insights[0]!.text, /100% \(8\/8\).*0% \(0\/8\)/);
  assert.doesNotMatch(JSON.stringify(result), /outburst|Private comment|Opponent/i);
  assert.equal(matchBehaviourAnalysis(projection, 0).insights.length, 0);
  const small = matchBehaviourAnalysis(replayMatch(m.format, 0, fixture('small', 7).events));
  assert.equal(small.tables.length, 1);
  assert.equal(small.insights.length, 0);
});

test('Player insights require a recurring gap, not a pooled difference driven by one match', () => {
  const recurring = Array.from({ length: 4 }, (_, i) => fixture(String(i)));
  assert.equal(analyse(recurring.slice(1)).insights.length, 0);
  const analysis = analyse(recurring);
  assert.match(analysis.insights[0]!.text, /100% \(32\/32\)/);
  const uneven = [...recurring.slice(0, 3), fixture('4', 8, true), fixture('5', 8, true)];
  // Pooled 60% vs 40%, but removing any supporting match produces a tie.
  assert.equal(analyse(uneven).insights.length, 0);
  assert.equal(analyse([...uneven, fixture('6', 8, true), fixture('7', 8, true)]).insights.length, 0);
  assert.equal(analyse(Array.from({ length: 4 }, (_, i) => fixture(String(i), 8, true))).insights.length, 1);
  assert.equal(selectedBehaviour(analysis, {}).behaviour, undefined);
  assert.equal(selectedBehaviour(analysis, { includeBehaviourAnalysis: true }).behaviour?.insights.length, 0);
  assert.equal(selectedBehaviour(analysis, { includeBehaviourInsights: true }).behaviour?.tables.length, 0);
  assert.equal(analysis.insights.length, 1);
});

test('Ongoing observations compare first serves within each match and skip uneven recording coverage', () => {
  function serves(id: string, sparse: boolean) {
    const match = fixture(id, 0);
    const points = match.events.map((event, i): MatchEvent => {
      if (event.type !== 'point') return event;
      return { ...event, input: { ...event.input, observations: { ...emptyObservations(),
        firstServe: sparse && i < 12 ? 'unknown' : i < 24 ? 'in' : 'fault',
        secondServe: i < 24 ? 'unknown' : 'in' } } };
    });
    match.events = [
      { type: 'observation', side: 0, id: 'start', key: 'tired', active: true },
      ...points.slice(0, 24),
      { type: 'observation', side: 0, id: 'end', key: 'tired', active: false },
      ...points.slice(24),
    ];
    return match;
  }
  const sample = (sparse: boolean) => analyse(Array.from({ length: 6 }, (_, i) => serves(String(i), sparse)));
  const full = sample(false);
  assert.equal(full.insights.length, 1);
  assert.equal(full.insights[0]?.title, 'Looks tired · first serves in');
  assert.match(full.insights[0]!.text, /100% \(72\/72\).*0% \(0\/72\)/);
  assert.equal(sample(true).insights.length, 0);
});
