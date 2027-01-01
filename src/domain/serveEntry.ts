import type { ShotEnding } from './pointDecision.ts';
import { clearReturn } from './points.ts';
import type { PointInput, PointObservations } from './points.ts';
import { other } from './scoring.ts';
import type { Side } from './scoring.ts';

export const serveEntrySteps = ['first-serve', 'second-serve', 'return-result', 'return-stroke', 'point-ending'] as const;
export type StoredServeEntryStep = typeof serveEntrySteps[number];
export type ServeEntryStep = Exclude<StoredServeEntryStep, 'return-stroke'>;
interface EntryDraft {
  observations: PointObservations;
  serveStep?: StoredServeEntryStep;
  pending?: unknown;
  revisingPointId?: string;
}
interface EntryUpdate { observations: PointObservations; serveStep: ServeEntryStep }

// Unknown is a real answer. The saved cursor distinguishes it from an unanswered question.
export function serveEntryStep(draft: EntryDraft): ServeEntryStep {
  if (draft.pending) return 'point-ending';
  const obs = draft.observations;
  // Honour Back before interpreting any observations left by an earlier answer.
  if (draft.serveStep === 'first-serve' || draft.serveStep === 'second-serve' || draft.serveStep === 'return-result') return draft.serveStep;
  // When changing a saved winner, allow the Winner question even for a
  // return ending. The decision check handles any conflicting return.
  if (draft.revisingPointId && draft.serveStep === 'point-ending') return 'point-ending';
  // A point-ending return cannot lead to another shot, even in a restored draft.
  if (obs.returnResult === 'error' || obs.returnResult === 'winner') return 'return-result';
  if (draft.serveStep === 'point-ending' || draft.serveStep === 'return-stroke') return 'point-ending';
  if (obs.returnResult !== 'unknown' || obs.returnStroke !== 'unknown') return 'point-ending';
  if (obs.firstServe === 'in' || obs.secondServe === 'in') return 'return-result';
  return obs.firstServe === 'fault' ? 'second-serve' : 'first-serve';
}

export type ServiceEnding = 'first-ace' | 'second-ace' | 'double-fault';

export function clearFirstFault(obs: PointObservations): PointObservations {
  const { firstFaultDirection, ...rest } = obs;
  return rest;
}

// A second serve implies a first fault, even when entered after the rally.
export function serveInObservations(obs: PointObservations, attempt: 'first' | 'second'): PointObservations {
  return { ...clearReturn(attempt === 'first' ? clearFirstFault(obs) : obs), firstServe: attempt === 'first' ? 'in' : 'fault',
    secondServe: attempt === 'second' ? 'in' : 'unknown' };
}

// Back leaves answers visible. Replacing a serve clears the return details
// that depended on the old serve.
export function answerServeEntry(draft: EntryDraft, observations: PointObservations): EntryUpdate {
  switch (serveEntryStep(draft)) {
    case 'first-serve':
    case 'second-serve': {
      const next = clearReturn(observations);
      if (next.firstServe === 'fault' && next.secondServe !== 'in') {
        return { observations: { ...next, secondServe: 'unknown' }, serveStep: 'second-serve' };
      }
      return { observations: next.firstServe === 'in' ? { ...next, secondServe: 'unknown' } : next, serveStep: 'return-result' };
    }
    case 'return-result': return {
      observations: observations.returnResult === 'in' ? observations : { ...observations, returnStroke: 'unknown' },
      serveStep: 'point-ending',
    };
    case 'point-ending': return { observations, serveStep: 'point-ending' };
  }
}

export function skipServeEntry(draft: EntryDraft): EntryUpdate {
  const obs = draft.observations;
  switch (serveEntryStep(draft)) {
    case 'first-serve': return {
      observations: { ...clearFirstFault(obs), firstServe: 'unknown', secondServe: 'unknown', returnResult: 'unknown', returnStroke: 'unknown' },
      serveStep: 'return-result',
    };
    case 'second-serve': return {
      observations: { ...obs, secondServe: 'unknown', returnResult: 'unknown', returnStroke: 'unknown' }, serveStep: 'return-result',
    };
    case 'return-result': return {
      observations: { ...obs, returnResult: 'unknown', returnStroke: 'unknown' }, serveStep: 'point-ending',
    };
    case 'point-ending': return { observations: obs, serveStep: 'point-ending' };
  }
}

export function previousServeEntryStep(draft: EntryDraft): ServeEntryStep {
  switch (serveEntryStep(draft)) {
    case 'first-serve':
    case 'second-serve': return 'first-serve';
    case 'return-result': return draft.observations.firstServe === 'fault' ? 'second-serve' : 'first-serve';
    case 'point-ending': return 'return-result';
  }
}

export type ReturnEnding = ShotEnding | 'unknown';
export type ReturnStroke = Exclude<PointObservations['returnStroke'], 'other'>;

// The return is the last shot. An unknown error still awards the server the point.
export function returnEndingInput(obs: PointObservations, server: Side, ending: ReturnEnding, stroke: ReturnStroke): PointInput {
  const observations: PointObservations = { ...obs, returnResult: ending === 'winner' ? 'winner' : 'error', returnStroke: stroke };
  return ending === 'unknown'
    ? { type: 'winner-only', winner: server, observations }
    : { type: 'ending', actor: other(server), ending, stroke, observations };
}

// Missing the entire start of the rally is common courtside. Apply the same
// clearing rules as two skips, but persist the result in a single draft write.
export function skipToLastShot(draft: EntryDraft): EntryUpdate {
  const step = serveEntryStep(draft);
  if (step !== 'first-serve' && step !== 'second-serve') throw new Error('Only skip to the last shot from a serve.');
  return skipServeEntry(skipServeEntry(draft));
}
