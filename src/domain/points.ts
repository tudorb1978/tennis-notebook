import { emptyReturns, recordReturn, type ReturnStats } from './returns.ts';
import type { Incident } from './observations.ts';
import { errorTypeKeys, isServeError, ownUnforcedError, serveFaultKeys, summarisePointDetails } from './pointDetails.ts';
import type { ErrorType, PointDetailStats, ServeFaultType } from './pointDetails.ts';
import { awardPoint, other, pointStakes } from './scoring.ts';
import type { CurrentStage, MatchScore, PointStake, Side } from './scoring.ts';
import { validatePointNoteOptions } from './pointNotes.ts';
import type { CallSource, RallyLength } from './pointNotes.ts';

export const strokes = ['forehand', 'backhand', 'volley', 'overhead', 'serve', 'other', 'unknown'] as const;
export type Stroke = typeof strokes[number];
export type Ending = 'winner' | 'unforced-error' | 'forced-error' | 'ace' | 'double-fault' | 'unknown';
export interface PointObservations {
  readonly firstServe: 'in' | 'fault' | 'unknown';
  readonly secondServe: 'in' | 'fault' | 'unknown';
  // A second fault ends the point, so its direction is the existing errorDirection.
  readonly firstFaultDirection?: ServeFaultType | null;
  readonly returnStroke: 'forehand' | 'backhand' | 'other' | 'unknown';
  readonly returnResult: 'in' | 'winner' | 'error' | 'unknown';
  readonly longRally: boolean;
  readonly questionableCall: boolean;
  readonly disputed: boolean;
  /** Present when a call is recorded through the unified call controls. */
  readonly callIncorrect?: boolean;
  readonly callBy: CallSource | null;
  readonly notes: string;
  readonly errorDirection?: ErrorType | null;
  readonly rallyLength?: RallyLength | null;
  readonly questionableCallsBy?: readonly CallSource[];
  readonly incidents?: readonly [readonly Incident[], readonly Incident[]];
}
export function emptyObservations(): PointObservations {
  return { firstServe: 'unknown', secondServe: 'unknown', returnStroke: 'unknown', returnResult: 'unknown',
    longRally: false, questionableCall: false, disputed: false, callBy: null, notes: '' };
}
export function clearReturn(obs: PointObservations): PointObservations {
  return { ...obs, returnResult: 'unknown', returnStroke: 'unknown' };
}

export function doubleFaultObservations(obs: PointObservations): PointObservations {
  return { ...clearReturn(obs), firstServe: 'fault', secondServe: 'fault' };
}

export type PointInput = (
  | { readonly type: 'ending'; readonly actor: Side; readonly ending: 'winner' | 'unforced-error' | 'forced-error'; readonly stroke: Stroke }
  | { readonly type: 'ace' | 'double-fault'; readonly actor: Side }
  | { readonly type: 'winner-only'; readonly winner: Side }
) & { readonly observations?: PointObservations; readonly actualServer?: Side };

export function pointWinner(input: PointInput): Side {
  if (input.type === 'winner-only') return input.winner;
  if (input.type === 'ace' || (input.type === 'ending' && input.ending === 'winner')) return input.actor;
  return other(input.actor);
}

export interface RecordedPoint {
  readonly context: Pick<CurrentStage, 'games' | 'points' | 'phase'> & { readonly stage: number };
  readonly server: Side;
  readonly servedOutOfTurn: boolean;
  readonly stakes: ReturnType<typeof pointStakes>;
  readonly winner: Side;
  readonly actor: Side | null;
  readonly ending: Ending;
  readonly stroke: Stroke | null;
  readonly observations?: PointObservations;
}

export function returnWinnerIssue(input: PointInput, server: Side) {
  const obs = input.observations;
  if (obs?.returnResult !== 'winner') return;
  if (input.type !== 'ending' || input.ending !== 'winner' || input.actor !== other(server)) {
    return 'A return winner awards the point to the receiver. Check the return result.';
  }
  if (input.stroke !== obs.returnStroke || obs.returnStroke === 'other') {
    return 'The winning shot must match the return stroke.';
  }
}

export function validateObservations(obs: PointObservations) {
  if (!obs || typeof obs !== 'object' || Array.isArray(obs)) throw new Error('Invalid point observations.');
  if (!['in', 'fault', 'unknown'].includes(obs.firstServe) || !['in', 'fault', 'unknown'].includes(obs.secondServe)) throw new Error('Invalid serve observation.');
  if (!['forehand', 'backhand', 'other', 'unknown'].includes(obs.returnStroke) || !['in', 'winner', 'error', 'unknown'].includes(obs.returnResult)) throw new Error('Invalid return observation.');
  if (obs.firstServe === 'in' && obs.secondServe !== 'unknown') throw new Error('A first serve in cannot also have a second serve.');
  if (obs.secondServe !== 'unknown' && obs.firstServe !== 'fault') throw new Error('Record the first-serve fault before the second serve.');
  if (obs.callBy !== null && obs.callBy !== 0 && obs.callBy !== 1 && !['official', 'unknown'].includes(obs.callBy)) throw new Error('Invalid call attribution.');
  if (typeof obs.notes !== 'string' || obs.notes.length > 2000) throw new Error('Notes must contain at most 2000 characters.');
  if ([obs.longRally, obs.questionableCall, obs.disputed].some(v => typeof v !== 'boolean')) throw new Error('Invalid point tags.');
  if (obs.errorDirection != null && !errorTypeKeys.includes(obs.errorDirection)) throw new Error('Invalid unforced error direction.');
  if (obs.secondServe === 'fault' && obs.errorDirection === 'lack-of-effort') {
    throw new Error('Lack of effort cannot be recorded on a serve.');
  }
  if (obs.firstFaultDirection != null && (obs.firstServe !== 'fault' || !serveFaultKeys.includes(obs.firstFaultDirection))) {
    throw new Error('A first-serve fault needs a valid direction.');
  }
  validatePointNoteOptions(obs.rallyLength, obs.questionableCallsBy, obs.incidents, obs.callIncorrect);
}

export function validatePointShape(input: PointInput) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Missing point details.');
  if (input.actualServer !== undefined && input.actualServer !== 0 && input.actualServer !== 1) throw new Error('Invalid server for this point.');
  if (isServeError(input) && input.observations?.errorDirection === 'lack-of-effort') {
    throw new Error('Lack of effort cannot be recorded on a serve.');
  }
  if (input.observations?.errorDirection != null && !ownUnforcedError(input)) {
    throw new Error('Only your player’s unforced errors can have a direction.');
  }
  if (input.type === 'winner-only') {
    if (input.winner !== 0 && input.winner !== 1) throw new Error('Invalid point winner.');
    return;
  }
  if (input.actor !== 0 && input.actor !== 1) throw new Error('Invalid ending player.');
  if (input.type === 'ending') {
    if (!['winner', 'unforced-error', 'forced-error'].includes(input.ending)) throw new Error('Invalid point ending.');
    if (!strokes.includes(input.stroke)) throw new Error('Choose a stroke or explicitly record that it was not seen.');
  } else if (input.type !== 'ace' && input.type !== 'double-fault') throw new Error('Invalid service outcome.');
}

export function recordPoint(score: MatchScore, input: PointInput): { score: MatchScore; point: RecordedPoint } {
  if (score.status !== 'in-progress' || !score.current) throw new Error('The match is not in progress.');
  validatePointShape(input);
  const server = input.actualServer ?? score.current.server;
  const issue = returnWinnerIssue(input, server);
  if (issue) throw new Error(issue);
  const winner = pointWinner(input);
  let point: Omit<RecordedPoint, 'context' | 'servedOutOfTurn' | 'stakes'>;
  if (input.type === 'winner-only') {
    point = { server, winner, actor: null, ending: 'unknown', stroke: null };
  } else if (input.type === 'ending') {
    if (input.stroke === 'serve' && input.actor !== server) throw new Error('Only the server can play a serve.');
    point = { server, actor: input.actor, ending: input.ending, stroke: input.stroke, winner };
  } else {
    if (input.actor !== server) throw new Error('A service outcome must belong to the current server.');
    point = { server, actor: input.actor, ending: input.type, stroke: 'serve', winner };
  }
  if (input.observations || input.type === 'double-fault') {
    let obs = { ...(input.observations ?? emptyObservations()) };
    if (input.type === 'double-fault') obs = doubleFaultObservations(obs);
    if (input.type === 'ace' && obs.firstServe === 'fault') obs.secondServe = 'in';
    validateObservations(obs);
    if (server !== 0 && obs.firstFaultDirection != null) throw new Error('Only your player’s serve faults can have a direction.');
    if (input.type === 'ace' && (obs.returnStroke !== 'unknown' || obs.returnResult !== 'unknown')) throw new Error('An ace cannot also have a recorded return.');
    if (input.type !== 'double-fault' && obs.secondServe === 'fault') throw new Error('Two service faults must be recorded as a double fault.');
    point = { ...point, observations: obs };
  }
  return { score: awardPoint(score, point.winner), point: {
    ...point, servedOutOfTurn: server !== score.current.server, stakes: pointStakes(score, server),
    context: { stage: score.current.index, games: score.current.games, points: score.current.points, phase: score.current.phase },
  } };
}

export interface StrokeCounts { winners: number; unforcedErrors: number; forcedErrors: number }
interface PointOutcomes { won: number; lost: number }
interface PressurePointCounts { chances: PointOutcomes; faced: PointOutcomes }
export interface PlayerStats {
  pointsWon: number;
  servicePoints: number;
  servicePointsWon: number;
  serveOutcomesObserved: number;
  aces: number;
  doubleFaults: number;
  returnWinners: number;
  firstServesObserved: number;
  firstServesIn: number;
  secondServesObserved: number;
  secondServesIn: number;
  firstServePointsWon: number;
  firstServePointsLost: number;
  secondServePointsWon: number;
  secondServePointsLost: number;
  returns: ReturnStats;
  returnsObserved: number;
  returnsIn: number;
  byStroke: Record<Stroke, StrokeCounts>;
  pressurePoints: Record<PointStake, PressurePointCounts>;
}

// A lone first fault identifies a second-serve point but does not
// establish whether the second serve ended the point.
export function serveOutcomeObserved({ ending, observations: obs }: RecordedPoint) {
  return ending !== 'unknown' || !!obs && (obs.returnResult !== 'unknown'
    || obs.firstServe === 'in' || obs.secondServe !== 'unknown');
}

export function summarisePoints(points: readonly RecordedPoint[]): {
  players: readonly [PlayerStats, PlayerStats];
  details: PointDetailStats;
  coverage: { points: number; endings: number; strokes: number };
} {
  function empty(): PlayerStats {
    const pressurePoint = (): PressurePointCounts => ({ chances: { won: 0, lost: 0 }, faced: { won: 0, lost: 0 } });
    return { pointsWon: 0, servicePoints: 0, servicePointsWon: 0, serveOutcomesObserved: 0, aces: 0, doubleFaults: 0, returnWinners: 0, firstServesObserved: 0, firstServesIn: 0,
      firstServePointsWon: 0, firstServePointsLost: 0, secondServePointsWon: 0, secondServePointsLost: 0,
      secondServesObserved: 0, secondServesIn: 0, returnsObserved: 0, returnsIn: 0, returns: emptyReturns(),
      pressurePoints: { break: pressurePoint(), set: pressurePoint(), match: pressurePoint() },
      byStroke: Object.fromEntries(strokes.map(stroke => [stroke, { winners: 0, unforcedErrors: 0, forcedErrors: 0 }])) as Record<Stroke, StrokeCounts> };
  }
  const players: [PlayerStats, PlayerStats] = [empty(), empty()];
  const coverage = { points: points.length, endings: 0, strokes: 0 };
  for (const point of points) {
    players[point.winner].pointsWon++;
    for (const side of [0, 1] as const) {
      const converted = point.winner === side;
      for (const stake of point.stakes[side]) {
        players[side].pressurePoints[stake].chances[converted ? 'won' : 'lost']++;
        players[other(side)].pressurePoints[stake].faced[converted ? 'lost' : 'won']++;
      }
    }
    const serve = players[point.server];
    serve.servicePoints++;
    const receiver = players[other(point.server)];
    const obs = point.observations;
    if (serveOutcomeObserved(point)) serve.serveOutcomesObserved++;
    if (obs?.firstServe && obs.firstServe !== 'unknown') { serve.firstServesObserved++; if (obs.firstServe === 'in') serve.firstServesIn++; }
    if (obs?.secondServe && obs.secondServe !== 'unknown') { serve.secondServesObserved++; if (obs.secondServe === 'in') serve.secondServesIn++; }
    // On a completed point a first fault identifies a second-serve point
    // even if its placement was missed. A bare ace gives no serve number.
    const serverWon = point.winner === point.server;
    if (serverWon) serve.servicePointsWon++;
    if (obs?.firstServe === 'in') serve[serverWon ? 'firstServePointsWon' : 'firstServePointsLost']++;
    else if (obs?.firstServe === 'fault') serve[serverWon ? 'secondServePointsWon' : 'secondServePointsLost']++;
    const result = recordReturn(receiver.returns, point);
    if (result) {
      receiver.returnsObserved++;
      if (result !== 'error') receiver.returnsIn++;
      if (result === 'winner') receiver.returnWinners++;
    }
    if (point.ending === 'unknown' || point.actor === null || point.stroke === null) continue;
    coverage.endings++;
    if (point.stroke !== 'unknown') coverage.strokes++;
    const stats = players[point.actor];
    if (point.ending === 'ace') stats.aces++;
    if (point.ending === 'double-fault') stats.doubleFaults++;
    if (point.ending === 'winner' || point.ending === 'ace') stats.byStroke[point.stroke].winners++;
    else if (point.ending === 'unforced-error' || point.ending === 'double-fault') stats.byStroke[point.stroke].unforcedErrors++;
    else if (point.ending === 'forced-error') stats.byStroke[point.stroke].forcedErrors++;
  }
  return { players, coverage, details: summarisePointDetails(points) };
}
