import { describeFormat } from '../../src/domain/formatDescription.ts';
import { activeProjection, matchSummary } from '../../src/storage/validateHistory.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appendMatchEvent, backDraftService, canRecordMatch, changeDraftObservations, changePreMatchSettings, createMatch, pendingServerCheck, scoreAdjustment,
  finishPointEntry, hasPointProgress, preparePointInput, revisitPreviousPoint, selectPointDetail, selectStrokeInput, serviceEndingInput, skipDraftService, selectServer, undoMatch,
} from '../../src/application/matchCommands.ts';
import type { CommandRuntime, SetupValues } from '../../src/application/matchCommands.ts';
import { replayMatch } from '../../src/domain/history.ts';
import type { MatchEvent } from '../../src/domain/history.ts';
import { emptyObservations } from '../../src/domain/points.ts';
import type { PointInput } from '../../src/domain/points.ts';
import { presets } from '../../src/domain/presets.ts';
import { effectiveServer } from '../../src/domain/serviceOrder.ts';
import { emptyDraft, validateMatch } from '../../src/storage/model.ts';
import type { MatchRecord, StartedMatchRecord } from '../../src/storage/model.ts';
import type { MatchGroup } from '../../src/storage/matchGroups.ts';

const now = '2026-11-11T12:00:00.000Z';
const player = { id: 'player-1', name: 'Alex', createdAt: now };
const values: SetupValues = {
  playerId: player.id, playerName: '', opponent: ' Jamie ', preset: 'fast4-single', mode: 'detailed',
  group: ' Club tournament ', date: '2026-11-11', round: ' First round ', venue: ' Local club ', surface: ' Hard ',
  courtSetting: 'Outdoor', conditions: ' Windy ',
};
function runtime(): CommandRuntime {
  let nextId = 0;
  return { id: () => `id-${++nextId}`, now: () => now };
}
function fixture(): StartedMatchRecord {
  const { match } = createMatch(values, [player], null, runtime());
  return { ...match, firstServer: 0, timingStartedAt: now };
}
const point: MatchEvent = { id: 'point-1', type: 'point', input: { type: 'winner-only', winner: 0 } };
function savePoint(match: MatchRecord, input: PointInput, id: string): MatchRecord {
  return appendMatchEvent(match, { id, type: 'point', input: preparePointInput(match, input) }, true);
}

test('Match setup constructs a valid unstarted record without mutating form data or inventing play', () => {
  const input = structuredClone(values);
  const { match, newPlayer } = createMatch(input, [player], null, runtime());
  validateMatch(match);
  assert.equal(newPlayer, null);
  assert.deepEqual(match.players, [{ id: player.id, name: player.name }, { id: null, name: 'Jamie' }]);
  assert.equal(match.group, 'Club tournament');
  assert.equal(match.round, 'First round');
  assert.equal(match.venue, 'Local club');
  assert.equal(match.surface, 'Hard');
  assert.equal(match.conditions, 'Windy');
  assert.equal(match.firstServer, null);
  assert.equal(match.timingStartedAt, null);
  assert.deepEqual(match.events, []);
  assert.deepEqual(match.draft, emptyDraft());
  assert.deepEqual(input, values);

  const created = createMatch({ ...values, playerId: '', playerName: ' Taylor ', group: '' }, [], null, runtime());
  validateMatch(created.match);
  assert.equal(created.newPlayer?.name, 'Taylor');
  assert.equal(created.newPlayer?.id, created.match.players[0].id);
  assert.equal(created.newPlayer?.createdAt, created.match.createdAt);
  assert.equal(created.match.eventId, undefined);
  assert.throws(() => createMatch({ ...values, playerId: 'missing' }, [player], null, runtime()), /name for each player/);
  assert.throws(() => createMatch({ ...values, opponent: ' ' }, [player], null, runtime()), /name for each player/);
});

test('Warm-up notes belong to one unstarted match and do not affect the clock or points', () => {
  const match = createMatch({ ...values, matchNotes: '  Relaxed.\nServed well.  ' }, [player], null, runtime()).match;
  validateMatch(match);
  assert.equal(match.matchNotes, 'Relaxed.\nServed well.');
  assert.equal(match.firstServer, null);
  assert.equal(match.timingStartedAt, null);
  assert.deepEqual(match.events, []);
  assert.equal(createMatch({ ...values, matchNotes: '  ' }, [player], null, runtime()).match.matchNotes, undefined);
});

test('Pre-match edits leave the clock, notes and other match settings untouched and lock at start', () => {
  const original = createMatch({ ...values, matchNotes: 'Ready' }, [player], null, runtime()).match;
  const before = structuredClone(original);
  const formatted = changePreMatchSettings(original, { format: presets['normal-single'] });
  const extras = { errorDirection: true, rallyLength: false };
  const ready = changePreMatchSettings(formatted, { mode: 'endings', extras });
  validateMatch(ready);
  assert.deepEqual(original, before);
  assert.deepEqual(ready, { ...before, format: presets['normal-single'], mode: 'endings', extras });
  assert.throws(() => changePreMatchSettings(fixture(), { format: presets['normal-single'] }), /already started/);
});

test('Adding a match to an event preserves its identity and historical rules snapshot', () => {
  const latest = fixture();
  latest.serverOrderSwitched = true;
  latest.matchNotes = 'Previous opponent was left-handed.';
  latest.format = { ...latest.format, stages: [{ ...presets['fast4-single'].stages[0],
    tieBreak: { pointsToWin: 5, winBy: 1, cap: 5, serviceOrder: 'one-then-two' } }], name: 'Earlier FAST4 rules', serviceLet: 'play-on' };
  const event: MatchGroup = { key: 'event-existing', name: latest.group, dateLabel: latest.date, named: true, latest, matches: [latest] };
  const { match } = createMatch(values, [player], event, runtime());
  assert.equal(match.matchNotes, undefined, 'New opponents must not inherit previous match notes.');
  assert.equal(match.eventId, event.key);
  assert.deepEqual(match.format, latest.format);
  assert.match(describeFormat(match.format), /3–3 to 5, capped at 5/);
  assert.match(describeFormat(match.format), /Play on after a service let/);
  assert.equal(match.serverOrderSwitched, undefined, 'A service-order mistake belongs only to the original match.');
  const changed = createMatch({ ...values, preset: 'normal-best-of-three' }, [player], event, runtime()).match;
  assert.equal(changed.eventId, event.key);
  assert.equal(changed.format.id, 'normal-best-of-three');
});

test('Recording and undo commands preserve original records and reset the saved entry draft', () => {
  const original = fixture();
  original.draft = { ...emptyDraft(), pending: { winner: 0 }, observations: { ...emptyObservations(), notes: 'A draft note' } };
  const before = structuredClone(original);
  const recorded = appendMatchEvent(original, point, true);
  assert.deepEqual(original, before);
  assert.deepEqual(recorded.draft, emptyDraft());
  assert.equal(recorded.firstServer, 0);
  assert.deepEqual(replayMatch(recorded.format, recorded.firstServer!, recorded.events).score.current?.points, [1, 0]);
  const undone = undoMatch(recorded, 'undo-1');
  assert.deepEqual(replayMatch(undone.format, undone.firstServer!, undone.events).score.current?.points, [0, 0]);
  assert.deepEqual(recorded.events, [point]);
  const unstarted = createMatch(values, [player], null, runtime()).match;
  assert.throws(() => appendMatchEvent(unstarted, point), /Start the match/);
  assert.throws(() => undoMatch(unstarted, 'undo-unstarted'), /Start the match/);
});

test('The application keeps finished matches closed to undo while allowing suspended match recovery', () => {
  const original = appendMatchEvent(fixture(), point);
  const suspended = appendMatchEvent(original, { id: 'pause', type: 'lifecycle', action: { type: 'suspend' } });
  assert.equal(canRecordMatch(replayMatch(suspended.format, suspended.firstServer!, suspended.events).score.status), true);
  const resumed = undoMatch(suspended, 'undo-pause');
  assert.equal(replayMatch(resumed.format, resumed.firstServer!, resumed.events).score.status, 'in-progress');
  const finished = appendMatchEvent(original, { id: 'finish', type: 'lifecycle', action: { type: 'abandon' } });
  assert.equal(canRecordMatch(replayMatch(finished.format, finished.firstServer!, finished.events).score.status), false);
  assert.equal(canRecordMatch(undefined), false);
  assert.throws(() => undoMatch(finished, 'undo-finished'), /Finished matches/);
});

test('Serve draft commands preserve recovery data and explicitly skipped answers across navigation', () => {
  const original = fixture();
  original.draft = { ...emptyDraft(), actualServer: 1, serveStep: 'first-serve',
    observations: { ...emptyObservations(), notes: 'Keep this observation.' } };
  const answered = changeDraftObservations(original, { ...original.draft.observations, firstServe: 'fault' });
  assert.equal(answered.draft.serveStep, 'second-serve');
  assert.equal(answered.draft.pending, null);
  const skipped = skipDraftService(answered);
  assert.equal(skipped.draft.serveStep, 'return-result');
  assert.equal(skipped.draft.observations.firstServe, 'fault');
  assert.equal(skipped.draft.observations.secondServe, 'unknown');
  assert.equal(skipped.draft.observations.notes, original.draft.observations.notes);
  assert.equal(skipped.draft.actualServer, 1);
  const previous = backDraftService(skipped);
  assert.equal(previous.draft.serveStep, 'second-serve');
  assert.deepEqual(previous.draft.observations, skipped.draft.observations);
  assert.equal(skipDraftService(selectPointDetail(original, { winner: 0 })).draft.pending, null);
  assert.equal(original.draft.pending, null);
  assert.equal(original.draft.serveStep, 'first-serve');
  const switched = selectServer(fixture(), 1, 'switch');
  assert.equal(switched.serverOrderSwitched, true);
  assert.equal(switched.draft.actualServer, null);
  assert.equal(selectServer(switched, 0, 'back').serverOrderSwitched, false);
});

test('A server switch persists across saved points and a game until it is explicitly switched back', () => {
  const original = fixture();
  let match = selectServer(original, 1, 'switch');
  for (let i = 0; i < 4; i++) {
    match = savePoint(match, serviceEndingInput(match, 'first-ace', 1), `ace-${i}`);
    assert.equal(match.serverOrderSwitched, true);
    assert.deepEqual(match.draft, emptyDraft());
  }
  let projection = replayMatch(match.format, match.firstServer!, match.events);
  assert.deepEqual(projection.points.map(point => point.server), [1, 1, 1, 1]);
  assert.deepEqual(projection.score.current!.games, [0, 1]);
  assert.equal(projection.score.current!.server, 1);
  assert.equal(effectiveServer(projection.score.current!.server, match.serverOrderSwitched), 0);
  assert.equal(projection.stats.players[1].aces, 4);

  match = savePoint(match, serviceEndingInput(match, 'first-ace', 0), 'next-game-ace');
  projection = replayMatch(match.format, match.firstServer!, match.events);
  assert.equal(projection.points.at(-1)!.server, 0);
  assert.equal(projection.stats.players[0].aces, 1);
  assert.equal(match.serverOrderSwitched, true);
  const restored = selectServer(match, projection.score.current!.server, 'back');
  assert.equal(restored.serverOrderSwitched, false);
  assert.equal(preparePointInput(restored, { type: 'winner-only', winner: 0 }).actualServer, 1);
  assert.equal(original.serverOrderSwitched, undefined);
  assert.deepEqual(original.events, []);
});

test('A persistent switch follows baseline service rotation through set and tie-break boundaries', () => {
  let match: MatchRecord = { ...fixture(), format: presets['fast4-match-tiebreak'], serverOrderSwitched: true };
  match = appendMatchEvent(match, {
    id: 'first-set-score', type: 'correction', reason: 'Current score',
    correction: scoreAdjustment(activeProjection(match).score, { games: [3, 0], points: [3, 0] }),
  });
  match = savePoint(match, serviceEndingInput(match, 'first-ace', 0), 'first-set-ace');
  let projection = replayMatch(match.format, match.firstServer!, match.events);
  assert.equal(projection.score.current!.index, 1);
  assert.equal(pendingServerCheck(match, projection)?.reason, 'new-set');
  assert.equal(projection.score.current!.server, 0);
  assert.equal(preparePointInput(match, { type: 'winner-only', winner: 1 }).actualServer, 1);

  match = appendMatchEvent(match, {
    id: 'second-set-score', type: 'correction', reason: 'Current score',
    correction: scoreAdjustment(activeProjection(match as StartedMatchRecord).score, { games: [3, 3], points: [6, 6] }),
  });
  assert.equal(preparePointInput(match, { type: 'winner-only', winner: 1 }).actualServer, 1);
  match = savePoint(match, { type: 'winner-only', winner: 1 }, 'tie-seven-six');
  assert.equal(preparePointInput(match, { type: 'winner-only', winner: 1 }).actualServer, 0);
  match = savePoint(match, { type: 'winner-only', winner: 1 }, 'tie-eight-six');
  projection = replayMatch(match.format, match.firstServer!, match.events);
  assert.deepEqual(projection.score.stagesWon, [1, 1]);
  assert.equal(projection.score.current!.phase, 'match-tie-break');
  assert.equal(match.serverOrderSwitched, true);

  const servers: number[] = [];
  for (let i = 0; i < 5; i++) {
    const input = preparePointInput(match, { type: 'winner-only', winner: 0 });
    servers.push(input.actualServer!);
    match = savePoint(match, input, `match-tie-point-${i}`);
  }
  assert.deepEqual(servers, [0, 1, 1, 0, 0]);
  assert.equal(match.serverOrderSwitched, true);
});

test('Undo, delete and edit retain the switch and historical service attribution', () => {
  let match = selectServer(fixture(), 1, 'switch');
  match = savePoint(match, serviceEndingInput(match, 'first-ace', 1), 'ace');
  match = savePoint(match, serviceEndingInput(match, 'double-fault', 1), 'double-fault');
  const undone = undoMatch(match, 'undo-double-fault');
  let projection = replayMatch(undone.format, undone.firstServer!, undone.events);
  assert.equal(undone.serverOrderSwitched, true);
  assert.deepEqual(projection.score.current!.points, [0, 1]);
  assert.equal(projection.stats.players[1].aces, 1);
  assert.equal(projection.stats.players[1].doubleFaults, 0);
  assert.equal(preparePointInput(undone, { type: 'winner-only', winner: 0 }).actualServer, 1);

  const deleted = appendMatchEvent(match, { id: 'delete', type: 'delete-point', targetId: 'double-fault' }, true);
  assert.equal(deleted.serverOrderSwitched, true);
  assert.deepEqual(replayMatch(deleted.format, deleted.firstServer!, deleted.events).stats, projection.stats);

  const switchedBack = selectServer(deleted, projection.score.current!.server, 'back');
  const edited = appendMatchEvent(switchedBack, {
    id: 'edit', type: 'edit-point', targetId: 'ace',
    input: { type: 'double-fault', actor: 1, actualServer: 1 },
  }, true);
  projection = replayMatch(edited.format, edited.firstServer!, edited.events);
  assert.equal(edited.serverOrderSwitched, false);
  assert.deepEqual(projection.score.current!.points, [1, 0]);
  assert.equal(projection.points[0]!.server, 1);
  assert.equal(projection.stats.players[1].aces, 0);
  assert.equal(projection.stats.players[1].doubleFaults, 1);
});

test('Legacy pending server overrides retain the current side when promoted across draft resets', () => {
  const legacy: MatchRecord = { ...fixture(), draft: { ...emptyDraft(), actualServer: 1 } };
  const prepared = preparePointInput(legacy, { type: 'winner-only', winner: 1 });
  assert.equal(prepared.actualServer, 1);
  const saved = savePoint(legacy, prepared, 'legacy-point');
  assert.equal(saved.serverOrderSwitched, true);
  assert.deepEqual(saved.draft, emptyDraft());
  assert.equal(preparePointInput(saved, { type: 'winner-only', winner: 0 }).actualServer, 1);
  assert.equal(undoMatch({ ...legacy, events: [point] }, 'legacy-undo').serverOrderSwitched, true);
  assert.equal(selectServer(legacy, 0, 'back').serverOrderSwitched, false);

  const explicit: MatchRecord = { ...legacy, serverOrderSwitched: false };
  assert.equal(preparePointInput(explicit, { type: 'winner-only', winner: 0 }).actualServer, 1);
  assert.equal(preparePointInput(explicit, { type: 'winner-only', winner: 0, actualServer: 0 }).actualServer, 0);
  assert.equal(savePoint(explicit, { type: 'winner-only', winner: 0 }, 'explicit-point').serverOrderSwitched, false);
});

test('Stroke selection produces the same business input independently of screen arrangement', () => {
  const original = fixture();
  assert.equal(selectStrokeInput(original, 'forehand', true), null);
  assert.equal(selectStrokeInput(selectPointDetail(original, { winner: 0 }), 'forehand', true), null);
  const pending = selectPointDetail(original, { actor: 0, ending: 'winner' });
  const input = selectStrokeInput(pending, 'forehand', false)!;
  assert.deepEqual(input, { type: 'ending', actor: 0, ending: 'winner', stroke: 'forehand', observations: original.draft.observations });
  const recorded = appendMatchEvent(pending, { id: 'forehand', type: 'point', input }, true);
  const projection = replayMatch(recorded.format, recorded.firstServer!, recorded.events);
  assert.equal(projection.points[0]?.winner, 0);
  assert.equal(projection.points[0]?.stroke, 'forehand');
  assert.equal(selectStrokeInput(pending, 'serve', false), null);
  assert.equal(selectStrokeInput(pending, 'serve', true)?.type, 'ace');
  assert.equal(selectStrokeInput(selectPointDetail(original, { actor: 0, ending: 'unforced-error' }), 'serve', true)?.type, 'double-fault');
  assert.deepEqual(original.draft, emptyDraft());
});

test('Detailed service outcomes retain first/second serve meaning without changing source drafts', () => {
  const original = fixture();
  const firstAce = serviceEndingInput(original, 'first-ace', 0);
  assert.equal(firstAce.observations?.firstServe, 'in');
  assert.equal(firstAce.observations?.secondServe, 'unknown');
  const secondServe = changeDraftObservations(original, { ...emptyObservations(), firstServe: 'fault' });
  const secondAce = serviceEndingInput(secondServe, 'second-ace', 0);
  assert.deepEqual(serviceEndingInput(original, 'second-ace', 0), secondAce);
  assert.equal(secondAce.observations?.firstServe, 'fault');
  assert.equal(secondAce.observations?.secondServe, 'in');
  const finished = appendMatchEvent(secondServe, { id: 'second-ace', type: 'point', input: secondAce }, true);
  const projection = replayMatch(finished.format, finished.firstServer!, finished.events);
  assert.equal(projection.points[0]?.ending, 'ace');
  assert.equal(projection.points[0]?.observations?.secondServe, 'in');
  const quick: MatchRecord = { ...original, mode: 'endings' };
  assert.deepEqual(serviceEndingInput(quick, 'first-ace', 0).observations, emptyObservations());
  assert.deepEqual(serviceEndingInput(secondServe, 'double-fault', 0).observations, { ...secondServe.draft.observations, secondServe: 'fault' });
  assert.deepEqual(original.draft, emptyDraft());
  assert.equal(secondServe.draft.observations.secondServe, 'unknown');
});

test('Going back to double fault replaces a stale second serve and return, including for a switched server', () => {
  for (const server of [0, 1] as const) {
    const start = { ...fixture(), serverOrderSwitched: server === 1 };
    const observations = { ...emptyObservations(), firstServe: 'fault', secondServe: 'in',
      returnResult: 'in', returnStroke: 'forehand', notes: 'Tough wind', disputed: true } as const;
    const draft = backDraftService({ ...start, draft: { ...emptyDraft(), observations, serveStep: 'return-result' } });
    const saved = savePoint(draft, serviceEndingInput(draft, 'double-fault', server), 'df');
    const { points, stats } = replayMatch(saved.format, 0, saved.events);
    assert.equal(points.length, 1);
    assert.equal(points[0]!.winner, 1 - server);
    assert.deepEqual(points[0]!.observations, { ...observations, secondServe: 'fault', returnResult: 'unknown', returnStroke: 'unknown' });
    assert.equal(stats.players[server].doubleFaults, 1);
    assert.equal(stats.players[server].byStroke.serve.unforcedErrors, 1);
    assert.equal(stats.players[server].secondServesIn, 0);
    assert.equal(draft.draft.observations.secondServe, 'in');
  }
});

test('The active calculation follows events, first server, format and starting time only', () => {
  const recorded = appendMatchEvent(fixture(), point, true);
  assert(recorded.firstServer !== null);
  const result = activeProjection(recorded);
  assert.equal(activeProjection({ ...recorded, draft: { ...emptyDraft(), serveStep: 'return-result' } }), result);
  assert.equal(activeProjection({ ...recorded, players: [recorded.players[0], { id: null, name: 'Different' }] }), result);
  assert.equal(Object.isFrozen(recorded.events[0]), true);
  const timed = activeProjection({ ...recorded, timingStartedAt: '2026-10-01T13:00:00Z' });
  assert.notEqual(timed, result);
  assert.equal(timed.timing?.startedAt, '2026-10-01T13:00:00Z');
  assert.equal(activeProjection({ ...recorded, firstServer: 1 }).score.firstServer, 1);
  assert.equal(activeProjection({ ...recorded, format: presets['normal-best-of-three'] }).score.format.stages.length, 3);
  const next = undoMatch(recorded, 'undo');
  assert(next.firstServer !== null);
  assert.equal(activeProjection(next).points.length, 0);
  assert.equal(matchSummary(next).pointCount, 0);
  assert.equal(matchSummary(recorded).pointCount, 1);
});

test('The library reuses validated summaries until history changes or a record is restored', () => {
  const match = fixture();
  validateMatch(match);
  const original = matchSummary(match);
  assert.equal(matchSummary({ ...match, matchNotes: 'New note' }), original);
  const restored = { ...structuredClone(match), events: [point] };
  validateMatch(restored);
  const next = matchSummary(restored);
  assert.notEqual(next, original);
  assert.equal(next.pointCount, 1);
  assert.deepEqual(next.score.current?.points, [1, 0]);
  const edited = appendMatchEvent(restored, { type: 'edit-point', id: 'edit', targetId: point.id,
    input: { type: 'winner-only', winner: 1 } });
  assert(edited.firstServer !== null);
  assert.deepEqual(matchSummary(edited).score.current?.points, [0, 1]);
  assert.deepEqual(matchSummary(restored).score.current?.points, [1, 0]);
});

test('Confirming the next server survives a restart and only a changed order creates an undoable action', () => {
  const start = fixture();
  const correction = scoreAdjustment(activeProjection(start).score, { games: [2, 3], points: [3, 1] });
  assert.equal(correction.nextServer, 1);
  const adjusted = appendMatchEvent(start, { id: 'adjust', type: 'correction', correction, reason: 'Different score on court' }) as StartedMatchRecord;
  assert.equal(pendingServerCheck(adjusted, activeProjection(adjusted))?.reason, 'score-adjustment');
  assert.equal(pendingServerCheck(adjusted, activeProjection(adjusted))?.expectedServer, 1);
  const confirmed = structuredClone(selectServer(adjusted, 1, 'unused')) as StartedMatchRecord;
  validateMatch(confirmed);
  assert.equal(pendingServerCheck(confirmed, activeProjection(confirmed)), null);
  assert.deepEqual(confirmed.events, adjusted.events);
  const tied = savePoint(confirmed, { type: 'winner-only', winner: 0 }, 'tie') as StartedMatchRecord;
  assert.equal(pendingServerCheck(tied, activeProjection(tied))?.reason, 'set-tie-break');
  assert.equal(pendingServerCheck(tied, activeProjection(tied))?.expectedServer, 0);
  const reversed = { ...tied, serverOrderSwitched: true };
  assert.equal(pendingServerCheck(reversed, activeProjection(reversed))?.expectedServer, 1);
  const switched = selectServer(tied, 1, 'change') as StartedMatchRecord;
  assert.equal(pendingServerCheck(switched, activeProjection(switched)), null);
  assert.equal(preparePointInput(switched, point.input).actualServer, 1);
  assert.deepEqual(switched.events.at(-1), { id: 'change', type: 'server-change', from: 0, reason: 'set-tie-break' });
  const restored = undoMatch(switched, 'undo-change') as StartedMatchRecord;
  assert.equal(pendingServerCheck(restored, activeProjection(restored))?.reason, 'set-tie-break');
  assert.equal(restored.serverOrderSwitched, false);
  assert.deepEqual(activeProjection(restored).adjustments, activeProjection(tied).adjustments);
  const earlier = undoMatch(restored, 'undo-point') as StartedMatchRecord;
  assert.equal(pendingServerCheck(earlier, activeProjection(earlier)), null);
});

test('A score adjustment follows the existing service rotation through games and tie-break turns', () => {
  const match = fixture();
  const first = activeProjection(match).score;
  const tie = scoreAdjustment(first, { games: [3, 3], points: [2, 3] });
  assert.equal(tie.nextServer, 1);
  const shifted = appendMatchEvent(match, { type: 'correction', correction: tie, id: 'move', reason: 'Other' }) as StartedMatchRecord;
  const score = activeProjection(shifted).score;
  assert.equal(scoreAdjustment(score, { games: [3, 3], points: [3, 4] }).nextServer, 0);
  assert.equal(scoreAdjustment(score, { games: [3, 3], points: [1, 1] }).nextServer, 1);
  assert.equal(scoreAdjustment(score, { games: [2, 2], points: [2, 0] }).nextServer, 0);
});

test('Serve tracking keeps second-serve shortcuts and clears first faults when changing servers', () => {
  const match = fixture();
  match.extras = { serveFaults: true, errorDirection: false, rallyLength: false };
  const shortcut = savePoint(match, serviceEndingInput(match, 'double-fault', 0, 'long'), 'df');
  assert(shortcut.firstServer !== null);
  const stats = activeProjection(shortcut).stats.details;
  assert.equal(stats.serveFaults?.first.unknown, 1);
  assert.equal(stats.serveFaults?.second.long, 1);
  assert.equal(stats.byStroke.serve?.long, 1);
  const draft = changeDraftObservations(match, { ...emptyObservations(), firstServe: 'fault', firstFaultDirection: 'wide' });
  const switched = selectServer(draft, 1, 'other');
  assert.equal(switched.draft.observations.firstFaultDirection, undefined);
  const after = savePoint(switched, serviceEndingInput(switched, 'double-fault', 1), 'opponent');
  assert(after.firstServer !== null);
  assert.equal(activeProjection(after).stats.details.serveFaults, null);
  const corrected = savePoint(draft, serviceEndingInput(draft, 'first-ace', 0), 'ace');
  assert(corrected.firstServer !== null);
  assert.equal(activeProjection(corrected).stats.details.serveFaults, null);
});

test('A custom tie-break is saved, inherited and independently adjustable for the next match', () => {
  const setup = { ...values, preset: 'single-tiebreak' } as const;
  const latest = createMatch({ ...setup, tieBreak: { pointsToWin: 5, winBy: 1 } }, [player], null, runtime()).match;
  validateMatch(latest);
  const event = { key: latest.eventId!, name: latest.group, dateLabel: latest.date, named: true, latest, matches: [latest] };
  assert.deepEqual(createMatch(setup, [player], event, runtime()).match.format, latest.format);
  const changed = createMatch({ ...setup, tieBreak: { pointsToWin: 10, winBy: 2 } }, [player], event, runtime()).match;
  assert.equal(describeFormat(changed.format), 'First to 10 points. Win by two.');
  assert.equal(describeFormat(latest.format), 'First to 5 points. At 4–4, the next point wins.');
  assert.deepEqual(createMatch(setup, [player], null, runtime()).match.format, presets['single-tiebreak']);
  for (const pointsToWin of [0, -2, 3.5, NaN]) {
    assert.throws(() => createMatch({ ...setup, tieBreak: { pointsToWin, winBy: 1 } }, [player], null, runtime()), /target/);
  }
});

test('Revisiting preserves the original server, tags and point ID even after a service switch', () => {
  const observations = { ...emptyObservations(), notes: 'Attacked the net', incidents: [['reset'], []],
    firstServe: 'in', returnResult: 'in', returnStroke: 'backhand', rallyLength: '11-15' } as const;
  const original = savePoint(fixture(), {
    type: 'ending', actor: 0, ending: 'winner', stroke: 'forehand', observations,
  }, 'original');
  const switched = selectServer(original, 1, 'switch');
  const reopened = revisitPreviousPoint(switched);
  validateMatch(structuredClone(reopened));
  assert.equal(reopened.events, switched.events);
  assert.equal(reopened.draft.actualServer, 0);
  assert.deepEqual(reopened.draft.pending, { winner: 0 });
  const input = preparePointInput(reopened, {
    type: 'ending', actor: 0, ending: 'winner', stroke: 'volley', observations: reopened.draft.observations,
  });
  const saved = finishPointEntry(reopened, 'change', { input, recordedAt: now });
  validateMatch(saved);
  const projection = activeProjection(saved as StartedMatchRecord);
  assert.equal(projection.points.length, 1);
  assert.equal(projection.pointEntries[0]?.id, 'original');
  assert.equal(projection.points[0]?.stroke, 'volley');
  assert.equal(projection.points[0]?.server, 0);
  assert.deepEqual(projection.points[0]?.observations, observations);
  assert.equal(saved.serverOrderSwitched, true);
  assert.deepEqual(saved.draft, emptyDraft());
  const next = preparePointInput(saved, { type: 'ace', actor: 1 });
  assert.equal(next.actualServer, 1);
});

test('Previous point warning includes skipped steps and answers left after going back', () => {
  const match = fixture();
  assert.equal(hasPointProgress(match.draft), false);
  assert.equal(hasPointProgress(skipDraftService(match).draft), true);
  assert.equal(hasPointProgress(selectPointDetail(match, { winner: 0 }).draft), true);
  const served = changeDraftObservations(match, { ...emptyObservations(), firstServe: 'in' });
  assert.equal(hasPointProgress(backDraftService(served).draft), true);
});

test('Double faults can be reopened without persisting a second fault in an unfinished draft', () => {
  const observations = { ...emptyObservations(), firstServe: 'fault', secondServe: 'fault',
    firstFaultDirection: 'net', errorDirection: 'wide', notes: 'Wind gust' } as const;
  const reopened = revisitPreviousPoint(savePoint(fixture(), { type: 'double-fault', actor: 0, observations }, 'df'));
  validateMatch(reopened);
  assert.equal(reopened.draft.observations.firstFaultDirection, 'net');
  assert.equal(reopened.draft.observations.notes, 'Wind gust');
  assert.equal(reopened.draft.observations.secondServe, 'unknown');
  assert.equal(reopened.draft.observations.errorDirection, null);
  assert.throws(() => validateMatch({ ...reopened, draft: { ...reopened.draft, revisingPointId: 'wrong' } }), /previous point/);
});
