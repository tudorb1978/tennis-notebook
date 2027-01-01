import type { ServeFaultType, RecordingExtras } from '../domain/pointDetails.ts';
import { activeProjection } from '../storage/validateHistory.ts';
import { prepareAppend, undoLast } from '../domain/history.ts';
import type { MatchEvent, MatchProjection } from '../domain/history.ts';
import { decidePoint } from '../domain/pointDecision.ts';
import { clearReturn, doubleFaultObservations, emptyObservations } from '../domain/points.ts';
import type { PointInput, PointObservations, Stroke } from '../domain/points.ts';
import { presets, singleTieBreak } from '../domain/presets.ts';
import type { PresetId, TieBreakOptions } from '../domain/presets.ts';
import { correctCurrentStage, standaloneTieBreak } from '../domain/scoring.ts';
import type { MatchFormat, MatchScore, ScoreCorrection, Side } from '../domain/scoring.ts';
import { effectiveServer, scheduledAfterAdjustment } from '../domain/serviceOrder.ts';
import { answerServeEntry, clearFirstFault, previousServeEntryStep, serveInObservations, skipServeEntry, skipToLastShot } from '../domain/serveEntry.ts';
import type { ServiceEnding } from '../domain/serveEntry.ts';
import type { MatchGroup } from '../storage/matchGroups.ts';
import { emptyDraft } from '../storage/model.ts';
import type { MatchDraft, MatchRecord, PlayerProfile, RecordingMode, StartedMatchRecord, UnstartedMatchRecord } from '../storage/model.ts';

export type SavedMatchDetails = Pick<MatchRecord, 'group' | 'date' | 'round' | 'venue' | 'surface' | 'courtSetting' | 'conditions'>;
export type MatchDetails = Required<SavedMatchDetails>;
export type MatchDetailsValues = MatchDetails & { opponent: string };
export interface SetupValues extends MatchDetails {
  playerId: string;
  playerName: string;
  matchNotes?: string;
  opponent: string;
  preset: PresetId;
  tieBreak?: TieBreakOptions;
  mode: RecordingMode;
  extras?: RecordingExtras;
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

// Keep the actual saved rules when reviewing a match or reusing an event preset.
export function setupFormat(id: PresetId, previous: MatchFormat | undefined, options?: TieBreakOptions): MatchFormat {
  const format = previous?.id === id ? previous : presets[id];
  if (id === 'single-tiebreak' && options) {
    const tie = standaloneTieBreak(format);
    if (tie?.pointsToWin !== options.pointsToWin || tie.winBy !== options.winBy) {
      return singleTieBreak(options);
    }
  }
  return format;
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
    ...(values.matchNotes?.trim() && { matchNotes: values.matchNotes.trim() }),
    format: setupFormat(values.preset, setupEvent?.latest.format, values.tieBreak),
    firstServer: null, mode: values.mode, ...(values.extras && { extras: values.extras }), events: [], draft: emptyDraft(),
  };
  return { match, newPlayer };
}

export type PreMatchChange = { format: MatchFormat } | { mode: RecordingMode; extras: RecordingExtras };

export function changePreMatchSettings(match: MatchRecord, change: PreMatchChange): UnstartedMatchRecord {
  if (match.firstServer !== null) throw new Error('The match has already started. Reload the match to continue.');
  return { ...match, ...change };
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
  const projection = activeProjection(match);
  if (!canRecordMatch(projection.score.status)) {
    throw new Error('Finished matches cannot be undone.');
  }
  const previous = preserveLegacyServerOrder(match);
  const last = projection.adjustments.at(-1);
  const undoSwitch = last?.type === 'server-change' && last.id === projection.lastActionId;
  const preserveDraft = projection.undoTarget === 'observation' || projection.undoTarget === 'edit-observation'
    || projection.undoTarget === 'notes' || projection.undoTarget === 'details';
  return { ...previous, ...(undoSwitch ? { serverOrderSwitched: !previous.serverOrderSwitched } : {}),
    events: undoLast(match.format, match.firstServer, match.events, id),
    draft: preserveDraft ? match.draft : emptyDraft() };
}

// Back can leave answers in the draft even when the cursor is on the first serve.
export function hasPointProgress(draft: MatchDraft) {
  const obs = draft.observations;
  return !!draft.pending || !!draft.finishing || draft.actualServer != null
    || (draft.serveStep !== undefined && draft.serveStep !== 'first-serve')
    || obs.firstServe !== 'unknown' || obs.returnResult !== 'unknown' || obs.returnStroke !== 'unknown';
}

export function revisitPreviousPoint(match: MatchRecord): MatchRecord {
  if (match.firstServer === null || match.draft.revisingPointId) throw new Error('No previous point to revisit.');
  const projection = activeProjection(match);
  const last = projection.pointEntries.at(-1);
  if (!last || !canRecordMatch(projection.score.status)) throw new Error('No previous point to revisit.');

  // Leave the original in history until the replacement is saved. The original
  // server belongs to this point only, even after a change of game or set.
  const observations = last.point.observations ?? emptyObservations();
  const draft: MatchDraft = {
    revisingPointId: last.id, actualServer: last.point.server,
    pending: match.mode === 'score' ? null : { winner: last.point.winner },
    serveStep: 'point-ending',
    // A second fault is an ending, never an in-progress serve. Keep the first fault.
    observations: observations.secondServe === 'fault'
      ? { ...observations, secondServe: 'unknown', errorDirection: null }
      : observations,
  };
  return { ...match, serverOrderSwitched: persistentServerOrder(match), draft };
}

export function finishPointEntry(match: MatchRecord, id: string, finishing: NonNullable<MatchDraft['finishing']>): MatchRecord {
  const targetId = match.draft.revisingPointId;
  const { input, recordedAt, skippedExtras } = finishing;
  const event: MatchEvent = targetId
    ? { type: 'edit-point', id, targetId, input }
    : { type: 'point', id, input, recordedAt };
  const saved = appendMatchEvent(match, event, true);
  return skippedExtras ? { ...saved, skippedExtras } : saved;
}

export function changeDraftObservations(match: MatchRecord, observations: PointObservations): MatchRecord {
  return { ...match, draft: { ...match.draft, ...answerServeEntry(match.draft, observations), pending: null } };
}

export function skipDraftService(match: MatchRecord): MatchRecord {
  return { ...match, draft: { ...match.draft, ...skipServeEntry(match.draft), pending: null } };
}

export function skipDraftToLastShot(match: MatchRecord): MatchRecord {
  return { ...match, draft: { ...match.draft, ...skipToLastShot(match.draft), pending: null } };
}

export function revisitDraftService(match: MatchRecord, serveStep: 'first-serve' | 'return-result'): MatchRecord {
  // Just like Back, revisiting a step does not change the answers until the
  // recorder replaces one. Never reinterpret the previous saved point.
  return { ...match, draft: { ...match.draft, serveStep, pending: null } };
}

export function backDraftService(match: MatchRecord): MatchRecord {
  return { ...match, draft: { ...match.draft, serveStep: previousServeEntryStep(match.draft), pending: null } };
}

export function selectPointDetail(match: MatchRecord, pending: MatchDraft['pending']): MatchRecord {
  return { ...match, draft: { ...match.draft, pending } };
}

export function pendingServerCheck(match: MatchRecord, projection: MatchProjection) {
  const { score, serverCheck } = projection;
  if (match.draft.revisingPointId || score.status !== 'in-progress' || !score.current || !serverCheck || serverCheck.id === match.confirmedServerFor) return null;
  return { ...serverCheck, expectedServer: currentServer(match, score.current.server) };
}

/** Remember confirmations separately so Undo still reaches the last point or score adjustment. */
export function selectServer(match: MatchRecord, side: Side, id: string): MatchRecord {
  if (match.firstServer === null) throw new Error('Start the match before selecting a server.');
  const projection = activeProjection(match);
  const scheduled = projection.score.current?.server;
  if (scheduled === undefined || projection.score.status !== 'in-progress') throw new Error('Only switch servers during play.');
  const check = pendingServerCheck(match, projection);
  const from = check?.expectedServer ?? currentServer(match, scheduled);
  if (side === from) return check ? { ...match, confirmedServerFor: check.id } : match;
  const updated = appendMatchEvent(match, { type: 'server-change', id, from, reason: check?.reason ?? 'manual' });
  return { ...updated, serverOrderSwitched: side !== scheduled,
    draft: { ...match.draft, actualServer: null, observations: clearFirstFault(match.draft.observations) } };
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
  const actualServer = input.actualServer ?? currentServer(match, score.current.server);
  const obs = input.observations;
  // Direct second-serve shortcuts still imply a first fault, even if its direction wasn't seen.
  if (actualServer === 0 && match.mode === 'detailed' && match.extras?.serveFaults && obs?.firstServe === 'fault' && !obs.firstFaultDirection) {
    return { ...input, actualServer, observations: { ...obs, firstFaultDirection: 'unknown' } };
  }
  return { ...input, actualServer };
}

export function scoreAdjustment(score: MatchScore, values: Omit<ScoreCorrection, 'nextServer'>): ScoreCorrection {
  const after = correctCurrentStage(score, { ...values, nextServer: 0 });
  return { ...values, nextServer: scheduledAfterAdjustment(score.current!, after.current!) };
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

export function serviceEndingInput(match: MatchRecord, ending: ServiceEnding, pointServer: Side, direction?: ServeFaultType): PointInput {
  const obs = match.draft.observations;
  const type = ending === 'double-fault' ? 'double-fault' : 'ace';
  // Going Back leaves previous answers visible. An explicit serve ending
  // replaces those answers, including a return entered on the abandoned path.
  const observations: PointObservations = type === 'double-fault' ? doubleFaultObservations(obs.errorDirection ? { ...obs, errorDirection: null } : obs)
    : match.mode === 'detailed'
      ? serveInObservations(obs, ending === 'second-ace' ? 'second' : 'first')
      : clearReturn(obs);
  if (type === 'double-fault' && pointServer === 0 && direction) {
    return { type, actor: pointServer, observations: { ...observations, errorDirection: direction } };
  }
  return { type, actor: pointServer, observations };
}
