import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replayMatch, undoLast, type MatchEvent } from '../../src/domain/history.ts';
import { emptyObservations } from '../../src/domain/points.ts';
import { countPointNotes } from '../../src/domain/pointNotes.ts';
import { incidentGroups, incidentKeys, ongoingKeys, toggleIncident, type Ongoing } from '../../src/domain/observations.ts';
import { presets } from '../../src/domain/presets.ts';
import { buildPointByPoint } from '../../src/reports/pointByPoint.ts';

const format = presets['fast4-single'];
const replay = (events: MatchEvent[]) => replayMatch(format, 0, events);
const point = (n: number): MatchEvent => ({ id: 'p' + n, type: 'point', input: { type: 'winner-only', winner: 0 } });
const tag = (id: string, key: Ongoing, active = true, side: 0 | 1 = 0): MatchEvent =>
  ({ id, type: 'observation', key, active, side });

test('The two dual-use tags can be recorded independently as incidents and periods', () => {
  assert.equal(incidentKeys.length, 12);
  assert.equal(ongoingKeys.length, 6);
  assert.equal(new Set([...incidentKeys, ...ongoingKeys]).size, 16);
  assert.deepEqual(incidentGroups.flatMap(g => [...g.keys]), incidentKeys);
  const observations = toggleIncident(toggleIncident(emptyObservations(), 0, 'distress'), 0, 'reset');
  const events: MatchEvent[] = [
    { id: '1', type: 'point', input: { type: 'winner-only', winner: 1, observations } },
    tag('start', 'distress'), point(2), tag('other', 'frustration', true, 1), point(3), tag('stop', 'distress', false),
    point(4), { id: 'end', type: 'lifecycle', action: { type: 'retire', player: 1 } },
  ];
  const result = replay(events);
  assert.deepEqual(result.periods.map(p => [p.key, p.side, p.start, p.end]), [['distress', 0, 1, 3], ['frustration', 1, 2, 4]]);
  assert.deepEqual(result.score, replay(events.filter(e => e.type !== 'observation')).score);
  const { mindset, taggedPoints } = countPointNotes(result.points);
  assert.equal(mindset[0].distress, 1);
  assert.equal(mindset[1].frustration, 0);
  assert.deepEqual(taggedPoints, { Positive: 1, Negative: 0, Other: 1 });
  const labels = (share: boolean) => buildPointByPoint(result, ['Stefan', 'Harry'], share)[0]!.points.map(p => p.labels.map(l => l.text));
  assert.deepEqual(labels(true), [
    ['Stefan · Visible distress', 'Stefan · Positive reset'], ['Stefan · Ongoing distress (points 2–3)'],
    ['Harry · Ongoing frustration (points 3–4)'], [],
  ]);
  assert.deepEqual(labels(false), [[], [], [], []]);
});

test('Posture is exclusive per player and undo restores a switch in one step', () => {
  const events: MatchEvent[] = [tag('one', 'positive-body'), tag('two', 'positive-body', true, 1), point(1)];
  const change = [...events, tag('three', 'negative-body')];
  assert.deepEqual(replay(change).periods.map(p => p.end), [1, null, null]);
  assert.deepEqual(replayMatch(format, 0, undoLast(format, 0, change, 'undo')).periods, replay(events).periods);
  assert.throws(() => replay([...events, tag('four', 'positive-body')]), /already changed/);
  assert.deepEqual(replay([tag('a', 'tired'), tag('b', 'tired', false)]).periods, []);
});

test('Pauses, edits, deletion and set transitions preserve the actual point boundaries', () => {
  const events: MatchEvent[] = [point(1), tag('a', 'tired'), point(2),
    { id: 'pause', type: 'lifecycle', action: { type: 'suspend' } },
    { id: 'resume', type: 'lifecycle', action: { type: 'resume' } },
    point(3), tag('b', 'tired', false), { id: 'delete', type: 'delete-point', targetId: 'p3' }];
  assert.equal(replay(events).periods[0]?.end, 2);
  const edit: MatchEvent = { id: 'change', type: 'edit-observation', targetId: 'a', range: { start: 0, end: 1 } };
  assert.deepEqual(replay([...events, edit]).periods[0], { id: 'a', key: 'tired', side: 0, start: 0, end: 1 });
  assert.deepEqual(replay([...events, { ...edit, range: null }]).periods, []);
  assert.throws(() => replay([...events, tag('next', 'tired'), point(4), { ...edit, range: { start: 1, end: 3 } }]), /overlap/);
  const set = Array.from({ length: 16 }, (_, i) => point(i));
  const next = replayMatch(presets['fast4-match-tiebreak'], 0, [...set.slice(0, 15), tag('a', 'tired'), set[15]!]);
  assert.equal(next.serverCheck?.reason, 'new-set');
  assert.equal(next.periods[0]?.end, null);
  assert.equal(replay([tag('a', 'tired'), ...set]).periods[0]?.end, 16);
});
