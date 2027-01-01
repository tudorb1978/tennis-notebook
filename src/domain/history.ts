import { observationTimeline, type ObservationChange, type PeriodEdit, type ObservationPeriod } from './observations.ts';
import { changeLifecycle, correctCurrentStage, createScore, other } from './scoring.ts';
import type { CurrentStage, LifecycleAction, MatchFormat, MatchScore, ScoreCorrection, Side } from './scoring.ts';
import { normaliseRally } from './pointDetails.ts';
import { decidePoint, sameDecision } from './pointDecision.ts';
import { pointWinner, recordPoint, summarisePoints } from './points.ts';
import type { PointInput, RecordedPoint } from './points.ts';
import { checkAfterPoint, serverReasons } from './serviceOrder.ts';
import type { ServerCheck, ServerReason } from './serviceOrder.ts';

export const adjustmentReasons = ['Different score on court', 'Dispute / referee decision', 'I made a mistake', 'Other'] as const;

export type MatchEvent = { readonly id: string; readonly recordedAt?: string } & (
  | ObservationChange
  | PeriodEdit
  | { readonly type: 'point'; readonly input: PointInput }
  | { readonly type: 'edit-point'; readonly targetId: string; readonly input: PointInput;
      readonly inferredServers?: readonly { id: string; server: Side }[] }
  | { readonly type: 'delete-point'; readonly targetId: string }
  | { readonly type: 'correction'; readonly correction: ScoreCorrection; readonly reason: string }
  | { readonly type: 'server-change'; readonly from: Side; readonly reason: ServerReason }
  | { readonly type: 'lifecycle'; readonly action: LifecycleAction }
  | { readonly type: 'undo'; readonly targetId: string }
);

// Keep live editing messages short. Backup validation can also identify the
// original action number, even after undo has changed the replay order.
export class ReplayError extends Error {
  readonly event: MatchEvent;
  constructor(event: MatchEvent, cause: unknown) {
    super(cause instanceof Error ? cause.message : 'Invalid match action.', { cause });
    this.event = event;
  }
}

function forEachAction(events: readonly MatchEvent[], visit: (event: MatchEvent, index: number) => void) {
  events.forEach((event, index) => {
    try { visit(event, index); }
    catch (error) { throw new ReplayError(event, error); }
  });
}

function activeEvents(events: readonly MatchEvent[]): readonly MatchEvent[] {
  const ids = new Set<string>();
  const active: MatchEvent[] = [];
  forEachAction(events, event => {
    if (!event.id.trim() || ids.has(event.id)) throw new Error('Match event IDs must be nonempty and unique.');
    if (event.recordedAt !== undefined && (typeof event.recordedAt !== 'string' || !Number.isFinite(Date.parse(event.recordedAt)))) {
      throw new Error('Invalid match event timestamp.');
    }
    ids.add(event.id);
    if (event.type === 'undo') {
      if (!active.length || active.at(-1)?.id !== event.targetId) throw new Error('Undo must target the latest active action.');
      active.pop();
    } else active.push(event);
  });
  return active;
}

export interface MatchTiming {
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly pausedMs: number | null;
  /** Playing time accrued through the latest clock transition. */
  readonly playingMs: number | null;
  readonly runningSinceMs: number | null;
}

export type MatchAdjustment = {
  readonly id: string;
  readonly afterPointCount: number;
  readonly before: CurrentStage;
} & (
  | { readonly type: 'correction'; readonly after: CurrentStage; readonly reason: string }
  | { readonly type: 'server-change'; readonly from: Side; readonly reason: ServerReason }
);

export function validateServerChange(event: Extract<MatchEvent, { type: 'server-change' }>) {
  if ((event.from !== 0 && event.from !== 1) || typeof event.reason !== 'string' || !Object.prototype.hasOwnProperty.call(serverReasons, event.reason)) {
    throw new Error('Invalid server change.');
  }
}

export type UndoTarget = Exclude<MatchEvent['type'], 'undo' | 'lifecycle'> | LifecycleAction['type'] | 'notes' | 'details';

export interface MatchProjection {
  readonly score: MatchScore;
  readonly scoreBeforeLastPoint: MatchScore | null;
  readonly points: readonly RecordedPoint[];
  readonly pointEntries: readonly { id: string; input: PointInput; point: RecordedPoint }[];
  readonly stats: ReturnType<typeof summarisePoints>;
  readonly periods: readonly ObservationPeriod[];
  readonly adjustments: readonly MatchAdjustment[];
  readonly serverCheck: ServerCheck | null;
  readonly hasScoreCorrections: boolean;
  readonly canDeleteLastPoint: boolean;
  readonly lastActionId: string | null;
  readonly undoTarget: UndoTarget | null;
  readonly timing: MatchTiming | null;
}

export function replayMatch(format: MatchFormat, firstServer: Side, events: readonly MatchEvent[], startedAt?: string): MatchProjection {
  let score = createScore(format, firstServer);
  let scoreBeforeLastPoint: MatchScore | null = null;
  const points: RecordedPoint[] = [];
  const pointEntries: { id: string; input: PointInput; point: RecordedPoint }[] = [];
  const timeline = observationTimeline();
  const adjustments: MatchAdjustment[] = [];
  let serverCheck: ServerCheck | null = null;
  let endedAt: string | null = null;
  const startedAtMs = startedAt === undefined ? NaN : Date.parse(startedAt);
  let lastChangeMs = startedAtMs;
  let pausedMs = 0;
  let timingComplete = Number.isFinite(lastChangeMs);
  const active = activeEvents(events);
  const last = active.at(-1);
  let undoTarget: UndoTarget | null = !last || last.type === 'undo' ? null
    : last.type === 'lifecycle' ? last.action.type : last.type;

  // Apply edits at the original point. A note added later must not move the
  // point or extend the playing time of a finished match.
  const livePoints: { id: string; input: PointInput; index: number }[] = [];
  const pointsById = new Map<string, (typeof livePoints)[number]>();
  let lastCorrectionIndex = -1;
  forEachAction(active, (event, i) => {
    if (event.type === 'point') {
      const point = { id: event.id, input: event.input, index: i };
      livePoints.push(point);
      pointsById.set(event.id, point);
    } else if (event.type === 'correction') {
      lastCorrectionIndex = i;
    } else if (event.type === 'edit-point') {
      const target = pointsById.get(event.targetId);
      if (!target) throw new Error('The point being edited is no longer available.');
      if (target.index < lastCorrectionIndex && pointWinner(target.input) !== pointWinner(event.input)) {
        throw new Error('Undo the later score adjustment before changing this point’s winner.');
      }
      // Point notes and scoring edits share one event type. Compare against
      // the version immediately before the edit, including after an Undo.
      if (event === last && sameDecision(target.input, event.input)) {
        undoTarget = (target.input.observations?.notes ?? '') !== (event.input.observations?.notes ?? '') ? 'notes' : 'details';
      }
      target.input = event.input;
      // Old points sometimes relied on the schedule. Keep their original server
      // with this edit so Undo can still restore the exact original history.
      for (const { id, server } of event.inferredServers ?? []) {
        const later = pointsById.get(id);
        if (!later || later.index <= target.index || later.input.actualServer !== undefined || (server !== 0 && server !== 1)) {
          throw new Error('Invalid saved service order for a point edit.');
        }
        later.input = { ...later.input, actualServer: server };
      }
    } else if (event.type === 'delete-point') {
      const target = livePoints.at(-1);
      if (!target || target.id !== event.targetId) throw new Error('Only the latest recorded point can be deleted.');
      if (target.index < lastCorrectionIndex) throw new Error('Undo the later score adjustment before deleting this point.');
      livePoints.pop();
      pointsById.delete(target.id);
    }
  });
  forEachAction(active, event => {
    const previousStatus = score.status;
    if (event.type === 'point') {
      const entry = pointsById.get(event.id);
      if (!entry) return;
      const input = normaliseRally(entry.input);
      if (score.status === 'completed') throw new Error(`The match would end before point ${points.length + 1}. Check the later points first.`);
      scoreBeforeLastPoint = score;
      const recorded = recordPoint(score, input);
      serverCheck = checkAfterPoint(event.id, score.current!, recorded.score.current);
      score = recorded.score;
      points.push(recorded.point);
      pointEntries.push({ id: event.id, input, point: recorded.point });
    } else if (event.type === 'correction') {
      if (!event.reason.trim()) throw new Error('A score adjustment needs a reason.');
      // An adjustment stays in the same stage. Capture both scores here, even
      // when no point was recorded between consecutive adjustments.
      const before = score.current;
      score = correctCurrentStage(score, event.correction);
      adjustments.push({ type: event.type, id: event.id, afterPointCount: points.length, before: before!, after: score.current!, reason: event.reason });
      serverCheck = { id: event.id, reason: 'score-adjustment' };
    } else if (event.type === 'edit-observation') {
      timeline.edit(event, points.length);
    } else if (event.type === 'observation') {
      if (!score.current || (score.status !== 'in-progress' && score.status !== 'suspended')) {
        throw new Error('Only change ongoing observations during a match.');
      }
      timeline.change(event, points.length);
    } else if (event.type === 'server-change') {
      validateServerChange(event);
      if (!score.current || score.status !== 'in-progress') throw new Error('Only switch servers during play.');
      adjustments.push({ ...event, afterPointCount: points.length, before: score.current });
      serverCheck = null;
    } else if (event.type === 'lifecycle') score = changeLifecycle(score, event.action);
    else if (event.type !== 'edit-point' && event.type !== 'delete-point') throw new Error('Unexpected match event.');

    if (startedAt === undefined || score.status === previousStatus) return;
    const changedAtMs = event.recordedAt === undefined ? NaN : Date.parse(event.recordedAt);
    timingComplete = timingComplete && Number.isFinite(changedAtMs) && changedAtMs >= lastChangeMs;
    if (timingComplete && previousStatus === 'suspended') pausedMs += changedAtMs - lastChangeMs;
    lastChangeMs = changedAtMs;
    if (score.status !== 'in-progress' && score.status !== 'suspended') endedAt = event.recordedAt ?? null;
  });
  const hasDuration = timingComplete && endedAt !== null;
  const timing = startedAt === undefined ? null : {
    startedAt, endedAt,
    pausedMs: hasDuration ? pausedMs : null,
    playingMs: timingComplete ? lastChangeMs - startedAtMs - pausedMs : null,
    runningSinceMs: timingComplete && score.status === 'in-progress' ? lastChangeMs : null,
  };
  const periods = timeline.finish(points.length, score.status !== 'in-progress' && score.status !== 'suspended');
  return { score, scoreBeforeLastPoint, periods, points, pointEntries, stats: summarisePoints(points), adjustments, serverCheck,
    hasScoreCorrections: adjustments.some(entry => entry.type === 'correction'),
    canDeleteLastPoint: (livePoints.at(-1)?.index ?? -1) > lastCorrectionIndex, lastActionId: last?.id ?? null, undoTarget, timing };
}

function prepareEvent(format: MatchFormat, firstServer: Side, events: readonly MatchEvent[], event: MatchEvent): MatchEvent {
  if (event.type === 'point') {
    const server = event.input.actualServer ?? replayMatch(format, firstServer, events).score.current?.server;
    if (server === undefined) throw new Error('The match has already ended.');
    const decision = decidePoint(event.input, server);
    if ('issue' in decision) throw new Error(decision.issue);
    return { ...event, input: normaliseRally(decision.input) };
  }
  if (event.type !== 'edit-point') return event;
  return prepareEdit(replayMatch(format, firstServer, events), event);
}

function prepareEdit({ pointEntries }: MatchProjection, event: Extract<MatchEvent, { type: 'edit-point' }>): MatchEvent {
  const index = pointEntries.findIndex(p => p.id === event.targetId);
  const original = pointEntries[index];
  if (!original) throw new Error('The point being edited is no longer available.');
  if (sameDecision(original.input, event.input)) return { ...event, input: normaliseRally(event.input) };
  const server = event.input.actualServer ?? original.point.server;
  const decision = decidePoint(event.input, server);
  if ('issue' in decision) throw new Error(decision.issue);
  const input = normaliseRally({ ...decision.input, actualServer: server });
  if (pointWinner(input) === original.point.winner) return { ...event, input };
  const inferredServers = pointEntries.slice(index + 1).filter(p => p.input.actualServer === undefined)
    .map(p => ({ id: p.id, server: p.point.server }));
  return inferredServers.length ? { ...event, input, inferredServers } : { ...event, input };
}

/** Validate before persistence; retrying the identical event cannot duplicate a point. */
export function appendEvent(format: MatchFormat, firstServer: Side, events: readonly MatchEvent[], event: MatchEvent): readonly MatchEvent[] {
  const next = prepareAppend(format, firstServer, events, event);
  if (next !== events) replayMatch(format, firstServer, next);
  return next;
}

/** Prepare an immutable update. The caller must validate the resulting history before use. */
export function prepareAppend(format: MatchFormat, firstServer: Side, events: readonly MatchEvent[], event: MatchEvent): readonly MatchEvent[] {
  const existing = events.findIndex(previous => previous.id === event.id);
  if (existing >= 0) {
    const saved = JSON.stringify(events[existing]);
    if (saved === JSON.stringify(event) || saved === JSON.stringify(prepareEvent(format, firstServer, events.slice(0, existing), event))) return events;
    throw new Error('An event with this ID already has different contents.');
  }
  // JSON snapshots also isolate event inputs from later changes in UI drafts.
  const snapshot = JSON.parse(JSON.stringify(prepareEvent(format, firstServer, events, event))) as MatchEvent;
  return [...events, snapshot];
}

export interface EditImpact {
  first: number;
  last: number;
  count: number;
  before: MatchScore;
  after: MatchScore;
  from: RecordedPoint;
  to: RecordedPoint;
}

export function previewEdit(before: MatchProjection, firstServer: Side, events: readonly MatchEvent[],
  event: Extract<MatchEvent, { type: 'edit-point' }>): EditImpact | null {
  const next = prepareEdit(before, event);
  const after = replayMatch(before.score.format, firstServer, [...events, next]);
  return editImpact(before, after, event.targetId);
}

export function expectedServer(point: RecordedPoint): Side {
  return point.servedOutOfTurn ? other(point.server) : point.server;
}

/** Compare the point positions, not ordinary changes to the running score within a game. */
export function editImpact(before: MatchProjection, after: MatchProjection, targetId: string): EditImpact | null {
  const original = new Map(before.pointEntries.map(entry => [entry.id, entry.point]));
  const affected: number[] = [];
  const start = after.pointEntries.findIndex(entry => entry.id === targetId);
  if (start < 0) throw new Error('The point being edited is no longer available.');
  for (let i = start + 1; i < after.pointEntries.length; i++) {
    const { id, point } = after.pointEntries[i]!;
    const previous = original.get(id)!;
    const a = previous.context, b = point.context;
    if (a.stage !== b.stage || a.phase !== b.phase || a.games[0] !== b.games[0] ||
        a.games[1] !== b.games[1] || expectedServer(previous) !== expectedServer(point)) affected.push(i + 1);
  }
  // Completing a match also locks scoring, even when the last point itself was edited.
  if (!affected.length && after.score.status !== 'completed') return null;
  const first = affected[0] ?? start + 1;
  const entry = after.pointEntries[first - 1]!;
  return { first, last: affected.at(-1) ?? first, count: affected.length,
    before: before.score, after: after.score, from: original.get(entry.id)!, to: entry.point };
}

export function undoLast(format: MatchFormat, firstServer: Side, events: readonly MatchEvent[], undoId: string): readonly MatchEvent[] {
  const target = activeEvents(events).at(-1);
  if (!target) throw new Error('There is no action to undo.');
  return appendEvent(format, firstServer, events, { id: undoId, type: 'undo', targetId: target.id });
}
