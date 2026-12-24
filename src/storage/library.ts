import { validateMatch, validatePlayer } from './model.ts';
import type { MatchRecord, PlayerProfile } from './model.ts';

export interface MatchRow {
  id: string;
  playerId: string;
  revision: number;
  updatedAt: string;
  payload: string;
}

export type ReadIssue =
  | { kind: 'player'; row: PlayerProfile; reason: 'invalid' }
  | { kind: 'match'; row: MatchRow; reason: 'invalid' | 'newer' | 'profile' };

export interface Library {
  players: PlayerProfile[];
  matches: MatchRecord[];
  issues: ReadIssue[];
}

class NewerMatchVersion extends Error {}

export function decodeMatch(row: MatchRow, purpose: 'read' | 'active' = 'read'): MatchRecord {
  const record: unknown = JSON.parse(row.payload);
  if (record && typeof record === 'object' && 'schemaVersion' in record &&
    typeof record.schemaVersion === 'number' && record.schemaVersion > 1) {
    throw new NewerMatchVersion();
  }
  validateMatch(record, purpose);
  if (record.id !== row.id || record.revision !== row.revision || record.players[0].id !== row.playerId) {
    throw new Error('Match details disagree with the saved index.');
  }
  return record;
}

// Isolate bad documents, never failed SQL queries. Keep the original row so
// recovery can export even invalid JSON without rewriting or discarding it.
export function readLibrary(profiles: PlayerProfile[], rows: MatchRow[]): Library {
  const library: Library = { players: [], matches: [], issues: [] };
  const owners = new Set<string>();
  for (const row of profiles) {
    try {
      validatePlayer(row);
      owners.add(row.id);
      library.players.push(row);
    } catch {
      library.issues.push({ kind: 'player', row, reason: 'invalid' });
    }
  }
  for (const row of rows) {
    try {
      const match = decodeMatch(row);
      if (owners.has(row.playerId)) library.matches.push(match);
      else library.issues.push({ kind: 'match', row, reason: 'profile' });
    } catch (error) {
      library.issues.push({ kind: 'match', row, reason: error instanceof NewerMatchVersion ? 'newer' : 'invalid' });
    }
  }
  return library;
}

export function recoveryFile(issues: ReadIssue[], exportedAt: string): string {
  return JSON.stringify({ application: 'tennis-notebook-recovery', exportedAt, issues });
}
