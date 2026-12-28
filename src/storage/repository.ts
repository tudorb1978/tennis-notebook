import { defaultFavourites, validFavourites, type Incident } from '../domain/observations.ts';
import { encodeBackup, planBackup } from './backup.ts';
import type { BackupPartInfo } from './backup.ts';
import { decodeMatch, readLibrary } from './library.ts';
import type { Library, MatchRow } from './library.ts';
import { parseBackup, validateMatch, validatePlayer } from './model.ts';
import type { Backup, MatchRecord, PlayerProfile, StartedMatchRecord, UnstartedMatchRecord } from './model.ts';
import type { Side } from '../domain/scoring.ts';

export type SQLValue = string | number | null;
export interface Database {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: SQLValue[]): Promise<{ changes: number }>;
  getAllAsync<T>(sql: string, ...params: SQLValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: SQLValue[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}
export interface ImportPreview { newPlayers: number; newMatches: number; identical: number; conflicts: number; part?: BackupPartInfo }

export class MatchConflictError extends Error {}
export class InvalidMatchError extends Error {}

export class MatchRepository {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly db: Database;
  constructor(db: Database) { this.db = db; }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.queue.then(operation, operation); this.queue = next.catch(() => {}); return next;
  }
  async initialize(): Promise<void> {
    const version = await this.db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if ((version?.user_version ?? 0) > 1) throw new Error('These records were saved by a newer app version. Please update the app.');
    await this.db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    if ((version?.user_version ?? 0) === 0) await this.db.withTransactionAsync(async () => {
      await this.db.execAsync(`
        CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, createdAt TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS matches (id TEXT PRIMARY KEY NOT NULL, revision INTEGER NOT NULL, updatedAt TEXT NOT NULL, playerId TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS matches_by_player ON matches(playerId, updatedAt);
        CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY NOT NULL, value TEXT);
        PRAGMA user_version = 1;
      `);
    });
  }
  async players(): Promise<PlayerProfile[]> { return this.db.getAllAsync<PlayerProfile>('SELECT id, name, createdAt FROM players ORDER BY name COLLATE NOCASE'); }
  renamePlayer(id: string, name: string): Promise<void> {
    return this.serial(() => this.db.withTransactionAsync(async () => {
      const trimmedName = name.trim();
      if (!trimmedName || trimmedName.length > 80) throw new Error('Enter a player name between 1 and 80 characters.');
      const player = await this.db.getFirstAsync<PlayerProfile>('SELECT id, name, createdAt FROM players WHERE id = ?', id);
      if (!player) throw new Error('This player no longer exists. Reopen Settings to refresh the list.');
      const renamed = { ...player, name: trimmedName };
      validatePlayer(renamed);
      const library = await this.readRecords();
      this.assertPlayerReadable(library, id);
      await this.db.runAsync('UPDATE players SET name = ? WHERE id = ?', renamed.name, id);
      for (const match of library.matches) {
        if (!match.players.some(snapshot => snapshot.id === id && snapshot.name !== renamed.name)) continue;
        const players = match.players.map(snapshot => snapshot.id === id ? { ...snapshot, name: renamed.name } : snapshot) as MatchRecord['players'];
        await this.writeMatch({ ...match, players }, match.revision);
      }
    }));
  }
  deletePlayer(id: string): Promise<void> {
    return this.serial(() => this.db.withTransactionAsync(async () => {
      this.assertPlayerReadable(await this.readRecords(), id);
      await this.db.runAsync("DELETE FROM preferences WHERE key = 'resumeMatch' AND value IN (SELECT id FROM matches WHERE playerId = ?)", id);
      await this.db.runAsync('DELETE FROM matches WHERE playerId = ?', id);
      await this.db.runAsync('DELETE FROM players WHERE id = ?', id);
    }));
  }
  private assertPlayerReadable(library: Library, id: string) {
    if (library.issues.some(issue => (issue.kind === 'match' ? issue.row.playerId : issue.row.id) === id)) {
      throw new Error('This player has unreadable records. Keep the profile until those records are recovered.');
    }
  }
  private async readRecords(): Promise<Library> {
    const players = await this.players();
    const rows = await this.db.getAllAsync<MatchRow>('SELECT id, playerId, revision, updatedAt, payload FROM matches ORDER BY updatedAt DESC');
    return readLibrary(players, rows);
  }
  library(): Promise<Library> {
    return this.serial(async () => {
      let library!: Library;
      await this.db.withTransactionAsync(async () => { library = await this.readRecords(); });
      return library;
    });
  }
  async matches(): Promise<MatchRecord[]> {
    return (await this.library()).matches;
  }
  async getMatch(id: string): Promise<MatchRecord | null> {
    const row = await this.db.getFirstAsync<MatchRow>('SELECT id, playerId, revision, updatedAt, payload FROM matches WHERE id = ?', id);
    if (!row) return null;
    try { return decodeMatch(row, 'active'); }
    catch { throw new Error('This match cannot be read. Check Backup and restore in Settings.'); }
  }
  async observationFavourites(): Promise<readonly Incident[]> {
    const row = await this.db.getFirstAsync<{ value: string }>("SELECT value FROM preferences WHERE key = 'quickObservations'");
    if (row) {
      try {
        const keys: unknown = JSON.parse(row.value);
        if (validFavourites(keys)) return keys;
      } catch { /* A corrupt display preference should never hide matches. */ }
    }
    return defaultFavourites;
  }
  setObservationFavourites(keys: readonly Incident[]) {
    if (!validFavourites(keys)) throw new Error('Choose up to six different observations.');
    return this.serial(async () => {
      await this.db.runAsync("INSERT INTO preferences(key,value) VALUES('quickObservations',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(keys));
    });
  }
  async resumeId(): Promise<string | null> { return (await this.db.getFirstAsync<{ value: string | null }>("SELECT value FROM preferences WHERE key = 'resumeMatch'"))?.value ?? null; }
  private async writeResumeId(id: string | null): Promise<void> {
    await this.db.runAsync("INSERT INTO preferences(key,value) VALUES('resumeMatch',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", id);
  }
  setResumeId(id: string | null): Promise<void> {
    return this.serial(() => this.writeResumeId(id));
  }
  createMatch<T extends MatchRecord>(record: T, player: PlayerProfile | null): Promise<T> {
    return this.serial(async () => {
      const saved = { ...record, revision: 1 }; validateMatch(saved);
      if (player) validatePlayer(player);
      await this.db.withTransactionAsync(async () => {
        if (player) await this.db.runAsync('INSERT INTO players(id,name,createdAt) VALUES(?,?,?)', player.id, player.name, player.createdAt);
        const owner = await this.db.getFirstAsync<{ id: string }>('SELECT id FROM players WHERE id = ?', saved.players[0].id);
        if (!owner) throw new Error('Select a saved player before saving the match.');
        await this.db.runAsync('INSERT INTO matches(id,revision,updatedAt,playerId,payload) VALUES(?,?,?,?,?)', saved.id, saved.revision, saved.updatedAt, saved.players[0].id, JSON.stringify(saved));
        if (saved.firstServer !== null) await this.writeResumeId(saved.id);
      });
      return saved;
    });
  }
  startMatch(record: UnstartedMatchRecord, firstServer: Side): Promise<StartedMatchRecord> {
    const now = new Date().toISOString();
    return this.serial(async () => {
      let saved!: StartedMatchRecord;
      await this.db.withTransactionAsync(async () => {
        saved = await this.writeMatch({ ...record, firstServer, timingStartedAt: now, updatedAt: now }, record.revision);
        await this.writeResumeId(saved.id);
      });
      return saved;
    });
  }
  saveMatch<T extends MatchRecord>(record: T, expectedRevision: number): Promise<T> {
    return this.serial(() => this.writeMatch(record, expectedRevision));
  }
  private async writeMatch<T extends MatchRecord>(record: T, expectedRevision: number): Promise<T> {
    const saved = { ...record, revision: expectedRevision + 1 };
    try { validateMatch(saved, 'active'); }
    catch (error) {
      throw new InvalidMatchError(error instanceof Error ? error.message : 'Invalid match data.');
    }
    const result = await this.db.runAsync('UPDATE matches SET revision=?, updatedAt=?, payload=? WHERE id=? AND revision=?', saved.revision, saved.updatedAt, JSON.stringify(saved), saved.id, expectedRevision);
    if (result.changes !== 1) throw new MatchConflictError('This match changed elsewhere. Reload the latest version before saving.');
    return saved;
  }
  deleteMatch(id: string, expectedRevision: number): Promise<void> {
    return this.serial(() => this.db.withTransactionAsync(async () => {
      const deleted = await this.db.runAsync('DELETE FROM matches WHERE id = ? AND revision = ?', id, expectedRevision);
      if (deleted.changes === 0 && await this.db.getFirstAsync('SELECT id FROM matches WHERE id = ?', id)) {
        throw new MatchConflictError('This match changed elsewhere. Reload it before deleting.');
      }
      await this.db.runAsync("DELETE FROM preferences WHERE key = 'resumeMatch' AND value = ?", id);
    }));
  }
  async backupParts() {
    const { players, matches, issues } = await this.library();
    return { parts: planBackup(players, matches, issues.length), issues };
  }
  async backup(): Promise<string> {
    const { parts, issues } = await this.backupParts();
    if (issues.length) throw new Error('Some records are unreadable. Export readable records and recovery data separately.');
    if (parts.length !== 1) throw new Error('Save all numbered backup parts.');
    return encodeBackup(parts[0]!);
  }
  private async planImport(backup: Backup): Promise<{ players: PlayerProfile[]; matches: MatchRecord[]; preview: ImportPreview }> {
    const current = await this.readRecords();
    const currentPlayers = new Map(current.players.map(p => [p.id, p]));
    const currentMatches = new Map(current.matches.map(m => [m.id, m]));
    // Unreadable rows still own their IDs. Never overwrite them on restore.
    const blockedPlayers = new Set(current.issues.filter(i => i.kind === 'player').map(i => i.row.id));
    const blockedMatches = new Set(current.issues.filter(i => i.kind === 'match').map(i => i.row.id));
    const conflicts = new Set<string>(); const players: PlayerProfile[] = []; const matches: MatchRecord[] = [];
    let identical = 0; let conflictCount = 0;
    for (const player of backup.players) {
      if (blockedPlayers.has(player.id)) { conflicts.add(player.id); conflictCount++; continue; }
      const existing = currentPlayers.get(player.id);
      if (!existing) players.push(player);
      else if (existing.name !== player.name || existing.createdAt !== player.createdAt) { conflicts.add(player.id); conflictCount++; }
    }
    for (const match of backup.matches) {
      if (blockedMatches.has(match.id)) { conflictCount++; continue; }
      const existing = currentMatches.get(match.id);
      if (existing) {
        if (JSON.stringify({ ...existing, revision: 0 }) === JSON.stringify({ ...match, revision: 0 })) identical++;
        else conflictCount++;
      } else if (conflicts.has(match.players[0].id!)) conflictCount++;
      else matches.push(match);
    }
    return { players, matches, preview: { newPlayers: players.length, newMatches: matches.length, identical, conflicts: conflictCount, ...(backup.part ? { part: backup.part } : {}) } };
  }
  previewImport(text: string): Promise<ImportPreview> {
    return this.serial(async () => (await this.planImport(parseBackup(text))).preview);
  }
  importNew(text: string): Promise<ImportPreview> {
    return this.serial(async () => {
      const backup = parseBackup(text); let preview: ImportPreview | undefined;
      await this.db.withTransactionAsync(async () => {
        const plan = await this.planImport(backup); preview = plan.preview;
        for (const p of plan.players) await this.db.runAsync('INSERT INTO players(id,name,createdAt) VALUES(?,?,?)', p.id, p.name, p.createdAt);
        for (const match of plan.matches) {
          const saved = { ...match, revision: 1 };
          await this.db.runAsync('INSERT INTO matches(id,revision,updatedAt,playerId,payload) VALUES(?,?,?,?,?)', saved.id, 1, saved.updatedAt, saved.players[0].id, JSON.stringify(saved));
        }
      });
      return preview!;
    });
  }
}
