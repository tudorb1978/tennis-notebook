import assert from 'node:assert/strict';
import { test } from 'node:test';
import { presets } from '../../src/domain/presets.ts';
import { emptyObservations, type PointInput } from '../../src/domain/points.ts';
import { emptyDraft, type StartedMatchRecord } from '../../src/storage/model.ts';
import { trendPeriods, type TrendWindow } from '../../src/reports/trends.ts';
import { playerInsights } from '../../src/reports/playerInsights.ts';
import { limits, pairedGap, recurring, type Measured } from '../../src/reports/insightEvidence.ts';

type Recording = 'score' | 'full' | 'partial' | 'first' | 'faults' | 'missing';
function match(n: number, mode: Recording): StartedMatchRecord {
  const date = `2026-12-${String(n + 1).padStart(2, '0')}`;
  const createdAt = date + 'T12:00:00Z';
  // Six love games. Own first serves and opponent second serves win
  // points for Alex. The result is 4–2 even without stroke details.
  const winners = [0, 1, 1, 0, 0, 0] as const;
  function input(i: number): PointInput {
    const game = Math.floor(i / 4);
    const winner = winners[game]!;
    const onServe = game % 2 === 0;
    if (mode === 'score' || (mode === 'partial' && i % 4 === 0)) return { type: 'winner-only', winner };
    const first = mode === 'first' || (mode === 'faults' && game !== 2) || game === 0 || game === 1 || game === 4;
    if (mode === 'faults' && game === 2) return {
      type: 'double-fault', actor: 0,
      observations: { ...emptyObservations(), firstServe: 'fault', secondServe: 'fault',
        firstFaultDirection: 'wide', errorDirection: 'net' },
    };
    return { type: 'winner-only', winner, observations: {
      ...emptyObservations(), firstServe: first ? 'in' : 'fault', secondServe: first ? 'unknown' : 'in',
      returnResult: onServe || mode === 'missing' ? 'unknown' : winner === 1 ? 'error' : 'in',
    } };
  }
  return {
    id: String(n), createdAt, updatedAt: createdAt, date, schemaVersion: 1, revision: 1,
    players: [{ id: 'a', name: 'Alex' }, { id: null, name: 'Sam' }],
    group: '', round: '', venue: '', surface: '', conditions: '', mode: 'detailed',
    format: presets['fast4-single'], firstServer: 0, draft: emptyDraft(),
    events: Array.from({ length: 24 }, (_, i) => ({ type: 'point', id: String(i), input: input(i) })),
  };
}
const ten = (mode: Recording) => Array.from({ length: 10 }, (_, i) => match(i, mode));
function insights(matches: StartedMatchRecord[], window: TrendWindow = '10m') {
  const periods = trendPeriods(matches, 'a', window)!;
  return playerInsights(periods.recent, periods.previous, window);
}

test('Insights pool actual first and second serve results from the player’s perspective', () => {
  const cards = insights(ten('full'));
  for (const id of ['serve-gap', 'return-gap']) {
    const card = cards.find(item => item.id === id)!;
    const own = id === 'serve-gap';
    assert.equal(card.recent.total, own ? 80 : 40);
    assert.equal(card.recent.rate, own ? 100 : 0);
    assert.equal(card.comparison?.rate, own ? 0 : 100);
    assert.equal(card.recent.matches.length, 10);
  }
  assert.equal(cards.find(c => c.id === 'returnsIn')?.recent.count, 80);
  assert.ok(cards.every(c => !('question' in c)));
  assert.ok(cards.length <= limits.cards);
  assert.equal(insights(ten('full'), '5m').some(c => c.id === 'serve-gap'), false);
});

test('Two matches, unknown returns and low coverage do not become findings', () => {
  assert.deepEqual(insights(ten('full').slice(0, 2)), []);
  // The game score alone is enough to compare playing ahead and behind.
  const scoreOnly = insights(ten('score'));
  assert.deepEqual(scoreOnly.map(c => c.id).sort(), ['momentum-score', 'returning', 'serving']);
  assert.equal(scoreOnly.find(c => c.id === 'momentum-score')?.recent.rate, 50);
  assert.equal(insights(ten('missing')).some(c => c.id === 'returnsIn'), false);
  const sparse = ten('full').map((m, i) => i < 6 ? m : match(i, 'score'));
  assert.equal(insights(sparse).some(c => c.id === 'serve-gap'), false);
  // The overview limits the cards per topic when other patterns qualify.
  const { recent, previous } = trendPeriods(ten('faults'), 'a', '10m')!;
  const faults = playerInsights(recent, previous, '10m', 'serve');
  assert.equal(faults.find(c => c.id === 'first-wide')?.recent.total, 40);
  assert.equal(faults.find(c => c.id === 'second-net')?.recent.count, 40);
  assert.equal(faults.find(c => c.id === 'doubleFaults')?.recent.count, 40);
});

test('Trends compare complete adjacent match periods and reject coverage shifts', () => {
  const events = ten('full').map((m, i) => i < 5 ? m : match(i, 'first'));
  const change = insights(events, '5m').find(c => c.id === 'firstIn')!;
  assert.equal(change.group, 'improving');
  assert.equal(change.recent.count, 60);
  assert.equal(change.comparison?.count, 40);
  assert.equal(change.comparison?.matches[0]?.id, '0');
  assert.ok(!insights(events.slice(1), '5m').some(c => c.trend));
  const mixed = events.map((m, i) => i < 5 ? match(i, 'partial') : m);
  assert.ok(!insights(mixed, '5m').some(c => c.id === 'firstIn'));
});

test('Fewer double faults count as improvement and a small change stays out of the report', () => {
  const fewer = ten('full').map((m, i) => i < 5 ? match(i, 'faults') : m);
  const card = insights(fewer, '5m').find(c => c.id === 'doubleFaults')!;
  assert.equal(card.group, 'improving');
  assert.equal(card.recent.count, 0);
  assert.equal(card.comparison?.count, 20);
  const stable = ten('full');
  assert.ok(!insights(stable, '5m').some(c => c.trend));
  const skipped = ten('faults').map((m, i) => i >= 8 ? match(i, 'score') : m);
  assert.ok(insights(skipped).some(c => c.id === 'first-wide'));
  const sparse = skipped.map((m, i) => i >= 6 ? match(i, 'score') : m);
  assert.ok(!insights(sparse).some(c => c.coverageLabel === 'Fault direction'));
});

test('An exceptional match cannot supply a large pooled gap on its own', () => {
  function series(last: number): Measured {
    const matches = [0, 1, 2, 3].map(i => {
      const count = i === 3 ? last : 51;
      return { id: String(i), date: '', score: '', opponent: '', event: '', round: '', won: false,
        count, total: 100, rate: count };
    });
    return { label: '', from: '', to: '', observed: { count: 400, total: 400 }, coverage: 100,
      count: last + 153, total: 400, rate: (last + 153) / 4, matches };
  }
  const a = series(100);
  const b = series(0);
  // Three small leads and one large one still fail the leave-one-out check.
  for (const m of b.matches.slice(0, 3)) m.count = m.rate = 50;
  b.count = 150;
  b.rate = 37.5;
  assert.equal(pairedGap(a, b, 12), false);
  assert.equal(recurring(a, rate => rate > 55), false);
});
