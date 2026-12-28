import assert from 'node:assert/strict';
import { test } from 'node:test';
import { presets } from '../../src/domain/presets.ts';
import { matchComparison } from '../../src/reports/matchComparison.ts';
import { playerInsights, reportInsights } from '../../src/reports/playerInsights.ts';
import { buildPointByPoint } from '../../src/reports/pointByPoint.ts';
import { replayMatchForReport } from '../../src/reports/report.ts';
import { trendPeriods } from '../../src/reports/trends.ts';
import type { StartedMatchRecord } from '../../src/storage/model.ts';
import { shotLibrary } from '../fixtures/shotLibrary.ts';
import { situationLibrary } from '../fixtures/situationLibrary.ts';

const names = ['Zoe', 'Sam'] as const;

test('A single match describes recorded differences without establishing a player trend', () => {
  const match = shotLibrary().matches[0]!;
  const { recent, previous } = trendPeriods([match], match.players[0].id!, '5m')!;
  assert.deepEqual(playerInsights(recent, previous, '5m'), []);
  const comparison = matchComparison(replayMatchForReport(match), names)!;
  assert.deepEqual(comparison.rows.find(row => row.label === 'Forehand')?.values, ['8 − 2 = +6', '2 − 5 = −3']);
  assert.match(comparison.summary, /Zoe had the better forehand balance/);
  assert.match(comparison.summary, /Sam won 66.7% of rallies/);
  assert.deepEqual(comparison.rows.find(row => row.label === '11+ shots')?.values, ['9/12 (75%)', '3/12 (25%)']);
});

test('Evidence for both sides of a rally comparison adds up across sets', () => {
  const [one, two] = shotLibrary().matches;
  const match = { ...one!, format: presets['fast4-match-tiebreak'],
    events: [...one!.events, ...two!.events.map(e => ({ ...e, id: 'second-' + e.id }))] };
  const stages = buildPointByPoint(replayMatchForReport(match), names);
  const cards = reportInsights({ kind: 'match', match, stages });
  const rally = cards.find(c => c.id === 'rally-gap')!;
  for (const sample of [rally.recent, rally.comparison!]) {
    assert.equal(sample.sets?.length, 2);
    assert.equal(sample.sets?.reduce((n, s) => n + s.count, 0), sample.count);
    assert.equal(sample.sets?.reduce((n, s) => n + s.total, 0), sample.total);
  }
  assert.deepEqual(reportInsights({ kind: 'match', match, stages: [] }).map(c => c.observation),
    cards.map(c => c.observation));
});

test('Shared pressure points count once even if the losing player won more of them', () => {
  const match = situationLibrary().matches[0]!;
  const projection = replayMatchForReport(match);
  const comparison = matchComparison(projection, ['Riley', 'Sam'])!;
  assert.match(comparison.summary, /Riley won the match.*Sam won 73.3%/);
  assert.deepEqual(comparison.rows.find(row => row.label === 'Pressure points won')?.values,
    ['4/15 (26.7%)', '11/15 (73.3%)']);
  const adjusted = matchComparison({ ...projection, hasScoreCorrections: true }, names)!;
  assert.match(adjusted.summary, /score was adjusted/);
});

test('Event evidence pools points from paused play, skipping empty and unstarted matches', () => {
  const [one, two] = situationLibrary().matches;
  const paused: StartedMatchRecord = { ...two!, events: [...two!.events.slice(0, 14),
    { id: 'pause', type: 'lifecycle', action: { type: 'suspend' } }] };
  assert.equal(matchComparison(replayMatchForReport(paused), names), null);
  const entries = reportInsights({ kind: 'event', matches: [one!, paused,
    { ...one!, id: 'empty', events: [] }, { ...one!, id: 'future', firstServer: null, timingStartedAt: null, events: [] }] });
  const breaks = entries.find(c => c.id === 'pressure-breakChance')!;
  assert.equal(breaks.recent.report, 'event');
  assert.equal(breaks.recent.total, 16);
  assert.equal(breaks.recent.count, 1);
  assert.deepEqual(breaks.recent.matches.map(row => row.id), [one!.id, paused.id]);
  assert.equal(breaks.situation?.context, 'breakChance');
  assert.ok(entries.every(card => !card.trend));
});

test('Sparse recording cannot support a stroke comparison or a rally finding', () => {
  const match = shotLibrary().matches[0]!;
  const { points } = replayMatchForReport(match);
  const sparse: StartedMatchRecord = { ...match, events: match.events.map((e, i) => i < 24 ? e :
    { id: e.id, type: 'point', input: { type: 'winner-only', winner: points[i]!.winner } }) };
  assert.equal(matchComparison(replayMatchForReport(sparse), names), null);
  assert.ok(reportInsights({ kind: 'match', match: sparse, stages: [] })
    .every(c => c.area !== 'Rally length' && c.area !== 'Shot making'));
  assert.deepEqual(reportInsights({ kind: 'match', match: { ...match, events: match.events.slice(0, 7) }, stages: [] }), []);
});
