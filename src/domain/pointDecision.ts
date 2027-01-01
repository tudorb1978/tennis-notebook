import { isServeError, ownUnforcedError } from './pointDetails.ts';
import { doubleFaultObservations, emptyObservations, pointWinner, returnWinnerIssue } from './points.ts';
import type { PointInput, PointObservations } from './points.ts';
import { other } from './scoring.ts';
import type { Side } from './scoring.ts';

export type ShotEnding = Extract<PointInput, { type: 'ending' }>['ending'];

export function finalHitter(winner: Side, ending: ShotEnding): Side {
  return ending === 'winner' ? winner : other(winner);
}

export function canChooseServe(actor: Side, ending: ShotEnding, server: Side, obs: PointObservations): boolean {
  return actor === server && ending !== 'forced-error' && obs.firstServe === 'unknown'
    && obs.secondServe === 'unknown' && obs.returnResult === 'unknown' && obs.returnStroke === 'unknown';
}

// A note edit must never reinterpret a point recorded under earlier rules.
export function sameDecision(a: PointInput, b: PointInput): boolean {
  if (a.type !== b.type || a.actualServer !== b.actualServer || pointWinner(a) !== pointWinner(b)) return false;
  if (a.type === 'ending' && b.type === 'ending' && (a.ending !== b.ending || a.stroke !== b.stroke)) return false;
  const left = a.observations ?? emptyObservations();
  const right = b.observations ?? emptyObservations();
  return left.firstServe === right.firstServe && left.secondServe === right.secondServe
    && left.returnResult === right.returnResult && left.returnStroke === right.returnStroke;
}

type Decision = { input: PointInput } | { issue: string; clearReturn?: boolean };

// Validate new decisions at the write boundary. Historical replay keeps its original meaning.
export function decidePoint(input: PointInput, server: Side): Decision {
  // Editing the point can move an error to the opponent or replace it with a winner.
  if (input.observations?.errorDirection && (!ownUnforcedError(input)
    || (isServeError(input) && input.observations.errorDirection === 'lack-of-effort'))) {
    input = { ...input, observations: { ...input.observations, errorDirection: null } };
  }
  const obs = input.observations ?? emptyObservations();
  const returned = obs.returnResult !== 'unknown' || obs.returnStroke !== 'unknown';
  const inServe = obs.firstServe === 'in' || obs.secondServe === 'in';
  if (input.type === 'ending' && input.stroke === 'serve') {
    if (input.ending !== 'winner' && inServe) return { issue: 'A serve marked In cannot be a serve error.' };
    if (input.ending === 'forced-error') return { issue: 'A serve cannot be a forced error. Choose another stroke.' };
    const { type, ending, stroke, ...details } = input;
    input = { ...details, type: ending === 'winner' ? 'ace' : 'double-fault' };
  }
  if (input.type === 'ace' || input.type === 'double-fault') {
    if (input.actor !== server) return { issue: 'Only the server can hit an ace or a double fault.' };
    if (input.type === 'double-fault' && inServe) return { issue: 'A serve marked In cannot be a double fault. Correct the serve first.' };
    if (returned) return { issue: 'An ace or double fault cannot have a return.', clearReturn: true };
    if (input.type === 'double-fault') return { input: { ...input, observations: doubleFaultObservations(obs) } };
  }
  if (obs.secondServe === 'fault') return { issue: 'Two faults mean a double fault. Correct the second serve or choose Double fault.' };
  const issue = returnWinnerIssue(input, server);
  if (issue) return { issue, clearReturn: true };
  if (obs.returnResult === 'error') {
    if (pointWinner(input) !== server || (input.type === 'ending' && input.ending === 'winner')) {
      return { issue: 'A missed return gives the server the point and ends the rally.', clearReturn: true };
    }
    if (input.type === 'ending' && (input.stroke === 'volley' || input.stroke === 'overhead' ||
        (obs.returnStroke !== 'unknown' && input.stroke !== 'unknown' && obs.returnStroke !== input.stroke))) {
      return { issue: 'The last shot must match the missed return. Check both strokes.', clearReturn: true };
    }
  }
  return { input };
}
