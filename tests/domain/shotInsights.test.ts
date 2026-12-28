import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyObservations, type PointInput } from '../../src/domain/points.ts';
import { playerInsights } from '../../src/reports/playerInsights.ts';
import { trendPeriods, type TrendWindow } from '../../src/reports/trends.ts';
import { shotLibrary } from '../fixtures/shotLibrary.ts';

function findings(update: (point: PointInput, match: number, index: number) => PointInput = p => p,
  window: TrendWindow = '10m') {
  const { players, matches } = shotLibrary();
  const modified = matches.map((match, day) => ({
    ...match, events: match.events.map((event, index) => event.type === 'point'
      ? { ...event, input: update(event.input, day, index) } : event),
  }));
  const { recent, previous } = trendPeriods(modified, players[0]!.id, window)!;
  return (topic: Parameters<typeof playerInsights>[3]) => playerInsights(recent, previous, window, topic);
}

test('Stroke and direction findings use only this player’s corresponding endings', () => {
  const cards = findings();
  const shots = cards('shots');
  const counts = (id: string) => {
    const { recent } = shots.find(c => c.id === id)!;
    return [recent.count, recent.total];
  };
  assert.deepEqual(counts('shot-winners-forehand'), [80, 120]);
  assert.deepEqual(counts('shot-unforcedErrors-backhand'), [80, 100]);
  assert.deepEqual(counts('shot-forcedErrors-forehand'), [40, 40]);
  assert.deepEqual(counts('direction-backhand-net'), [60, 80]);
  assert.ok(!shots.some(c => c.id.startsWith('direction-all')));
  assert.ok(cards('all').some(c => c.id === 'rally-gap'));
  assert.ok(cards('serve').every(c => ['Serving', 'Returning'].includes(c.area)));
});

test('Short rallies exclude serve and return endings, and all three long bands are pooled', () => {
  const [gap] = findings()('rallies');
  assert.equal(gap?.id, 'rally-gap');
  assert.deepEqual([gap.recent.count, gap.recent.total], [40, 120]);
  assert.deepEqual([gap.comparison?.count, gap.comparison?.total], [90, 120]);

  const early = findings((p, _, i) => {
    const observations = { ...emptyObservations(), firstServe: 'in' as const };
    if (i === 0) return { type: 'ace', actor: 0 };
    if (i === 1) return { type: 'double-fault', actor: 0,
      observations: { ...observations, firstServe: 'fault', secondServe: 'fault', errorDirection: 'net' } };
    if (i === 2) return { type: 'winner-only', winner: 0, observations: { ...observations, returnResult: 'error' } };
    if (i === 3) return { type: 'ending', actor: 1, ending: 'winner', stroke: 'forehand',
      observations: { ...observations, returnStroke: 'forehand', returnResult: 'winner' } };
    return p;
  });
  assert.deepEqual(early('rallies')[0]?.recent.observed, { count: 320, total: 320 });
  const strokes = early('shots');
  // The replacement aces and double faults do not enter either stroke denominator.
  assert.equal(strokes.find(c => c.id === 'shot-winners-forehand')?.recent.total, 100);
  assert.equal(strokes.find(c => c.id === 'shot-unforcedErrors-backhand')?.recent.total, 81);
});

test('Sparse lengths, directions or stroke identification cannot generate misleading insights', () => {
  const sparse = findings((p, day) => day < 6 ? p : {
    ...p, observations: { ...p.observations!, rallyLength: null, errorDirection: null },
  });
  assert.deepEqual(sparse('rallies'), []);
  assert.ok(!sparse('shots').some(c => c.area === 'Error direction'));
  const unknown = findings((p, day) => day < 4 && p.type === 'ending' && p.ending === 'unforced-error' && p.actor === 0
    ? { ...p, stroke: 'unknown' } : p);
  assert.ok(!unknown('shots').some(c => c.area === 'Error direction' || c.id.includes('unforcedErrors')));
  assert.ok(unknown('shots').some(c => c.id === 'shot-winners-forehand'));
});

test('Comparisons use adjacent completed periods and retain the recorded match outcomes', () => {
  const compare = findings((p, day) => {
    if (day < 5 || p.type !== 'ending') return p;
    if (p.actor === 0 && p.ending === 'unforced-error') return {
      type: 'ending', actor: 1, stroke: 'backhand', ending: 'winner',
      observations: { ...emptyObservations(), rallyLength: '11-15' },
    };
    return p;
  }, '5m');
  const change = compare('shots').find(c => c.id === 'shot-change-unforcedErrors');
  assert.equal(change?.group, 'improving');
  assert.equal(change.recent.count, 0);
  assert.equal(change.comparison?.count, 50);
  const long = compare('rallies').find(c => c.id === 'rally-long');
  assert.equal(long?.group, 'focus');
  assert.equal(long.recent.total, 110);
  assert.equal(long.comparison?.total, 60);
});

test('Direction evidence can pool small stroke samples without treating a skipped direction as a miss', () => {
  const next = ['forehand', 'backhand', 'overhead', 'volley'] as const;
  let counter = 0;
  const sample = findings(p => {
    if (p.type !== 'ending' || p.actor !== 0 || p.ending !== 'unforced-error') return p;
    const stroke = next[counter++ % next.length]!;
    return { ...p, stroke, observations: {
      ...p.observations!, errorDirection: counter % 5 === 0 ? null : counter % 3 ? 'wide' : 'net',
    } };
  });
  const direction = sample('shots').find(c => c.id === 'direction-all-wide')!;
  assert.equal(direction.recent.total, 80);
  assert.equal(direction.recent.coverage, 80);
  assert.equal(direction.recent.count, 53);
  assert.ok(!sample('shots').some(c => c.id.startsWith('shot-unforcedErrors-')));
});
