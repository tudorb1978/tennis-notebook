import { ReplayError, replayMatch } from '../domain/history.ts';
import type { MatchFormat, Side } from '../domain/scoring.ts';
import type { MatchEvent } from '../domain/history.ts';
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
    case 'correction':
      if (typeof event.reason !== 'string' || !event.reason.trim()) throw new Error('Missing correction reason.');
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

export function validateHistory(format: MatchFormat, firstServer: Side, events: readonly MatchEvent[]) {
  const ids = new Set<string>();
  for (const [index, event] of events.entries()) {
    try { validateAction(event, ids); }
    catch (error) { throw invalidAction(index, error); }
  }
  try { replayMatch(format, firstServer, events); }
  catch (error) {
    if (error instanceof ReplayError) throw invalidAction(events.indexOf(error.event), error);
    throw error;
  }
}
