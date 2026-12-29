import { behaviourPatterns } from '../../src/reports/behaviourPatterns.ts';
import { trendPeriods } from '../../src/reports/trends.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchDestination } from '../../src/application/navigation.ts';
import { reportActions } from '../../src/application/reportActions.ts';
import type { Panel } from '../../src/application/navigation.ts';
import type { NotebookFiles } from '../../src/application/ports.ts';
import { replayMatch, type MatchEvent } from '../../src/domain/history.ts';
import { emptyObservations, summarisePoints } from '../../src/domain/points.ts';
import { presets } from '../../src/domain/presets.ts';
import { playerPerformance } from '../../src/reports/playerPerformance.ts';
import { pointNoteSummary } from '../../src/reports/pointNotes.ts';
import { emptyDraft, type MatchRecord, type StartedMatchRecord } from '../../src/storage/model.ts';
import { matchSummary } from '../../src/storage/validateHistory.ts';

function match(id: string, events: MatchEvent[]): StartedMatchRecord {
  const now = '2026-12-28T10:00:00Z';
  return { schemaVersion: 1, id, revision: 1, createdAt: now, updatedAt: now, date: now.slice(0, 10),
    players: [{ id: 'p', name: 'Alex' }, { id: null, name: 'Jamie' }], group: 'Club', venue: '', round: '',
    surface: '', conditions: '', format: presets['fast4-single'], firstServer: 0, mode: 'detailed', draft: emptyDraft(), events };
}

test('Opening a result cannot resume play or replace the cold-start match', async () => {
  const paused = match('m', [{ id: 'pause', type: 'lifecycle', action: { type: 'suspend' } }]);
  let current: MatchRecord | null = paused;
  const writes: (string | null)[] = [];
  const repo = { getMatch: async () => current, setResumeId: async (id: string | null) => { writes.push(id); } };
  assert.equal((await matchDestination(repo, 'm', undefined, false)).kind, 'open-paused-match');
  assert.deepEqual(await matchDestination(repo, 'm', 'report', true),
    { kind: 'match', match: paused, tab: 'report', resume: false });
  assert.deepEqual(writes, []);
  assert.deepEqual(await matchDestination(repo, 'm', 'resume', false),
    { kind: 'match', match: paused, tab: 'record', resume: true });
  current = { ...paused, firstServer: null, events: [], timingStartedAt: null };
  assert.equal((await matchDestination(repo, 'm', undefined, false)).kind, 'open-unstarted-match');
  current = null;
  await assert.rejects(matchDestination(repo, 'm', undefined, false), /could not be found/);
  assert.deepEqual(writes, ['m']);
});

test('Season totals equal a fresh replay, including untracked faults, observations, edits and undo', () => {
  const obs = emptyObservations();
  const a = match('a', [
    { id: 'df', type: 'point', input: { type: 'double-fault', actor: 0 } },
    { id: 'rally', type: 'point', input: { type: 'ending', actor: 0, ending: 'unforced-error', stroke: 'forehand',
      observations: { ...obs, rallyLength: '11-15', errorDirection: 'net', incidents: [['great-effort'], ['outburst']] } } },
  ]);
  const b = match('b', [
    { id: 'switch', type: 'server-change', from: 0, reason: 'manual' },
    { id: 'adjust', type: 'correction', correction: { games: [3, 2], points: [3, 3], nextServer: 0 }, reason: 'Other' },
    { id: 'return', type: 'point', input: { type: 'ending', actor: 1, stroke: 'backhand', ending: 'winner',
      observations: { ...obs, firstServe: 'fault', firstFaultDirection: 'wide', secondServe: 'in',
        returnResult: 'winner', returnStroke: 'backhand', callBy: 1, disputed: true, callIncorrect: true } } },
    { id: 'rally', type: 'point', input: { type: 'winner-only', winner: 0, observations: { ...obs, longRally: true } } },
  ]);
  const edit: MatchEvent = { type: 'edit-point', id: 'edit', targetId: 'rally', input: { type: 'winner-only', winner: 1 } };
  const edited = match('a', [...a.events, edit]);
  const undone = match('a', [...edited.events, { type: 'undo', id: 'undo', targetId: 'edit' }]);
  const before = structuredClone(matchSummary(a));
  for (const matches of [[a, b], [b, a], [edited, b], [undone, b], [structuredClone(edited), b], [a], []]) {
    const points = matches.flatMap(m => replayMatch(m.format, m.firstServer, m.events).points);
    const report = playerPerformance(matches, 'Renamed', 'All dates', 'Club');
    assert.deepEqual(report.stats, summarisePoints(points));
    assert.deepEqual(report.noteSummary, pointNoteSummary(points, ['Renamed', 'Opponents']));
    assert.equal(report.pointCount, points.length);
    assert.equal(report.serverChanges, matches.includes(b) ? 1 : 0);
    assert.equal(report.hasScoreCorrections, matches.includes(b));
  }
  assert.deepEqual(matchSummary(a), before);
});

test('Failed PDF export leaves the chooser open and retry respects the observation choice', async () => {
  const report = playerPerformance([match('a', [
    { id: 'point', type: 'point', input: { type: 'winner-only', winner: 0,
      observations: { ...emptyObservations(), incidents: [['great-effort'], []] } } },
  ])], 'Alex', 'All dates');
  const panels: Panel[] = [];
  const exported: number[] = [];
  const files: NotebookFiles = {
    async exportPlayerPDF(data) {
      exported.push(data.noteSummary.length);
      if (exported.length === 1) throw new Error('No storage available');
      return { uri: 'file:///report.pdf', filename: 'report.pdf', canView: true };
    },
    async sharePlayerPDF(data) { exported.push(data.noteSummary.length); },
    async pickBackup() { return null; },
    async shareText() {}, async viewPDF() {}, async sharePDF() {}, async exportMatchPDF() { return null; },
  };
  const actions = reportActions(files, null, (_, action) => action(), panel => panels.push(panel));
  await assert.rejects(actions.exportPlayerPDF(report, false), /No storage available/);
  assert.equal(panels.length, 0);
  await actions.exportPlayerPDF(report, false);
  assert.equal(panels[0]?.kind, 'pdf-ready');
  await actions.sharePlayerPDF!(report, false);
  await actions.sharePlayerPDF!(report, true);
  assert.deepEqual(exported, [0, 0, 0, 1]);
  assert.equal(report.noteSummary.length, 1);
  assert.equal(panels.at(-1), null);
});

test('Behaviour patterns pool eligible matches by point, isolate the player and never follow an incident into another match', () => {
  function sample(id: string, results: string, tags: number[], length: number) {
    const events: MatchEvent[] = [...results].map((letter, i) => ({
      type: 'point', id: String(i), input: {
        type: 'winner-only', winner: letter === 'W' ? 0 : 1,
        observations: { ...emptyObservations(), incidents: [tags.includes(i + 1) ? ['frustration'] : [], ['abuse']] },
      },
    }));
    if (length) {
      events.splice(length, 0, { type: 'observation', id: 'end', active: false, key: 'frustration', side: 0 });
      events.unshift({ type: 'observation', id: 'start', active: true, key: 'frustration', side: 0 });
    }
    return { ...match(id, events), format: presets['single-tiebreak'] };
  }
  const first = sample('a', 'LLLLLLL', [1, 7], 1);
  const second = sample('b', 'LWLWLWLLLL', [1, 3, 5], 6);
  const untagged = sample('c', 'LWLWLWLLLL', [], 0);
  const partial = sample('d', 'LW', [1], 1);
  const another: StartedMatchRecord = { ...first, id: 'e', players: [{ id: 'another', name: 'Other' }, first.players[1]] };
  const reports = trendPeriods([first, second, untagged, partial, another], 'p', 'all')!;
  const patterns = behaviourPatterns(reports.recent);
  assert.equal(patterns.completed, 3);
  assert.equal(patterns.observed, 2);
  assert.equal(patterns.wins.size, 0);
  assert.deepEqual([...patterns.losses.keys()], ['frustration']);
  const incident = patterns.losses.get('frustration')!;
  assert.deepEqual(incident.matches.map(m => [m.match.id, m.occurrences]), [['a', 2], ['b', 3]]);
  assert.deepEqual(incident.recorded.next, { count: 3, total: 4 });
  assert.deepEqual(incident.recorded.three, { count: 5, total: 12 });
  assert.deepEqual(incident.other.next, { count: 0, total: 8 });
  const periods = patterns.periods.get('frustration')!;
  assert.deepEqual(periods.during.rates.won, { count: 3, total: 7 });
  assert.deepEqual(periods.outside.rates.won, { count: 0, total: 10 });
  assert.deepEqual(periods.during.rates.errors, { count: 0, total: 0 });
  assert.deepEqual(behaviourPatterns(reports.recent), patterns);
  assert.equal(behaviourPatterns(reports.previous).observed, 0);
});

test('Player behaviour reflects edits and deletions without keeping stale observations for the same match ID', () => {
  const original = match('same', [
    { type: 'observation', id: 'start', active: true, key: 'tired', side: 0 },
    ...Array.from({ length: 16 }, (_, i): MatchEvent => ({
      type: 'point', id: 'p' + i, input: { type: 'winner-only', winner: 0, observations: {
        ...emptyObservations(), incidents: [i === 0 ? ['reset'] : [], []],
      } },
    })),
  ]);
  const edited: StartedMatchRecord = { ...original, events: [...original.events,
    { id: 'edit', type: 'edit-point', targetId: 'p0', input: { type: 'winner-only', winner: 0 } },
    { id: 'remove', type: 'edit-observation', targetId: 'start', range: null },
  ] };
  const read = (record: StartedMatchRecord) => behaviourPatterns(trendPeriods([record], 'p', 'all')!.recent);
  assert.equal(read(original).wins.get('reset')!.matches.length, 1);
  assert.equal(read(edited).observed, 0);
  assert.equal(read(original).periods.get('tired')!.during.rates.won.count, 16);
});
