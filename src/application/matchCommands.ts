import { activeProjection } from '../storage/validateHistory.ts';
import { prepareAppend, undoLast } from '../domain/history.ts';
import type { MatchEvent } from '../domain/history.ts';
import { decidePoint } from '../domain/pointDecision.ts';
import { clearReturn, doubleFaultObservations } from '../domain/points.ts';
import type { PointInput, PointObservations, Stroke } from '../domain/points.ts';
import { presets } from '../domain/presets.ts';
import type { PresetId } from '../domain/presets.ts';
import { other } from '../domain/scoring.ts';
import type { MatchScore, ScoreCorrection, Side } from '../domain/scoring.ts';
import { effectiveServer } from '../domain/serviceOrder.ts';
import { answerServeEntry, previousServeEntryStep, serveEntryStep, skipServeEntry, skipToWinner } from '../domain/serveEntry.ts';
import type { MatchGroup } from '../storage/matchGroups.ts';
import { emptyDraft } from '../storage/model.ts';
import type { MatchDraft, MatchRecord, PlayerProfile, RecordingMode, StartedMatchRecord, UnstartedMatchRecord } from '../storage/model.ts';

export type SavedMatchDetails = Pick<MatchRecord, 'group' | 'date' | 'round' | 'venue' | 'surface' | 'courtSetting' | 'conditions'>;
export type MatchDetails = Required<SavedMatchDetails>;
export type MatchDetailsValues = MatchDetails & { opponent: string };
export interface SetupValues extends MatchDetails {
  playerId: string;
  playerName: string;
  opponent: string;
  preset: PresetId;
  mode: RecordingMode;
}
export interface CommandRuntime {
  id(): string;
  now(): string;
}

export function matchDetailsFrom(values: SavedMatchDetails): MatchDetails {
  return {
    group: values.group.trim(),
    date: values.date.trim(),
    round: values.round.trim(),
    venue: values.venue.trim(),
    surface: values.surface.trim(),
    courtSetting: values.courtSetting ?? '',
    conditions: values.conditions.trim(),
  };
}

export function canRecordMatch(status: MatchScore['status'] | undefined): boolean {
  return status === 'in-progress' || status === 'suspended';
}

export function setupFormat(id: PresetId, event: MatchGroup | null) {
  return event?.latest.format.id === id ? event.latest.format : presets[id];
}

/** Construct the same saved record regardless of the form or layout that supplied the values. */
export function createMatch(values: SetupValues, players: readonly PlayerProfile[], setupEvent: MatchGroup | null, runtime: CommandRuntime): {
  match: UnstartedMatchRecord;
  newPlayer: PlayerProfile | null;
} {
  const name = values.playerId ? players.find(player => player.id === values.playerId)?.name : values.playerName.trim();
  if (!name || !values.opponent.trim()) throw new Error('Enter a name for each player.');
  const now = runtime.now();
  const newPlayer = values.playerId ? null : { id: runtime.id(), name, createdAt: now };
  const ownerId = values.playerId || newPlayer!.id;
  const details = matchDetailsFrom(values);
  const eventId = setupEvent?.key ?? (details.group ? `event:${runtime.id()}` : undefined);
  const match: UnstartedMatchRecord = {
    schemaVersion: 1, id: runtime.id(), revision: 0, createdAt: now, updatedAt: now, timingStartedAt: null,
    players: [{ id: ownerId, name }, { id: null, name: values.opponent.trim() }], ...details, ...(eventId ? { eventId } : {}),
    format: setupFormat(values.preset, setupEvent),
    firstServer: null, mode: values.mode, events: [], draft: emptyDraft(),
  };
  return { match, newPlayer };
}

export function appendMatchEvent(match: MatchRecord, event: MatchEvent, clearDraft = false): MatchRecord {
  if (match.firstServer === null) throw new Error('Start the match before recording play.');
  const savedOrder = clearDraft ? preserveLegacyServerOrder(match) : match;
  const next = { ...savedOrder, firstServer: match.firstServer,
    events: prepareAppend(match.format, match.firstServer, match.events, event),
    draft: clearDraft ? emptyDraft() : match.draft };
  activeProjection(next);
  return next;
}

export function undoMatch(match: MatchRecord, id: string): MatchRecord {
  if (match.firstServer === null) throw new Error('Start the match before recording play.');
  if (!canRecordMatch(activeProjection(match).score.status)) {
    throw new Error('Finished matches cannot be undone.');
  }
  return { ...preserveLegacyServerOrder(match), events: undoLast(match.format, match.firstServer, match.events, id), draft: emptyDraft() };
}

export function changeDraftObservations(match: MatchRecord, observations: PointObservations): MatchRecord {
  return { ...match, draft: { ...match.draft, ...answerServeEntry(match.draft, observations), pending: null } };
}

export function skipDraftService(match: MatchRecord): MatchRecord {
  return { ...match, draft: { ...match.draft, ...skipServeEntry(match.draft), pending: null } };
}

export function skipDraftToWinner(match: MatchRecord): MatchRecord {
  return { ...match, draft: { ...match.draft, ...skipToWinner(match.draft), pending: null } };
}

export function revisitDraftService(match: MatchRecord, serveStep: 'first-serve' | 'return-result'): MatchRecord {
  // Just like Back, revisiting a step does not change the answers until the
  // recorder replaces one. Never reinterpret the previous saved point.
  return { ...match, draft: { ...match.draft, serveStep, pending: null } };
}

export function backDraftService(match: MatchRecord): MatchRecord {
  if (serveEntryStep(match.draft) === 'first-serve' && match.draft.lets > 0) {
    return { ...match, draft: { ...match.draft, lets: match.draft.lets - 1 } };
  }
  return { ...match, draft: { ...match.draft, serveStep: previousServeEntryStep(match.draft), pending: null } };
}

export function selectPointDetail(match: MatchRecord, pending: MatchDraft['pending']): MatchRecord {
  return { ...match, draft: { ...match.draft, pending } };
}

export function toggleDraftServer(match: MatchRecord, scheduledServer: Side): MatchRecord {
  const current = currentServer(match, scheduledServer);
  return { ...match, serverOrderSwitched: other(current) !== scheduledServer, draft: { ...match.draft, actualServer: null } };
}

/** The rules schedule a server. Switches and draft overrides describe who actually serves. */
export function currentServer(match: MatchRecord, scheduled: Side) {
  return effectiveServer(scheduled, persistentServerOrder(match, scheduled), match.draft.actualServer);
}

/** Older versions kept the selection in the current draft. Retain that choice on upgrade. */
export function persistentServerOrder(match: MatchRecord, scheduledServer?: Side): boolean {
  if (match.serverOrderSwitched !== undefined) return match.serverOrderSwitched;
  if (match.draft.actualServer == null || match.firstServer === null) return false;
  const scheduled = scheduledServer ?? activeProjection(match).score.current?.server;
  return scheduled !== undefined && match.draft.actualServer !== scheduled;
}

function preserveLegacyServerOrder(match: StartedMatchRecord): StartedMatchRecord {
  return match.serverOrderSwitched === undefined && match.draft.actualServer != null
    ? { ...match, serverOrderSwitched: persistentServerOrder(match) } : match;
}

/** Snapshot the server on each new point so later switches cannot rewrite its statistics. */
export function preparePointInput(match: MatchRecord, input: PointInput, currentScore?: MatchScore): PointInput {
  if (match.firstServer === null) throw new Error('Start the match before recording play.');
  const score = currentScore ?? activeProjection(match).score;
  if (score.status !== 'in-progress' || !score.current) throw new Error('The match is not in progress.');
  return { ...input, actualServer: input.actualServer ?? currentServer(match, score.current.server) };
}

/** The form selects an actual player; the scoring engine stores its baseline service order. */
export function correctionForServerOrder(match: MatchRecord, correction: ScoreCorrection): ScoreCorrection {
  return { ...correction, nextServer: effectiveServer(correction.nextServer, persistentServerOrder(match)) };
}

export function selectStrokeInput(match: MatchRecord, value: Stroke, allowServeStroke: boolean): PointInput | null {
  const pending = match.draft.pending;
  if (!pending || 'winner' in pending) return null;
  const shot: PointInput = { type: 'ending', ...pending, stroke: value, observations: match.draft.observations };
  if (value !== 'serve') return shot;
  if (!allowServeStroke) return null;
  const decision = decidePoint(shot, pending.actor);
  return 'input' in decision ? decision.input : null;
}

export function serviceEndingInput(match: MatchRecord, type: 'ace' | 'double-fault', pointServer: Side): PointInput {
  const obs = match.draft.observations;
  const step = serveEntryStep(match.draft);
  // Going Back leaves previous answers visible. An explicit serve ending
  // replaces those answers, including a return entered on the abandoned path.
  const observations: PointObservations = type === 'double-fault' ? doubleFaultObservations(obs)
    : match.mode === 'detailed'
      ? { ...clearReturn(obs), firstServe: step === 'second-serve' ? 'fault' : 'in', secondServe: step === 'second-serve' ? 'in' : 'unknown' }
      : clearReturn(obs);
  return { type, actor: pointServer, observations };
}
