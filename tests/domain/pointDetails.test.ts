import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendEvent, replayMatch, undoLast } from '../../src/domain/history.ts';
import type { MatchEvent } from '../../src/domain/history.ts';
import { activeExtras, noExtras, questionsForPoint, rallyBands, updateExtras } from '../../src/domain/pointDetails.ts';
import { emptyObservations, recordPoint, summarisePoints } from '../../src/domain/points.ts';
import type { PointInput } from '../../src/domain/points.ts';
import { presets } from '../../src/domain/presets.ts';
import { createScore } from '../../src/domain/scoring.ts';
import { pointDetailTables } from '../../src/reports/metrics.ts';

const format = presets['fast4-single'];
const both = { rallyLength: true, errorDirection: true };
const onlyError = { ...noExtras, errorDirection: true };
const onlyRally = { ...noExtras, rallyLength: true };
const miss = { type: 'ending', actor: 0, ending: 'unforced-error', stroke: 'backhand' } as const;

test('Match skips leave event defaults intact and can be lifted independently', () => {
  assert.deepEqual(activeExtras({ extras: both, skippedExtras: both }), noExtras);
  const settings = updateExtras(onlyError, both);
  assert.deepEqual(activeExtras(settings), onlyError);
  assert.deepEqual(activeExtras({ extras: settings.extras }), both);
  assert.deepEqual(updateExtras(both, settings.skippedExtras).skippedExtras, noExtras);
  assert.deepEqual(updateExtras(onlyRally, noExtras).extras, onlyRally);
});

test('Optional questions follow the observed ending, including returns and double faults', () => {
  assert.deepEqual(questionsForPoint(miss), noExtras);
  assert.deepEqual(questionsForPoint(miss, both), both);
  assert.deepEqual(questionsForPoint(miss, onlyRally), onlyRally);
  assert.deepEqual(questionsForPoint(miss, onlyError), onlyError);
  assert.deepEqual(questionsForPoint({ ...miss, actor: 1 }, onlyError), noExtras);
  assert.deepEqual(questionsForPoint({ ...miss, ending: 'forced-error' }, both), onlyRally);
  assert.deepEqual(questionsForPoint({ type: 'winner-only', winner: 1 }, both), onlyRally);
  assert.deepEqual(questionsForPoint({ type: 'ace', actor: 0 }, both), noExtras);
  assert.deepEqual(questionsForPoint({ type: 'double-fault', actor: 0 }, both), onlyError);
  assert.deepEqual(questionsForPoint({ type: 'double-fault', actor: 1 }, both), noExtras);
  const observations = { ...emptyObservations(), returnResult: 'error' as const };
  assert.deepEqual(questionsForPoint({ ...miss, observations }, both), onlyError);
  assert.deepEqual(questionsForPoint({ ...miss, actor: 1, observations }, both), noExtras);
});

test('Rally shares include every point, with blanks and legacy estimates in the unknown row', () => {
  const score = createScore(format, 0);
  const points = [...rallyBands.map(b => b.key), 'long', 'very-long', null] as const;
  const { details } = summarisePoints(points.map((rallyLength, i) => recordPoint(score, {
    type: 'winner-only', winner: i % 2 ? 1 : 0, observations: { ...emptyObservations(), rallyLength },
  }).point));
  assert.equal(details.totalPoints, 8);
  assert.equal(details.recordedRallies, 5);
  assert.deepEqual(pointDetailTables(details)[0]?.rows, [
    ['Serve & return (1–2)*', 0, 0, '—', 0, '0%'],
    ['Short (3–4)', 1, 0, '100%', 1, '12.5%'], ['Normal (5–10)', 0, 1, '0%', 1, '12.5%'],
    ['Long (11–15)', 1, 0, '100%', 1, '12.5%'], ['Very long (16–20)', 0, 1, '0%', 1, '12.5%'],
    ['Extremely long (21+)', 1, 0, '100%', 1, '12.5%'],
    ['Unknown rally length', 1, 2, '33%', 3, '37.5%'],
    ['Total', 4, 4, '50%', 8, '100%'],
  ]);
});

test('Empty rally bands and the unknown row show zero share and no win rate when all lengths are known', () => {
  const point = recordPoint(createScore(format, 0), {
    type: 'winner-only', winner: 1, observations: { ...emptyObservations(), rallyLength: '5-10' },
  }).point;
  const rows = pointDetailTables(summarisePoints([point]).details)[0]!.rows;
  assert.deepEqual(rows.find(row => row[0] === 'Short (3–4)'), ['Short (3–4)', 0, 0, '—', 0, '0%']);
  assert.deepEqual(rows.at(-2), ['Unknown rally length', 0, 0, '—', 0, '0%']);
  assert.deepEqual(rows.at(-1), ['Total', 0, 1, '0%', 1, '100%']);
  assert.deepEqual(pointDetailTables(summarisePoints([]).details), []);
});

test('Serve and return endings count once from the tracked player’s perspective without requiring estimates', () => {
  const score = createScore(format, 0);
  const missed = { ...emptyObservations(), returnResult: 'error' } as const;
  const inputs: PointInput[] = [
    { type: 'ace', actor: 0 },
    { type: 'ace', actor: 1, actualServer: 1, observations: { ...emptyObservations(), rallyLength: 'under-5' } },
    { type: 'double-fault', actor: 0 },
    { type: 'double-fault', actor: 1, actualServer: 1 },
    { type: 'winner-only', winner: 0, observations: missed },
    { ...miss, actualServer: 1, observations: { ...missed, rallyLength: 'under-5' } },
    { ...miss, actor: 1, ending: 'forced-error', observations: missed },
    { type: 'ending', actor: 1, ending: 'winner', stroke: 'forehand',
      observations: { ...emptyObservations(), returnResult: 'winner', returnStroke: 'forehand', rallyLength: 'under-5' } },
    { type: 'winner-only', winner: 1 },
  ];
  const { details } = summarisePoints(inputs.map(input => recordPoint(score, input).point));
  const rows = pointDetailTables(details)[0]!.rows;
  assert.equal(details.recordedRallies, 8);
  assert.deepEqual(rows.slice(0, 2), [
    ['Serve & return (1–2)*', 4, 4, '50%', 8, '88.9%'],
    ['Short (3–4)', 0, 0, '—', 0, '0%'],
  ]);
  assert.deepEqual(rows.at(-2), ['Unknown rally length', 0, 1, '0%', 1, '11.1%']);
  assert.deepEqual(rows.at(-1), ['Total', 4, 5, '44%', 9, '100%']);
});

test('Stroke shares include all of the tracked player’s unforced errors, including double faults and missing directions', () => {
  const score = createScore(format, 0);
  const inputs: PointInput[] = [
    { ...miss, observations: { ...emptyObservations(), errorDirection: 'long' } },
    { ...miss, observations: { ...emptyObservations(), errorDirection: 'wide' } },
    { type: 'double-fault', actor: 0, observations: { ...emptyObservations(), errorDirection: 'net' } },
    miss, { ...miss, actor: 1 }, { ...miss, ending: 'forced-error' },
  ];
  const { details } = summarisePoints(inputs.map(input => recordPoint(score, input).point));
  assert.equal(details.ownErrors, 4);
  assert.equal(details.recordedErrors, 3);
  assert.deepEqual(pointDetailTables(details).find(table => table.title === 'Unforced errors by type')?.rows, [
    ['Backhand', 1, 1, 0, 1, 3, '75%'], ['Serve', 0, 0, 1, 0, 1, '25%'], ['Total', 1, 1, 1, 1, 4, '100%'],
    ['% by type', '25%', '25%', '25%', '25%', '', ''],
  ]);
  assert.throws(() => recordPoint(score, { ...miss, actor: 1,
    observations: { ...emptyObservations(), errorDirection: 'long' } }), /your player/);
});

test('Unknown types keep their stroke and count even when no direction was recorded', () => {
  const score = createScore(format, 0);
  const inputs: PointInput[] = [
    { ...miss, observations: { ...emptyObservations(), errorDirection: 'unknown' } },
    { ...miss, stroke: 'unknown' },
    { ...miss, observations: { ...emptyObservations(), errorDirection: null } },
  ];
  const { details } = summarisePoints(inputs.map(input => recordPoint(score, input).point));
  assert.equal(details.recordedErrors, 0);
  assert.deepEqual(pointDetailTables(details)[0]?.rows, [
    ['Backhand', 0, 0, 0, 2, 2, '66.7%'], ['Not sure', 0, 0, 0, 1, 1, '33.3%'], ['Total', 0, 0, 0, 3, 3, '100%'],
    ['% by type', '0%', '0%', '0%', '100%', '', ''],
  ]);
});

test('Editing away an unforced error clears the direction, preserves rally length and supports undo', () => {
  const input: PointInput = { ...miss, observations: { ...emptyObservations(), errorDirection: 'wide', rallyLength: '21-plus' } };
  const events: MatchEvent[] = [{ type: 'point', id: 'p', input }];
  const updated = appendEvent(format, 0, events, {
    type: 'edit-point', id: 'edit', targetId: 'p', input: { ...input, ending: 'forced-error' },
  });
  const result = replayMatch(format, 0, updated);
  assert.equal(result.points[0]?.observations?.errorDirection, null);
  assert.equal(result.stats.details.recordedErrors, 0);
  assert.equal(result.stats.details.rallies['21-plus'].lost, 1);
  assert.equal(replayMatch(format, 0, undoLast(format, 0, updated, 'undo')).stats.details.errors.wide, 1);
});

test('Serve fault percentages use each attempt’s faults and a separate overall denominator', () => {
  const wide = { ...emptyObservations(), firstServe: 'fault', firstFaultDirection: 'wide' } as const;
  const df = { type: 'double-fault', actor: 0, observations: { ...wide, errorDirection: 'net' } } as const;
  const start = createScore(format, 0);
  const points = [
    recordPoint(start, df).point,
    recordPoint(start, { type: 'ace', actor: 0, observations: { ...wide, firstFaultDirection: 'unknown' } }).point,
    recordPoint(start, { type: 'winner-only', winner: 1, observations: { ...wide, firstFaultDirection: 'long', secondServe: 'in' } }).point,
    recordPoint(start, { type: 'double-fault', actualServer: 1, actor: 1 }).point,
  ];
  const { details } = summarisePoints(points);
  assert.equal(details.ownErrors, 1);
  assert.equal(details.byStroke.serve?.net, 1);
  assert.deepEqual(questionsForPoint(df, both), noExtras);
  assert.deepEqual(pointDetailTables(details, 'serve')[0]?.rows, [
    ['First', 1, 1, 0, 1, 3], ['First %', '33.3%', '33.3%', '0%', '33.3%', ''],
    ['Second', 0, 0, 1, 0, 1], ['Second %', '0%', '0%', '100%', '0%', ''],
    ['Total', 1, 1, 1, 1, 4], ['% of faults', '25%', '25%', '25%', '25%', ''],
  ]);
  const firstOnly = summarisePoints(points.slice(1)).details;
  assert.deepEqual(pointDetailTables(firstOnly, 'serve')[0]?.rows[3], ['Second %', '—', '—', '—', '—', '']);
  assert.equal(summarisePoints(points.slice(-1)).details.serveFaults, null);
  assert.throws(() => recordPoint(start, { type: 'ace', actor: 1, actualServer: 1, observations: wide }), /your player/);
  assert.throws(() => recordPoint(start, { type: 'ace', actor: 0, observations: { ...wide, firstServe: 'in' } }), /fault/);
});

test('Automatic serve and return categories replace estimates on edit and replay without losing notes', () => {
  const observations = { ...emptyObservations(), rallyLength: '21-plus', longRally: true, notes: 'Stayed calm' } as const;
  const events: MatchEvent[] = [{ type: 'point', id: 'p', input: { ...miss, observations } }];
  const automatic: PointInput[] = [
    { type: 'ace', actor: 0, observations },
    { type: 'double-fault', actor: 0, observations },
    { type: 'winner-only', winner: 0, observations: { ...observations, returnResult: 'error' } },
    { type: 'ending', actor: 1, ending: 'winner', stroke: 'forehand',
      observations: { ...observations, returnResult: 'winner', returnStroke: 'forehand' } },
  ];
  for (const input of automatic) {
    const edit = appendEvent(format, 0, events, { type: 'edit-point', id: 'edit', targetId: 'p', input });
    const original: MatchEvent[] = [{ type: 'point', id: 'p', input }];
    for (const log of [edit, original]) {
      const projection = replayMatch(format, 0, log);
      const obs = projection.points[0]?.observations;
      assert.equal(obs?.notes, 'Stayed calm');
      assert.equal(obs?.rallyLength, null);
      assert.equal(obs?.longRally, false);
      assert.equal(projection.pointEntries[0]?.input.observations?.rallyLength, null);
      assert.equal(projection.stats.details.recordedRallies, 1);
    }
    assert.equal(input.observations?.rallyLength, '21-plus');
    assert.equal(replayMatch(format, 0, undoLast(format, 0, edit, 'undo')).points[0]?.observations?.rallyLength, '21-plus');
  }
});

test('Complete misses count on either serve, but only the double fault adds an unforced error', () => {
  const score = createScore(format, 0);
  const observations = {
    ...emptyObservations(), firstServe: 'fault', firstFaultDirection: 'complete-miss', errorDirection: 'complete-miss',
  } as const;
  const inputs: PointInput[] = [
    { type: 'double-fault', actor: 0, observations },
    { ...miss, observations: { ...emptyObservations(), errorDirection: 'complete-miss' } },
    { ...miss, observations: { ...emptyObservations(), errorDirection: 'lack-of-effort' } },
    miss,
  ];
  const stats = summarisePoints(inputs.map(input => recordPoint(score, input).point));
  const tables = pointDetailTables(stats.details);
  const faults = tables.find(table => table.title === 'Serve faults by type')!;
  assert.deepEqual(faults.columns, ['Long', 'Wide', 'Net', 'Complete miss', 'Unknown', 'Total']);
  assert.deepEqual(faults.rows[0], ['First', 0, 0, 0, 1, 0, 1]);
  assert.deepEqual(faults.rows[2], ['Second', 0, 0, 0, 1, 0, 1]);
  const errors = tables.find(table => table.title === 'Unforced errors by type')!;
  assert.deepEqual(errors.columns, ['Long', 'Wide', 'Net', 'Complete miss', 'Lack of effort', 'Unknown', 'Total', 'Share']);
  assert.deepEqual(errors.rows.at(-2), ['Total', 0, 0, 0, 2, 1, 1, 4, '100%']);
  assert.deepEqual(errors.rows.at(-1), ['% by type', '0%', '0%', '0%', '50%', '25%', '25%', '', '']);
});

test('Lack of effort cannot be recorded on a first fault, double fault or standalone serve error', () => {
  const score = createScore(format, 0);
  const observations = { ...emptyObservations(), errorDirection: 'lack-of-effort' } as const;
  assert.throws(() => recordPoint(score, { type: 'double-fault', actor: 0, observations }), /serve/);
  assert.throws(() => recordPoint(score, { ...miss, stroke: 'serve', observations }), /serve/);
  const invalid = {
    type: 'ace', actor: 0, observations: { ...emptyObservations(), firstServe: 'fault', firstFaultDirection: 'lack-of-effort' },
  };
  assert.throws(() => recordPoint(score, invalid as PointInput), /first-serve fault/);
});
