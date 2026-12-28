import { saveChange } from '../../src/application/matchSave.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeBackup, planBackup, utf8Size, maxImportBytes, maxRecordsPerPart } from '../../src/storage/backup.ts';
import { recoveryFile } from '../../src/storage/library.ts';
import { MatchRepository } from '../../src/storage/repository.ts';
import type { Database, SQLValue } from '../../src/storage/repository.ts';
import { emptyDraft, parseBackup } from '../../src/storage/model.ts';
import type { MatchRecord } from '../../src/storage/model.ts';
import { presets } from '../../src/domain/presets.ts';
import { appendEvent, replayMatch } from '../../src/domain/history.ts';
import { reportCSV } from '../../src/reports/report.ts';
import { playerPerformance } from '../../src/reports/playerPerformance.ts';

function adapter(db: DatabaseSync): Database {
  return {
    async execAsync(sql) { db.exec(sql); },
    async runAsync(sql, ...params: SQLValue[]) { return { changes: Number(db.prepare(sql).run(...params).changes) }; },
    async getAllAsync<T>(sql: string, ...params: SQLValue[]) { return db.prepare(sql).all(...params) as T[]; },
    async getFirstAsync<T>(sql: string, ...params: SQLValue[]) { return (db.prepare(sql).get(...params) as T | undefined) ?? null; },
    async withTransactionAsync(task) { db.exec('BEGIN'); try { await task(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}
const player = { id: 'player-1', name: 'Alex', createdAt: '2026-11-04T12:00:00.000Z' };
function fixture(id = 'match-1'): MatchRecord {
  return { schemaVersion: 1, id, revision: 0, createdAt: player.createdAt, updatedAt: player.createdAt, players: [{ id: player.id, name: player.name }, { id: null, name: 'Jamie' }], date: '2026-11-04', group: 'Club event', round: '', venue: '', surface: 'Hard', conditions: 'Windy', format: presets['fast4-match-tiebreak'], firstServer: 0, mode: 'endings', events: [], draft: emptyDraft() };
}
async function memory() { const db = new DatabaseSync(':memory:'); const repo = new MatchRepository(adapter(db)); await repo.initialize(); return { db, repo }; }

test('SQLite stores and recovers a pending stroke, serve draft, and point after closing the database', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'tennis-storage-')); const path = join(folder, 'matches.db');
  let db = new DatabaseSync(path);
  try {
    let repo = new MatchRepository(adapter(db)); await repo.initialize();
    let match = await repo.createMatch(fixture(), player);
    match = await repo.saveMatch({ ...match, draft: { observations: { ...match.draft.observations, firstServe: 'fault', secondServe: 'in' }, pending: { actor: 1, ending: 'unforced-error' }, serveStep: 'point-ending' } }, match.revision);
    db.close(); db = new DatabaseSync(path); repo = new MatchRepository(adapter(db)); await repo.initialize();
    const restored = (await repo.getMatch(match.id))!;
    assert(restored.firstServer !== null);
    assert.deepEqual(restored.draft.pending, { actor: 1, ending: 'unforced-error' });
    assert.equal(restored.draft.serveStep, 'point-ending');
    assert.equal(restored.draft.observations.secondServe, 'in');
    assert.equal(await repo.resumeId(), match.id);
    const events = appendEvent(restored.format, restored.firstServer, restored.events, { id: 'point-1', type: 'point', input: { type: 'ending', actor: 1, ending: 'unforced-error', stroke: 'backhand', observations: restored.draft.observations } });
    await repo.saveMatch({ ...restored, events, draft: emptyDraft() }, restored.revision);
    db.close(); db = new DatabaseSync(path); repo = new MatchRepository(adapter(db)); await repo.initialize();
    const saved = (await repo.getMatch(match.id))!;
    assert(saved.firstServer !== null);
    assert.deepEqual(replayMatch(saved.format, saved.firstServer, saved.events).score.current!.points, [1, 0]);
    assert.equal(saved.draft.pending, null);
    assert.equal(saved.draft.serveStep, undefined);
    assert.deepEqual(saved.draft, emptyDraft());
  } finally { db.close(); await rm(folder, { recursive: true, force: true }); }
});

test('Guided serve steps survive reopening and backup restoration without inventing observations', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'tennis-serve-steps-')); const path = join(folder, 'matches.db');
  let db = new DatabaseSync(path);
  try {
    let repo = new MatchRepository(adapter(db)); await repo.initialize();
    const expected: MatchRecord[] = [];
    for (const serveStep of ['first-serve', 'second-serve', 'return-result', 'return-stroke', 'point-ending'] as const) {
      const match = await repo.createMatch(fixture(serveStep), expected.length === 0 ? player : null);
      expected.push(await repo.saveMatch({ ...match, mode: 'detailed', draft: {
        ...emptyDraft(), serveStep, actualServer: 1,
        observations: serveStep === 'second-serve' ? { ...emptyDraft().observations, firstServe: 'fault' } : emptyDraft().observations,
        pending: serveStep === 'point-ending' ? { winner: 0 } : null,
      } }, match.revision));
    }
    db.close(); db = new DatabaseSync(path); repo = new MatchRepository(adapter(db)); await repo.initialize();
    for (const match of expected) {
      const saved = (await repo.getMatch(match.id))!;
      assert.deepEqual(saved, match);
      assert.equal(saved.events.length, 0);
      assert(saved.firstServer !== null);
      assert.deepEqual(replayMatch(saved.format, saved.firstServer, saved.events).score.current!.points, [0, 0]);
    }
    for (const id of ['return-result', 'point-ending']) {
      assert.deepEqual((await repo.getMatch(id))!.draft.observations, emptyDraft().observations);
    }
    let modeChanged = (await repo.getMatch('point-ending'))!;
    const draft = modeChanged.draft;
    modeChanged = await repo.saveMatch({ ...modeChanged, mode: 'endings' }, modeChanged.revision);
    modeChanged = await repo.saveMatch({ ...modeChanged, mode: 'detailed' }, modeChanged.revision);
    assert.deepEqual(modeChanged.draft, draft);

    const backupText = await repo.backup();
    const backup = parseBackup(backupText);
    for (const match of expected) assert.deepEqual(backup.matches.find(saved => saved.id === match.id)!.draft, match.draft);
    const imported = await memory();
    try {
      await imported.repo.importNew(backupText);
      for (const match of expected) assert.deepEqual((await imported.repo.getMatch(match.id))!.draft, match.draft);
    } finally { imported.db.close(); }
  } finally { db.close(); await rm(folder, { recursive: true, force: true }); }
});

test('A switched service order survives cleared drafts, database reopening and backup restoration', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'tennis-server-order-')); const path = join(folder, 'matches.db');
  let db = new DatabaseSync(path);
  try {
    let repo = new MatchRepository(adapter(db)); await repo.initialize();
    let match = await repo.createMatch({ ...fixture(), serverOrderSwitched: true }, player);
    assert(match.firstServer !== null);
    const events = appendEvent(match.format, match.firstServer, match.events, {
      id: 'switched-double-fault', type: 'point', input: { type: 'double-fault', actor: 1, actualServer: 1 },
    });
    match = await repo.saveMatch({ ...match, events, draft: emptyDraft() }, match.revision);
    await repo.createMatch({ ...fixture('scheduled-order'), serverOrderSwitched: false }, null);

    db.close(); db = new DatabaseSync(path); repo = new MatchRepository(adapter(db)); await repo.initialize();
    const restored = (await repo.getMatch(match.id))!;
    assert.equal(restored.serverOrderSwitched, true);
    assert.deepEqual(restored.draft, emptyDraft());
    assert(restored.firstServer !== null);
    const projection = replayMatch(restored.format, restored.firstServer, restored.events);
    assert.equal(projection.points[0]!.server, 1);
    assert.equal(projection.stats.players[1].doubleFaults, 1);
    assert.equal(projection.stats.players[0].doubleFaults, 0);

    const backupText = await repo.backup();
    const parsed = parseBackup(backupText);
    assert.equal(parsed.matches.find(saved => saved.id === match.id)!.serverOrderSwitched, true);
    assert.equal(parsed.matches.find(saved => saved.id === 'scheduled-order')!.serverOrderSwitched, false);
    const imported = await memory();
    try {
      await imported.repo.importNew(backupText);
      const copied = (await imported.repo.getMatch(match.id))!;
      assert.equal(copied.serverOrderSwitched, true);
      assert.deepEqual(copied.events, restored.events);
      assert.deepEqual(copied.draft, emptyDraft());
      assert.equal((await imported.repo.getMatch('scheduled-order'))!.serverOrderSwitched, false);
    } finally { imported.db.close(); }
  } finally { db.close(); await rm(folder, { recursive: true, force: true }); }
});

test('Service-order validation rejects invalid values and accepts older records with a pending override', async () => {
  const { db, repo } = await memory();
  try {
    for (const serverOrderSwitched of [null, 'true', 1, {}, []]) {
      const invalid = { ...fixture(), serverOrderSwitched } as unknown as MatchRecord;
      await assert.rejects(repo.createMatch(invalid, player));
      await assert.rejects(repo.importNew(JSON.stringify({
        schemaVersion: 1, application: 'tennis-tracker', exportedAt: player.createdAt, players: [player], matches: [invalid],
      })));
    }
    assert.deepEqual(await repo.players(), []);
    assert.deepEqual(await repo.matches(), []);

    const legacy = await repo.createMatch({ ...fixture(), draft: { ...emptyDraft(), actualServer: 1 } }, player);
    assert.equal(legacy.serverOrderSwitched, undefined);
    assert.equal((await repo.getMatch(legacy.id))!.draft.actualServer, 1);
    const backup = parseBackup(await repo.backup());
    assert.equal(backup.matches[0]!.serverOrderSwitched, undefined);
    assert.equal(backup.matches[0]!.draft.actualServer, 1);
    const invalidUpdate = { ...legacy, serverOrderSwitched: null } as unknown as MatchRecord;
    await assert.rejects(repo.saveMatch(invalidUpdate, legacy.revision));
    assert.deepEqual(await repo.getMatch(legacy.id), legacy);
  } finally { db.close(); }
});

test('Guided serve step validation rejects malformed values and accepts older drafts without a step', async () => {
  const { db, repo } = await memory();
  try {
    for (const serveStep of ['not-a-step', null, 3]) {
      const invalid = { ...fixture(), draft: { ...emptyDraft(), serveStep } } as unknown as MatchRecord;
      await assert.rejects(repo.createMatch(invalid, player));
      await assert.rejects(repo.importNew(JSON.stringify({
        schemaVersion: 1, application: 'tennis-tracker', exportedAt: player.createdAt, players: [player], matches: [invalid],
      })));
      assert.deepEqual(await repo.players(), []);
      assert.deepEqual(await repo.matches(), []);
    }
    const legacy = await repo.createMatch(fixture(), player);
    assert.equal(legacy.draft.serveStep, undefined);
    assert.equal(parseBackup(await repo.backup()).matches[0]!.draft.serveStep, undefined);
    const invalidUpdate = { ...legacy, draft: { ...legacy.draft, serveStep: null } } as unknown as MatchRecord;
    await assert.rejects(repo.saveMatch(invalidUpdate, legacy.revision));
    assert.deepEqual(await repo.getMatch(legacy.id), legacy);
    assert.equal(emptyDraft().serveStep, undefined);
  } finally { db.close(); }
});

test('A saved match has no server or clock until a successful start', async () => {
  const { db, repo } = await memory();
  try {
    const match = await repo.createMatch({ ...fixture(), firstServer: null, timingStartedAt: null }, player);
    assert.equal(await repo.resumeId(), null);
    assert.deepEqual(parseBackup(await repo.backup()).matches, [match]);
    assert.equal(playerPerformance([match], player.name, 'All matches').matchCount, 0);

    db.exec("CREATE TRIGGER fail_start BEFORE INSERT ON preferences BEGIN SELECT RAISE(ABORT, 'resume failure'); END");
    await assert.rejects(repo.startMatch(match, 1), /resume failure/);
    assert.deepEqual(await repo.getMatch(match.id), match);
    db.exec('DROP TRIGGER fail_start');

    const started = await repo.startMatch(match, 1);
    assert.equal(started.firstServer, 1);
    assert.equal(started.timingStartedAt, started.updatedAt);
    assert.notEqual(started.timingStartedAt, match.createdAt);
    assert.equal(await repo.resumeId(), match.id);
    await assert.rejects(repo.startMatch(match, 0), /changed elsewhere/);
    assert.deepEqual(await repo.getMatch(match.id), started);
  } finally { db.close(); }
});

test('Revision checks prevent stale saves from overwriting a newer point', async () => {
  const { db, repo } = await memory();
  try {
    const original = await repo.createMatch(fixture(), player);
    await repo.saveMatch({ ...original, group: 'Updated group' }, original.revision);
    await assert.rejects(repo.saveMatch({ ...original, group: 'Stale group' }, original.revision), /changed elsewhere/);
    assert.equal((await repo.getMatch(original.id))!.group, 'Updated group');
  } finally { db.close(); }
});

test('Match deletion checks the revision and clears only its resume pointer in the same transaction', async () => {
  const { db, repo } = await memory();
  try {
    const match = await repo.createMatch(fixture(), player);
    const other = await repo.createMatch(fixture('other-match'), null);
    const updated = await repo.saveMatch({ ...match, group: 'Updated group' }, match.revision);
    await assert.rejects(repo.deleteMatch(match.id, match.revision), /changed elsewhere/);
    assert.equal(await repo.resumeId(), other.id);

    await repo.setResumeId(match.id);
    db.exec("CREATE TRIGGER prevent_resume_delete BEFORE DELETE ON preferences BEGIN SELECT RAISE(ABORT, 'resume failure'); END");
    await assert.rejects(repo.deleteMatch(match.id, updated.revision), /resume failure/);
    assert.deepEqual(await repo.getMatch(match.id), updated);
    assert.equal(await repo.resumeId(), match.id);
    db.exec('DROP TRIGGER prevent_resume_delete');

    await repo.deleteMatch(match.id, updated.revision);
    assert.equal(await repo.getMatch(match.id), null);
    assert.equal(await repo.resumeId(), null);
    await repo.setResumeId(other.id);
    await repo.deleteMatch(match.id, updated.revision);
    assert.equal(await repo.resumeId(), other.id);
    assert.deepEqual((await repo.matches()).map(record => record.id), [other.id]);
    assert.deepEqual((await repo.players()).map(profile => ({ ...profile })), [player]);
  } finally { db.close(); }
});

test('Renaming a player updates linked historical snapshots and preserves the match data and ordering', async () => {
  const { db, repo } = await memory();
  try {
    const match = await repo.createMatch({
      ...fixture(), firstServer: 0, timingStartedAt: player.createdAt, matchNotes: 'Keep attacking the short ball.',
      events: [{ id: 'point-1', type: 'point', recordedAt: player.createdAt, input: { type: 'winner-only', winner: 0 } }],
      draft: { ...emptyDraft(), observations: { ...emptyDraft().observations, notes: 'Keep this draft.' } },
    }, player);
    const unstarted = await repo.createMatch({ ...fixture('unstarted'), firstServer: null, timingStartedAt: null }, null);
    const otherPlayer = { ...player, id: 'player-2' };
    const unrelated = await repo.createMatch({
      ...fixture('unrelated'), updatedAt: '2026-11-05T12:00:00.000Z',
      players: [{ id: otherPlayer.id, name: otherPlayer.name }, { id: null, name: player.name }],
    }, otherPlayer);
    await repo.importNew(JSON.stringify({
      schemaVersion: 1, application: 'tennis-tracker', exportedAt: player.createdAt, players: [player, otherPlayer],
      matches: [{ ...fixture('linked-opponent'), players: [{ id: otherPlayer.id, name: otherPlayer.name }, { id: player.id, name: player.name }] }],
    }));
    const linkedOpponent = (await repo.getMatch('linked-opponent'))!;
    const order = (await repo.matches()).map(record => record.id);

    await repo.renamePlayer(player.id, '  Theodore  ');

    assert.deepEqual((await repo.players()).map(profile => ({ ...profile })).find(profile => profile.id === player.id), { ...player, name: 'Theodore' });
    assert.equal((await repo.players()).find(profile => profile.id === otherPlayer.id)!.name, player.name);
    for (const original of [match, unstarted, linkedOpponent]) {
      const renamed = (await repo.getMatch(original.id))!;
      assert.deepEqual(renamed, {
        ...original, revision: original.revision + 1,
        players: original.players.map(snapshot => snapshot.id === player.id ? { ...snapshot, name: 'Theodore' } : snapshot),
      });
      await assert.rejects(repo.saveMatch(original, original.revision), /changed elsewhere/);
    }
    assert.deepEqual(await repo.getMatch(unrelated.id), unrelated);
    assert.deepEqual((await repo.matches()).map(record => record.id), order);
    assert.equal(await repo.resumeId(), unrelated.id);
    const renamedMatch = (await repo.getMatch(match.id))!;
    assert.ok(reportCSV(renamedMatch).includes('Theodore'));
    assert.equal(playerPerformance([renamedMatch], 'Theodore', 'All matches').pointCount, 1);
    const backup = parseBackup(await repo.backup());
    assert.equal(backup.players.find(profile => profile.id === player.id)!.name, 'Theodore');
    assert.equal(backup.matches.find(record => record.id === linkedOpponent.id)!.players[1].name, 'Theodore');
  } finally { db.close(); }
});

test('Player renaming validates trimmed names and supports a profile with no matches', async () => {
  const { db, repo } = await memory();
  try {
    await repo.importNew(JSON.stringify({ schemaVersion: 1, application: 'tennis-tracker', exportedAt: player.createdAt, players: [player], matches: [] }));
    for (const name of ['', ' \n\t ', 'a'.repeat(81)]) {
      await assert.rejects(repo.renamePlayer(player.id, name), /between 1 and 80/);
    }
    assert.deepEqual((await repo.players()).map(profile => ({ ...profile })), [player]);
    await assert.rejects(repo.renamePlayer('missing-player', 'Theodore'), /no longer exists/);
    await repo.renamePlayer(player.id, ` ${'a'.repeat(80)} `);
    assert.equal((await repo.players())[0]!.name, 'a'.repeat(80));
    assert.equal((await repo.players())[0]!.createdAt, player.createdAt);
    assert.deepEqual(await repo.matches(), []);
  } finally { db.close(); }
});

test('A failed player rename rolls back the profile and every match revision', async () => {
  const { db, repo } = await memory();
  try {
    const first = await repo.createMatch(fixture(), player);
    const second = await repo.createMatch({ ...fixture('second-match'), updatedAt: '2026-11-03T12:00:00.000Z' }, null);
    db.exec("CREATE TRIGGER prevent_match_rename BEFORE UPDATE ON matches WHEN OLD.id = 'second-match' BEGIN SELECT RAISE(ABORT, 'rename failure'); END");
    await assert.rejects(repo.renamePlayer(player.id, 'Theodore'), /rename failure/);
    assert.deepEqual((await repo.players()).map(profile => ({ ...profile })), [player]);
    assert.deepEqual(await repo.getMatch(first.id), first);
    assert.deepEqual(await repo.getMatch(second.id), second);
    assert.equal(await repo.resumeId(), second.id);
    db.exec('DROP TRIGGER prevent_match_rename');
    await repo.renamePlayer(player.id, 'Theodore');
    assert.equal((await repo.getMatch(first.id))!.revision, first.revision + 1);
    assert.equal((await repo.getMatch(second.id))!.players[0].name, 'Theodore');
  } finally { db.close(); }
});

test('Player deletion removes owned records and backups while preserving another owner and resume pointer', async () => {
  const { db, repo } = await memory();
  try {
    const match = await repo.createMatch({
      ...fixture(), firstServer: 0, timingStartedAt: player.createdAt, matchNotes: 'Private match notes.',
      events: [{ id: 'point-1', type: 'point', input: { type: 'winner-only', winner: 0 } }],
      draft: { ...emptyDraft(), observations: { ...emptyDraft().observations, notes: 'Private draft notes.' } },
    }, player);
    const unstarted = await repo.createMatch({ ...fixture('unstarted'), firstServer: null, timingStartedAt: null }, null);
    const otherPlayer = { ...player, id: 'player-2' };
    const other = await repo.createMatch({
      ...fixture('other-match'), players: [{ id: otherPlayer.id, name: otherPlayer.name }, { id: player.id, name: player.name }],
    }, otherPlayer);

    await repo.deletePlayer(player.id);

    assert.equal(await repo.getMatch(match.id), null);
    assert.equal(await repo.getMatch(unstarted.id), null);
    assert.deepEqual(await repo.getMatch(other.id), other);
    assert.equal(await repo.resumeId(), other.id);
    const backup = parseBackup(await repo.backup());
    assert.deepEqual(backup.players, [otherPlayer]);
    assert.deepEqual(backup.matches, [other]);
    await repo.deletePlayer(player.id);
    assert.equal(await repo.resumeId(), other.id);

    const emptyPlayer = { ...player, id: 'empty-player', name: 'No matches yet' };
    await repo.importNew(JSON.stringify({ schemaVersion: 1, application: 'tennis-tracker', exportedAt: player.createdAt, players: [emptyPlayer], matches: [] }));
    await repo.deletePlayer(emptyPlayer.id);
    assert.deepEqual((await repo.players()).map(profile => ({ ...profile })), [otherPlayer]);
    assert.deepEqual(await repo.matches(), [other]);
    assert.equal(await repo.resumeId(), other.id);
  } finally { db.close(); }
});

test('Player deletion rolls back on failure and clears an owned resume pointer only after success', async () => {
  const { db, repo } = await memory();
  try {
    const match = await repo.createMatch(fixture(), player);
    const second = await repo.createMatch(fixture('second-match'), null);
    db.exec("CREATE TRIGGER prevent_player_delete BEFORE DELETE ON players BEGIN SELECT RAISE(ABORT, 'delete failure'); END");
    await assert.rejects(repo.deletePlayer(player.id), /delete failure/);
    assert.deepEqual((await repo.players()).map(profile => ({ ...profile })), [player]);
    assert.deepEqual(await repo.getMatch(match.id), match);
    assert.deepEqual(await repo.getMatch(second.id), second);
    assert.equal(await repo.resumeId(), second.id);
    db.exec('DROP TRIGGER prevent_player_delete');

    await repo.deletePlayer(player.id);

    assert.deepEqual(await repo.players(), []);
    assert.deepEqual(await repo.matches(), []);
    assert.equal(await repo.resumeId(), null);
    await assert.rejects(repo.saveMatch(match, match.revision), /changed elsewhere/);
    await assert.rejects(repo.createMatch(fixture('late-match'), null), /Select a saved player/);
    await repo.deletePlayer(player.id);
    assert.equal(await repo.resumeId(), null);
  } finally { db.close(); }
});

test('Failed match creation rolls back the profile insert and leaves existing matches intact', async () => {
  const { db, repo } = await memory();
  try {
    await repo.createMatch(fixture(), player);
    const secondPlayer = { ...player, id: 'player-2', name: 'Sam' };
    const duplicate = { ...fixture(), players: [{ id: secondPlayer.id, name: secondPlayer.name }, { id: null, name: 'Opponent' }] } as MatchRecord;
    await assert.rejects(repo.createMatch(duplicate, secondPlayer));
    assert.equal((await repo.players()).length, 1);
    assert.equal((await repo.matches()).length, 1);
  } finally { db.close(); }
});

test('Backup restoration is complete, skips identical copies, and preserves conflicting local records', async () => {
  const source = await memory(); const target = await memory();
  try {
    const record = await source.repo.createMatch(fixture(), player);
    const backup = await source.repo.backup();
    assert.equal(parseBackup(backup).matches.length, 1);
    assert.equal((await target.repo.previewImport(backup)).newMatches, 1);
    await target.repo.importNew(backup);
    assert.deepEqual(await target.repo.getMatch(record.id), record);
    const repeated = await target.repo.importNew(backup);
    assert.equal(repeated.identical, 1); assert.equal(repeated.newMatches, 0);
    await target.repo.saveMatch({ ...record, group: 'Keep my correction' }, record.revision);
    const conflict = await target.repo.importNew(backup);
    assert.equal(conflict.conflicts, 1);
    assert.equal((await target.repo.getMatch(record.id))!.group, 'Keep my correction');
  } finally { source.db.close(); target.db.close(); }
});

test('A malformed or internally invalid backup writes nothing', async () => {
  const { db, repo } = await memory();
  try {
    await assert.rejects(repo.importNew('{broken'));
    const backup = { schemaVersion: 1, application: 'tennis-tracker', exportedAt: player.createdAt, players: [player], matches: [{ ...fixture(), events: [{ id: 'bad', type: 'point', input: { type: 'ending', actor: 0, ending: 'winner' } }] }] };
    await assert.rejects(repo.importNew(JSON.stringify(backup)));
    assert.equal((await repo.players()).length, 0); assert.equal((await repo.matches()).length, 0);
  } finally { db.close(); }
});

test('A database from a newer schema version is not silently modified', async () => {
  const db = new DatabaseSync(':memory:'); db.exec('PRAGMA user_version=2');
  try { await assert.rejects(new MatchRepository(adapter(db)).initialize(), /newer app version/); }
  finally { db.close(); }
});

test('Backup validation rejects impossible dates and inconsistent serve drafts', async () => {
  const { db, repo } = await memory();
  try {
    const invalidDate = fixture(); invalidDate.date = '2026-02-31';
    await assert.rejects(repo.createMatch(invalidDate, player), /match date/);
    const invalidDraft = fixture(); invalidDraft.draft.observations = { ...emptyDraft().observations, firstServe: 'in', secondServe: 'in' };
    await assert.rejects(repo.createMatch(invalidDraft, player), /Inconsistent draft/);
    assert.equal((await repo.players()).length, 0);
  } finally { db.close(); }
});

test('CSV preserves notes and raw points, formats tennis scores and treats formula inputs as text', () => {
  const match = fixture();
  match.matchNotes = 'Hit <targets> early.\nTry more depth.';
  match.players[1].name = '=1+1';
  match.events = [
    { id: 'a', type: 'point', input: { type: 'winner-only', winner: 0 } },
    { id: 'b', type: 'point', input: { type: 'ending', actor: 0, ending: 'winner', stroke: 'forehand', observations: { ...emptyDraft().observations, notes: '<script>private</script>' } } },
  ];
  match.events = [...match.events, { id: 'c', type: 'point', input: { type: 'winner-only', winner: 1 } }];
  const csv = reportCSV(match);
  const rows = csv.split('\r\n');
  assert.ok(rows[0]!.endsWith('"Tennis score before","Unforced error type","First serve fault type","Second serve fault type"'));
  assert.ok(rows[3]!.includes('"0-0","2-0"'));
  assert.ok(rows[3]!.endsWith('"30–0","","",""'));
  assert.ok(csv.includes('<script>private</script>'));
  match.players[0].name = '=1+1';
  assert.ok(reportCSV(match).includes("'=1+1")); assert.ok(csv.includes('Forehand'));
});

test('A season of detailed matches restores from compact and older indented backups', async () => {
  const source = await memory();
  const target = await memory();
  try {
    const events = Array.from({ length: 120 }, (_, index) => {
      const game = Math.floor(index / 4);
      const actualServer = game % 2 as 0 | 1;
      // Ten games per set, 6–4, 4–6, 6–4.
      const actor = game % 10 < 8 ? actualServer : Math.floor(game / 10) % 2 as 0 | 1;
      return {
        id: String(index).padStart(36, '0'), type: 'point', recordedAt: player.createdAt,
        input: { type: 'ending', actor, actualServer, ending: 'winner', stroke: 'forehand',
          observations: { ...emptyDraft().observations, firstServe: 'in', returnResult: 'in', returnStroke: 'backhand' } },
      } as const;
    });
    for (let i = 0; i < 250; i++) {
      await source.repo.createMatch({
        ...fixture('season-' + i), mode: 'detailed', format: presets['normal-best-of-three'], events,
        matchNotes: 'Ștefan 🎾', serverOrderSwitched: true,
      }, i === 0 ? player : null);
    }
    const text = await source.repo.backup();
    const legacy = JSON.stringify(JSON.parse(text), null, 2);
    assert.ok(Buffer.byteLength(legacy) > 20_000_000);
    assert.ok(Buffer.byteLength(text) < 16_000_000);
    assert.equal(parseBackup(legacy).matches.length, 250);
    assert.equal((await target.repo.importNew(text)).newMatches, 250);
    const restored = await target.repo.getMatch('season-249');
    assert.deepEqual(restored, await source.repo.getMatch('season-249'));
    assert.equal(replayMatch(restored!.format, 0, restored!.events).score.winner, 0);

    source.db.prepare("UPDATE matches SET payload = ? WHERE id = 'season-249'").run('broken');
    const reopened = new MatchRepository(adapter(source.db));
    await reopened.initialize();
    assert.equal(await reopened.resumeId(), 'season-249');
    const { parts, issues } = await reopened.backupParts();
    assert.equal(issues.length, 1);
    assert.equal(issues[0]!.row.id, 'season-249');
    assert.equal(parseBackup(encodeBackup(parts[0]!)).matches.length, 249);
  } finally { source.db.close(); target.db.close(); }
});

test('A damaged active match leaves the rest of the library available for recovery', async () => {
  const { db, repo } = await memory();
  try {
    const good = await repo.createMatch(fixture('ok'), player);
    const bad = await repo.createMatch(fixture('bad'), null);
    db.prepare("UPDATE matches SET payload = ? WHERE id = 'bad'").run('{broken');
    assert.equal(await repo.resumeId(), 'bad');
    assert.deepEqual(await repo.matches(), [good]);
    await assert.rejects(repo.backup(), /unreadable/);
    const { parts, issues } = await repo.backupParts();
    const text = encodeBackup(parts[0]!);
    const partial = parseBackup(text);
    assert.deepEqual(partial.matches, [good]);
    assert.deepEqual((await repo.previewImport(text)).part, { number: 1, total: 1, excluded: 1 });
    const recovery = recoveryFile(issues, player.createdAt);
    assert.equal(JSON.parse(recovery).issues[0].row.payload, '{broken');
    await assert.rejects(repo.importNew(recovery), /manual repair/);
    await assert.rejects(repo.renamePlayer(player.id, 'Renamed'), /unreadable/);
    await assert.rejects(repo.deletePlayer(player.id), /unreadable/);
    assert.deepEqual((await repo.players()).map(row => ({ ...row })), [player]);
    const incoming = JSON.stringify({ ...partial, matches: [bad, fixture('other')] });
    const preview = await repo.previewImport(incoming);
    assert.equal(preview.newMatches, 1);
    assert.equal(preview.conflicts, 1);
    assert.deepEqual(await repo.importNew(incoming), preview);
    assert.deepEqual((await repo.library()).issues, issues);
    assert.equal(await repo.resumeId(), 'bad');
    db.prepare("UPDATE matches SET payload = ? WHERE id = 'bad'").run(JSON.stringify(bad));
    const repaired = await repo.library();
    assert.deepEqual(repaired.issues, []);
    assert.equal(repaired.matches.length, 3);
  } finally { db.close(); }
});

test('Future versions, inconsistent indexes and unreadable profiles stay separate from valid backups', async () => {
  const { db, repo } = await memory();
  try {
    await repo.createMatch(fixture('newer'), player);
    await repo.createMatch(fixture('changed'), null);
    const other = { ...player, id: 'p2' };
    const match = fixture('missing');
    match.players[0].id = other.id;
    await repo.createMatch(match, other);
    db.exec(`
      UPDATE matches SET payload = '{"schemaVersion":2}' WHERE id = 'newer';
      UPDATE matches SET revision = 4 WHERE id = 'changed';
      UPDATE players SET name = '' WHERE id = 'p2';
    `);
    const { parts, issues } = await repo.backupParts();
    assert.deepEqual(Object.fromEntries(issues.map(i => [i.row.id, i.reason])),
      { newer: 'newer', changed: 'invalid', p2: 'invalid', missing: 'profile' });
    const saved = parseBackup(encodeBackup(parts[0]!));
    assert.deepEqual(saved.players, [player]);
    assert.deepEqual(saved.matches, []);
    assert.equal(saved.part!.excluded, 4);
    const conflict = await repo.importNew(JSON.stringify({ ...saved, players: [other], matches: [{ ...match, id: 'another' }] }));
    assert.equal(conflict.conflicts, 2);
    assert.equal(conflict.newMatches, 0);
    assert.deepEqual((await repo.library()).issues, issues);
    db.exec('DROP TABLE matches');
    await assert.rejects(repo.library(), /no such table/);
    await assert.rejects(repo.backupParts(), /no such table/);
  } finally { db.close(); }
});

test('Numbered files restore independently and in reverse order, preserving profiles, drafts and notes', async () => {
  const target = await memory();
  try {
    const sample = fixture();
    sample.revision = 1;
    sample.serverOrderSwitched = true;
    sample.mode = 'detailed';
    sample.draft.serveStep = 'second-serve';
    sample.draft.observations = { ...sample.draft.observations, firstServe: 'fault', notes: 'Ștefan 🎾' };
    sample.matchNotes = '風'.repeat(4000);
    const matches = Array.from({ length: 1300 }, (_, i) => ({ ...sample, id: 'match-' + i }));
    const unused = { ...player, id: 'unused' };
    const parts = planBackup([player, unused], matches, 0);
    assert.equal(parts.length, 2);
    for (const part of parts.reverse()) {
      const text = encodeBackup(part);
      assert.equal(utf8Size(text), Buffer.byteLength(text));
      assert.ok(Buffer.byteLength(text) <= 16_000_000);
      const parsed = parseBackup(text);
      assert.ok(parsed.players.some(p => p.id === player.id));
      const result = await target.repo.importNew(text);
      assert.equal(result.newMatches, part.matches.length);
      assert.equal((await target.repo.importNew(text)).identical, part.matches.length);
      assert.deepEqual(await target.repo.getMatch(part.matches[0]!.id), part.matches[0]);
    }
    const saved = await target.repo.library();
    assert.deepEqual(saved.issues, []);
    assert.equal(saved.matches.length, matches.length);
    assert.deepEqual(new Set(saved.players.map(p => p.id)), new Set([player.id, unused.id]));
  } finally { target.db.close(); }
});

test('Backup limits cover record counts, oversized single matches, Unicode and malformed part numbers', () => {
  const players = Array.from({ length: maxRecordsPerPart + 1 }, (_, i) => ({ ...player, id: 'p' + i }));
  const parts = planBackup(players, [], 0);
  assert.deepEqual(parts.map(p => parseBackup(encodeBackup(p)).players.length), [maxRecordsPerPart, 1]);
  const invalid = { ...parts[0], part: { number: 3, total: 2, excluded: 0 } };
  assert.throws(() => parseBackup(JSON.stringify(invalid)), /part information/);
  const oversized = { ...fixture(), matchNotes: 'a'.repeat(maxImportBytes) };
  assert.throws(() => planBackup([player], [oversized], 0), /single match/);
  assert.throws(() => parseBackup('🎾'.repeat(maxImportBytes / 4 + 1)), /40 MB/);
});

test('Restore rejects malformed actions even when undone, reports their location and writes nothing', async () => {
  const { db, repo } = await memory();
  try {
    const existing = await repo.createMatch(fixture('kept'), player);
    const baseline = await repo.library();
    const correction = { games: [3, 0], points: [0, 0], nextServer: 1 };
    const badActions = [
      { type: 'lifecycle', action: { type: 'pause' } },
      { type: 'lifecycle', action: { type: 'retire', player: 2 } },
      ...[[3], [0, 1, 2], null, '00', [0, -1], [0, 1.5], [0, Number.MAX_SAFE_INTEGER + 1]].flatMap(pair =>
        ['games', 'points'].map(key => ({ type: 'correction', correction: { ...correction, [key]: pair }, reason: 'Private' }))),
      { type: 'correction', correction, reason: 42 },
      { type: 'point', input: { type: 'winner-only', winner: 2 } },
      { type: 'point', input: { type: 'ace', actor: 1, observations: { notes: 'Private' } } },
      { type: 'edit-point', targetId: 'a', input: { type: 'ending', actor: 0, ending: 'winner', stroke: 'Private' } },
      { type: 'edit-point', targetId: 'a', input: { type: 'winner-only', winner: 1 }, inferredServers: [{ id: 'z', server: 3 }] },
      { type: 'delete-point', targetId: 1 }, { type: 'unexpected' },
    ];
    for (const action of badActions) {
      for (const undone of [false, true]) {
        const events = [{ type: 'point', id: 'a', input: { type: 'winner-only', winner: 0 } }, { id: 'b', ...action },
          ...(undone ? [{ type: 'undo', id: 'c', targetId: 'b' }] : [])];
        const json = JSON.stringify({ schemaVersion: 1, application: 'tennis-tracker', exportedAt: player.createdAt,
          players: [player, { ...player, id: 'new' }], matches: [fixture('valid'), { ...fixture('bad'), events }] });
        for (const operation of [repo.previewImport.bind(repo), repo.importNew.bind(repo)]) {
          await assert.rejects(operation(json), (error: Error) => {
            assert.match(error.message, /Match 2.*Action 2/);
            assert.doesNotMatch(error.message, /Private|Alex|Jamie/);
            return true;
          });
        }
      }
    }
    assert.deepEqual(await repo.library(), baseline);
    assert.equal(await repo.resumeId(), existing.id);
  } finally { db.close(); }
});

test('Replay errors refer to the original backup position after an undo', () => {
  const events = [
    { type: 'point', id: 'a', input: { type: 'winner-only', winner: 0 } },
    { type: 'undo', id: 'b', targetId: 'a' },
    { type: 'lifecycle', id: 'c', action: { type: 'resume' } },
  ];
  const json = JSON.stringify({ schemaVersion: 1, application: 'tennis-tracker', exportedAt: player.createdAt,
    players: [player], matches: [{ ...fixture(), events }] });
  assert.throws(() => parseBackup(json), /Match 1.*Action 3.*suspended/);
});

test('A failed SQLite write retries the same prepared action once, even if notification then fails', async () => {
  const { db, repo } = await memory();
  try {
    const match = await repo.createMatch(fixture(), player);
    db.exec("CREATE TRIGGER fail_write BEFORE UPDATE ON matches BEGIN SELECT RAISE(ABORT, 'interrupted'); END");
    let preparations = 0, notifications = 0;
    const result = await saveChange(repo, match, previous => {
      preparations++;
      return { ...previous, events: [{ type: 'point', id: 'point-' + preparations, input: { type: 'winner-only', winner: 1 } }] };
    }, () => { notifications++; throw new Error('Notification failure'); });
    assert.equal(result.kind, 'write-failed');
    assert.equal((await repo.getMatch(match.id))!.events.length, 0);
    assert.equal(notifications, 0);
    db.exec('DROP TRIGGER fail_write');
    const retried = await result.retry();
    assert.equal(retried.kind, 'saved');
    assert.match(retried.warning!, /Changes saved/);
    assert.equal('retry' in retried, false);
    assert.equal(preparations, 1);
    assert.equal(notifications, 1);
    assert.deepEqual((await repo.getMatch(match.id))!.events.map(e => e.id), ['point-1']);
    assert.equal((await result.retry()).kind, 'conflict');
    assert.equal((await repo.getMatch(match.id))!.revision, match.revision + 1);
  } finally { db.close(); }
});

test('Invalid data, newer revisions and deleted matches cannot trigger a blind retry', async () => {
  const { db, repo } = await memory();
  try {
    const first = await repo.createMatch(fixture(), player);
    let notified = false;
    const notify = () => { notified = true; };
    const rejected = await saveChange(repo, first, () => { throw new Error('Check the score'); }, notify);
    assert.deepEqual(rejected, { kind: 'invalid', message: 'Check the score' });
    const invalid = await saveChange(repo, first, old => ({ ...old, date: '2026-02-30' }), notify);
    assert.equal(invalid.kind, 'invalid');
    const newer = await repo.saveMatch({ ...first, matchNotes: 'More recent' }, first.revision);
    const stale = await saveChange(repo, first, old => ({ ...old, matchNotes: 'Obsolete' }), notify);
    assert.equal(stale.kind, 'conflict');
    assert.equal('retry' in stale, false);
    assert.deepEqual(await repo.getMatch(first.id), newer);
    await repo.deleteMatch(newer.id, newer.revision);
    assert.equal((await saveChange(repo, newer, old => old, notify)).kind, 'conflict');
    assert.equal(await repo.getMatch(first.id), null);
    assert.equal(notified, false);
  } finally { db.close(); }
});

test('Quick shortcuts stay on device while both kinds of observations travel with a backup', async () => {
  const local = await memory(), restored = await memory();
  try {
    const { repo } = local;
    await repo.setObservationFavourites(['reset', 'calming']);
    assert.deepEqual(await repo.observationFavourites(), ['reset', 'calming']);
    await repo.createMatch({ ...fixture(), events: [
      { type: 'observation', id: 'a', side: 1, key: 'tired', active: true },
      { type: 'point', id: 'p', input: { type: 'winner-only', winner: 1,
        observations: { ...emptyDraft().observations, incidents: [['reset'], ['distress']] } } },
    ] }, player);
    const data = await repo.backup();
    await restored.repo.importNew(data);
    const match = (await restored.repo.matches())[0]!;
    const result = replayMatch(match.format, 0, match.events);
    assert.deepEqual(result.points[0]?.observations?.incidents, [['reset'], ['distress']]);
    assert.deepEqual(result.periods, [{ id: 'a', side: 1, key: 'tired', start: 0, end: null }]);
    assert.equal((await restored.repo.observationFavourites()).length, 6);
    assert.throws(() => parseBackup(data.replace('"key":"tired"', '"key":"invalid"')), /observation/);
  } finally { local.db.close(); restored.db.close(); }
});
