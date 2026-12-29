import { indexBehaviour, validateObservation, validatePeriodEdit } from '../domain/observations.ts';
import { indexSituations } from '../domain/situations.ts';
import { ReplayError, replayMatch, validateServerChange } from '../domain/history.ts';
import type { StartedMatchRecord } from './model.ts';
import type { MatchEvent, MatchProjection } from '../domain/history.ts';
import { countPointNotes, type NoteCounts } from '../domain/pointNotes.ts';
import { validateObservations, validatePointShape } from '../domain/points.ts';
import { validateCorrection, validateLifecycle } from '../domain/scoring.ts';

function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

// Replay sees only effective actions. Check the original input too, including
// points hidden by later edits, deletions or undo. Never echo private values.
function validateAction(event: MatchEvent, ids: Set<string>) {
  if (!event || !identifier(event.id) || ids.has(event.id)) throw new Error('Invalid or repeated action ID.');
  if (event.recordedAt !== undefined && (typeof event.recordedAt !== 'string' || !Number.isFinite(Date.parse(event.recordedAt)))) {
    throw new Error('Invalid timestamp.');
  }
  if (event.type === 'edit-point' || event.type === 'delete-point' || event.type === 'undo') {
    if (!identifier(event.targetId) || !ids.has(event.targetId)) throw new Error('Missing earlier action.');
  }
  switch (event.type) {
    case 'point':
    case 'edit-point':
      validatePointShape(event.input);
      if (event.input.observations !== undefined) validateObservations(event.input.observations);
      if (event.type === 'edit-point' && event.inferredServers !== undefined) {
        const seen = new Set<string>();
        if (!Array.isArray(event.inferredServers)) throw new Error('Invalid saved service order.');
        for (const item of event.inferredServers) {
          if (!item || !ids.has(item.id) || seen.has(item.id) || (item.server !== 0 && item.server !== 1)) {
            throw new Error('Invalid saved service order.');
          }
          seen.add(item.id);
        }
      }
      break;
    case 'delete-point':
    case 'undo':
      break;
    case 'edit-observation':
      if (!ids.has(event.targetId)) throw new Error('Missing observation.');
      validatePeriodEdit(event);
      break;
    case 'observation':
      validateObservation(event);
      break;
    case 'server-change':
      validateServerChange(event);
      break;
    case 'correction':
      if (typeof event.reason !== 'string' || !event.reason.trim()) throw new Error('Missing reason for the score adjustment.');
      validateCorrection(event.correction);
      break;
    case 'lifecycle':
      validateLifecycle(event.action);
      break;
    default:
      throw new Error('Unknown action type.');
  }
  ids.add(event.id);
}

function invalidAction(index: number, cause: unknown) {
  return new Error(`Action ${index + 1} is invalid. ${cause instanceof Error ? cause.message : ''}`);
}

function checkHistory({ format, firstServer, events, timingStartedAt }: StartedMatchRecord) {
  const ids = new Set<string>();
  for (const [index, event] of events.entries()) {
    try { validateAction(event, ids); }
    catch (error) { throw invalidAction(index, error); }
  }
  try { return replayMatch(format, firstServer, events, timingStartedAt); }
  catch (error) {
    if (error instanceof ReplayError) throw invalidAction(events.indexOf(error.event), error);
    throw error;
  }
}

interface Summary {
  format: StartedMatchRecord['format'];
  score: MatchProjection['score'];
  pointCount: number;
  stats: MatchProjection['stats'];
  noteCounts: NoteCounts;
  situations: Uint32Array;
  behaviour: ReturnType<typeof indexBehaviour>;
  hasScoreCorrections: boolean;
  serverChanges: number;
}

// The library owns its event arrays. Removing or reloading a row also drops
// its summary, even when a restored match happens to have the same ID.
const summaries = new WeakMap<readonly MatchEvent[], Summary>();
let active: { format: StartedMatchRecord['format']; events: readonly MatchEvent[]; start: string | undefined; result: MatchProjection } | undefined;

// createScore takes its own rules copy. Compare the original input reference.
export function validateHistory(match: StartedMatchRecord) {
  const result = checkHistory(match);
  // Validation already replayed edits and undo. Keep the resulting counts,
  // never a second copy of the point log or the text of personal notes.
  summaries.set(match.events, {
    format: match.format, score: result.score, pointCount: result.points.length,
    situations: indexSituations(result),
    behaviour: indexBehaviour(result.points, result.periods),
    stats: result.stats, noteCounts: countPointNotes(result.points),
    hasScoreCorrections: result.hasScoreCorrections,
    serverChanges: result.adjustments.filter(change => change.type === 'server-change').length,
  });
  return result;
}

export function matchSummary(match: StartedMatchRecord): Summary {
  const cached = summaries.get(match.events);
  if (cached && cached.format === match.format && cached.score.firstServer === match.firstServer) return cached;
  validateHistory(match);
  return summaries.get(match.events)!;
}

// Only the active match needs a full projection. Seal the inputs once so the
// save path cannot accidentally trust a mutated event or rules snapshot.
const sealed = new WeakSet<object>();
function sealSnapshot(value: unknown) {
  if (!value || typeof value !== 'object' || sealed.has(value)) return;
  for (const child of Object.values(value)) sealSnapshot(child);
  Object.freeze(value);
  sealed.add(value);
}

export function activeProjection(match: StartedMatchRecord): MatchProjection {
  const { events, timingStartedAt: start } = match;
  if (active && active.events === events && active.start === start && active.format === match.format &&
      active.result.score.firstServer === match.firstServer) {
    return active.result;
  }
  const result = validateHistory(match);
  sealSnapshot(match.format);
  sealSnapshot(events);
  active = { format: match.format, events, start, result };
  return result;
}
