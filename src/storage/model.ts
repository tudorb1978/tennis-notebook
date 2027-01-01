import { activeProjection, validateHistory } from './validateHistory.ts';
import { checkBackupSize, maxRecordsPerPart, utf8Size } from './backup.ts';
import type { BackupPartInfo } from './backup.ts';
import type { MatchEvent } from '../domain/history.ts';
import { emptyObservations, validateObservations, validatePointShape } from '../domain/points.ts';
import type { RecordingExtras } from '../domain/pointDetails.ts';
import type { PointInput, PointObservations } from '../domain/points.ts';
import { validateFormat } from '../domain/scoring.ts';
import type { MatchFormat, Side } from '../domain/scoring.ts';
import { isMatchDate } from '../domain/matchDates.ts';
import { serveEntrySteps } from '../domain/serveEntry.ts';
import type { StoredServeEntryStep } from '../domain/serveEntry.ts';

export interface PlayerProfile { id: string; name: string; createdAt: string }
export interface PlayerSnapshot { id: string | null; name: string }
export type RecordingMode = 'score' | 'endings' | 'detailed';
export const matchNotesMaxLength = 4000;
export interface PendingEnding { actor: Side; ending: 'winner' | 'unforced-error' | 'forced-error' }
export interface MatchDraft {
  revisingPointId?: string;
  observations: PointObservations;
  pending: PendingEnding | { winner: Side } | null;
  actualServer?: Side | null;
  serveStep?: StoredServeEntryStep;
  finishing?: { input: PointInput; recordedAt: string; skippedExtras?: RecordingExtras };
}
interface MatchDetails {
  schemaVersion: 1;
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  players: [PlayerSnapshot, PlayerSnapshot];
  date: string;
  group: string;
  eventId?: string;
  round: string;
  venue: string;
  surface: string;
  courtSetting?: '' | 'Indoor' | 'Outdoor';
  conditions: string;
  matchNotes?: string;
  format: MatchFormat;
  mode: RecordingMode;
  extras?: RecordingExtras;
  skippedExtras?: RecordingExtras;
  serverOrderSwitched?: boolean;
  confirmedServerFor?: string;
  events: readonly MatchEvent[];
  draft: MatchDraft;
}
export interface StartedMatchRecord extends MatchDetails { firstServer: Side; timingStartedAt?: string }
export interface UnstartedMatchRecord extends MatchDetails { firstServer: null; timingStartedAt: null }
export type MatchRecord = StartedMatchRecord | UnstartedMatchRecord;
export function emptyDraft(): MatchDraft { return { observations: emptyObservations(), pending: null }; }
export interface Backup { schemaVersion: 1; application: 'tennis-tracker'; part?: BackupPartInfo; exportedAt: string; players: PlayerProfile[]; matches: MatchRecord[] }

function object(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a record.');
}
function validateExtras(value: unknown) {
  if (value === undefined) return;
  object(value);
  if (typeof value.rallyLength !== 'boolean' || typeof value.errorDirection !== 'boolean') throw new Error('Invalid recording options.');
  if (value.serveFaults !== undefined && typeof value.serveFaults !== 'boolean') throw new Error('Invalid serve fault option.');
}
function text(value: unknown, max: number, required = false): asserts value is string {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new Error('Invalid text in saved data.');
}
function id(value: unknown): asserts value is string { text(value, 100, true); if (!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/.test(value)) throw new Error('Invalid record identifier.'); }
function timestamp(value: unknown): void { text(value, 40, true); if (!Number.isFinite(Date.parse(value))) throw new Error('Invalid saved timestamp.'); }
export function validatePlayer(value: unknown): asserts value is PlayerProfile {
  object(value); id(value.id); text(value.name, 80, true); timestamp(value.createdAt);
}
export function validateMatch(value: unknown, purpose: 'read' | 'active' = 'read'): asserts value is MatchRecord {
  object(value);
  if (value.schemaVersion !== 1) throw new Error('Unsupported match version.');
  id(value.id); timestamp(value.createdAt); timestamp(value.updatedAt);
  if (!Number.isSafeInteger(value.revision) || (value.revision as number) < 0) throw new Error('Invalid match revision.');
  if (!Array.isArray(value.players) || value.players.length !== 2) throw new Error('A match needs two sides.');
  for (const player of value.players) { object(player); if (player.id !== null) id(player.id); text(player.name, 80, true); }
  if (value.players[0].id === null) throw new Error('The tracked player needs a profile.');
  text(value.date, 10, true);
  if (!isMatchDate(value.date)) throw new Error('Invalid match date.');
  for (const key of ['group', 'round', 'venue', 'surface', 'conditions']) text(value[key], 200);
  if (value.matchNotes !== undefined) text(value.matchNotes, matchNotesMaxLength);
  if (value.eventId !== undefined) text(value.eventId, 250, true);
  if (value.courtSetting !== undefined && value.courtSetting !== '' && value.courtSetting !== 'Indoor' && value.courtSetting !== 'Outdoor') {
    throw new Error('Invalid court setting.');
  }
  if (!['score', 'endings', 'detailed'].includes(value.mode as string)) throw new Error('Invalid recording mode.');
  validateExtras(value.extras);
  validateExtras(value.skippedExtras);
  if (value.serverOrderSwitched !== undefined && typeof value.serverOrderSwitched !== 'boolean') {
    throw new Error('Invalid service order setting.');
  }
  if (!Array.isArray(value.events) || value.events.length > 20000) throw new Error('Invalid match history.');
  if (value.confirmedServerFor !== undefined) text(value.confirmedServerFor, 200, true);
  object(value.draft); object(value.draft.observations);
  if (value.draft.revisingPointId !== undefined) {
    text(value.draft.revisingPointId, 200, true);
    if (value.firstServer === null) throw new Error('No previous point to revisit.');
  }
  if (value.draft.serveStep !== undefined && !serveEntrySteps.includes(value.draft.serveStep as StoredServeEntryStep)) {
    throw new Error('Invalid serve entry step.');
  }
  if (value.draft.actualServer !== undefined && value.draft.actualServer !== null && value.draft.actualServer !== 0 && value.draft.actualServer !== 1) {
    throw new Error('Invalid server for the pending point.');
  }
  if (value.draft.pending !== null) {
    object(value.draft.pending);
    if ('winner' in value.draft.pending) {
      if (value.draft.pending.winner !== 0 && value.draft.pending.winner !== 1) throw new Error('Invalid pending point winner.');
    } else if (![0, 1].includes(value.draft.pending.actor as number) || !['winner', 'unforced-error', 'forced-error'].includes(value.draft.pending.ending as string)) {
      throw new Error('Invalid pending stroke.');
    }
  }
  const match = value as unknown as MatchRecord;
  if (value.draft.finishing !== undefined) {
    object(value.draft.finishing);
    validateExtras(value.draft.finishing.skippedExtras);
    const { input, recordedAt } = match.draft.finishing!;
    timestamp(recordedAt);
    validatePointShape(input);
    if (input.observations) validateObservations(input.observations);
    if (match.firstServer === null || match.mode === 'score') throw new Error('Invalid pending point details.');
  }
  const obs = match.draft.observations;
  if (obs.secondServe !== 'unknown' && obs.firstServe !== 'fault') throw new Error('Inconsistent draft serve observations.');
  validateObservations(obs);
  if (obs.secondServe === 'fault') throw new Error('A double fault must be recorded as a completed point.');
  if (match.firstServer === null) {
    if (match.timingStartedAt !== null || match.events.length !== 0) throw new Error('A match must be started before recording play.');
    validateFormat(match.format);
  } else {
    if (match.timingStartedAt !== undefined) timestamp(match.timingStartedAt);
    const projection = purpose === 'active' ? activeProjection(match) : validateHistory(match);
    if (match.draft.revisingPointId !== undefined) {
      const last = projection.pointEntries.at(-1);
      if (!last || last.id !== match.draft.revisingPointId || last.point.server !== match.draft.actualServer) {
        throw new Error('The previous point no longer matches the saved draft.');
      }
    }
  }
}

export function parseBackup(input: string): Backup {
  checkBackupSize(utf8Size(input));
  try {
    let value: unknown;
    try { value = JSON.parse(input); } catch { throw new Error('Incomplete or invalid JSON file.'); }
    object(value);
    if (value.application === 'tennis-notebook-recovery') {
      throw new Error('This is a recovery file for manual repair. Choose a records backup instead.');
    }
    if (value.part !== undefined) {
      object(value.part);
      const { number, total, excluded } = value.part;
      if (typeof number !== 'number' || typeof total !== 'number' || typeof excluded !== 'number' ||
        ![number, total, excluded].every(Number.isSafeInteger) || number < 1 || number > total || excluded < 0) {
        throw new Error('Invalid backup part information.');
      }
    }
    // Keep the original marker so backups made before the rename still open.
    if (value.application !== 'tennis-tracker' || value.schemaVersion !== 1) throw new Error('Unsupported backup format.');
    timestamp(value.exportedAt);
    if (!Array.isArray(value.players) || !Array.isArray(value.matches) || value.players.length > maxRecordsPerPart || value.matches.length > maxRecordsPerPart) throw new Error('Invalid backup contents.');
    const ids = new Set<string>();
    for (const player of value.players) { validatePlayer(player); if (ids.has(player.id)) throw new Error('Duplicate player ID.'); ids.add(player.id); }
    const matchIds = new Set<string>();
    for (const [index, match] of value.matches.entries()) {
      try { validateMatch(match); }
      catch (error) {
        throw new Error(`Match ${index + 1} is invalid. ${error instanceof Error ? error.message : ''}`);
      }
      if (matchIds.has(match.id)) throw new Error('Duplicate match ID.'); matchIds.add(match.id);
      if (!ids.has(match.players[0].id!)) throw new Error('A tracked player profile is missing from the backup.');
    }
    return value as unknown as Backup;
  } catch (error) {
    throw new Error(`Cannot restore this backup: ${error instanceof Error ? error.message : 'invalid file'}`);
  }
}
