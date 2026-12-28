import { ongoing } from '../domain/observations.ts';
import { adjustmentReasons, type MatchProjection } from '../domain/history.ts';
import { errorDirections } from '../domain/pointDetails.ts';
import { summarisePoints } from '../domain/points.ts';
import type { RecordedPoint } from '../domain/points.ts';
import { serverReasons } from '../domain/serviceOrder.ts';
import { other, stagePointLabels } from '../domain/scoring.ts';
import type { CurrentStage, Side } from '../domain/scoring.ts';
import { pointNoteDetails } from './pointNotes.ts';
import type { PointNoteDetail } from './pointNotes.ts';
import { pointEndingLabel, pointScoreBefore, pressureLabels, setTieBreakLabel, strokeNames } from './report.ts';

export interface PointByPointEntry {
  number: number;
  scoreBefore: string;
  winnerSide: Side;
  ending: string;
  serve: string;
  pressure: string[];
  labels: PointNoteDetail[];
  notes: string;
}

export interface ScoreAdjustmentEntry {
  id: string;
  scoreBefore: string;
  scoreAfter: string;
  reason: string;
}

export interface ServerChangeEntry {
  id: string;
  from: string;
  to: string;
  score: string;
  reason: string;
}

type ReportRow = PointByPointEntry | ScoreAdjustmentEntry | ServerChangeEntry;

export interface PointByPointStage {
  title: string;
  score: string;
  setTieBreak: string;
  status: 'completed' | 'in-progress' | 'paused' | 'unfinished';
  points: PointByPointEntry[];
  rows: ReportRow[];
  stats: ReturnType<typeof summarisePoints>;
}

export function serveDescription(point: RecordedPoint, names: readonly [string, string]): string {
  const { observations, ending, server, servedOutOfTurn } = point;
  const details = [`${names[server]} served${servedOutOfTurn ? ' out of turn' : ''}`];
  if (observations) {
    const { firstServe, secondServe, returnResult, returnStroke } = observations;
    const first = observations.firstFaultDirection;
    const second = secondServe === 'fault' ? observations.errorDirection : null;
    if (firstServe !== 'unknown') details.push(`First serve ${firstServe}` + (first ? ` (${errorDirections[first].toLowerCase()})` : ''));
    if (secondServe !== 'unknown') details.push(`Second serve ${secondServe}` + (second ? ` (${errorDirections[second].toLowerCase()})` : ''));
    const alreadyDescribed = returnResult === 'winner' || (ending === 'unknown' && returnResult === 'error');
    if (!alreadyDescribed && (returnResult !== 'unknown' || returnStroke !== 'unknown')) {
      const result = returnResult === 'in' ? ' in' : returnResult === 'error' ? ' missed' : '';
      const stroke = returnStroke === 'unknown' ? '' : ` (${strokeNames[returnStroke].toLowerCase()})`;
      details.push(`Return${result}${stroke}`);
    }
  }
  return details.join(' · ');
}

export type PointFilter = 'all' | 'notable' | 'pressure';

export function isNotable(point: PointByPointEntry) {
  return Boolean(point.notes) || point.labels.some(label => !label.measurement);
}

export function matchesFilter(point: PointByPointEntry, filter: PointFilter) {
  return filter === 'all' || (filter === 'pressure' ? point.pressure.length > 0 : isNotable(point));
}

// Index once per stage so the overview links, filter counts and point
// list always agree. Adjustments belong in the log, never in the counts.
export function indexStage(stage: PointByPointStage) {
  const { points } = stage;
  const filtered = {
    all: points,
    pressure: points.filter(point => matchesFilter(point, 'pressure')),
    notable: points.filter(point => matchesFilter(point, 'notable')),
  };
  return { ...stage, filtered };
}

export function pointEntry(point: RecordedPoint, number: number, names: readonly [string, string], includeObservations = true): PointByPointEntry {
  const { observations } = point;
  return {
    number,
    scoreBefore: pointScoreBefore(point, true),
    winnerSide: point.winner,
    ending: pointEndingLabel(point, names),
    serve: serveDescription(point, names),
    pressure: point.stakes.flatMap((stakes, side) => pressureLabels(stakes).map(label => `${label} for ${names[side]}`)),
    labels: pointNoteDetails(observations, names).filter(label => includeObservations || label.measurement),
    notes: includeObservations ? observations?.notes.trim() ?? '' : '',
  };
}

function adjustmentScore(stage: CurrentStage): string {
  const points = stagePointLabels(stage).join('–');
  if (stage.phase === 'match-tie-break') return points;
  return `${stage.games.join('–')} · ${stage.phase === 'set-tie-break' ? 'TB ' : ''}${points}`;
}

export function buildPointByPoint(projection: MatchProjection, names: readonly [string, string], includeObservations = true): PointByPointStage[] {
  const { score, points, adjustments } = projection;
  const buckets = score.format.stages.map(() => ({
    recorded: [] as RecordedPoint[],
    rows: [] as ReportRow[],
  }));
  // Include the gap after the final point and the one before the first.
  let nextAdjustment = 0;
  for (let index = 0; index <= points.length; index++) {
    while (adjustments[nextAdjustment]?.afterPointCount === index) {
      const change = adjustments[nextAdjustment++]!;
      const { id, before } = change;
      const scoreBefore = adjustmentScore(before);
      buckets[before.index]!.rows.push(change.type === 'server-change'
        ? { id, score: scoreBefore, from: names[change.from], to: names[other(change.from)], reason: serverReasons[change.reason] }
        : { id, scoreBefore, scoreAfter: adjustmentScore(change.after), reason:
            includeObservations || adjustmentReasons.some(choice => choice === change.reason) ? change.reason : 'Other' });
    }
    const point = points[index];
    if (!point) break;
    const stage = buckets[point.context.stage]!;
    stage.recorded.push(point);
    stage.rows.push(pointEntry(point, index + 1, names, includeObservations));
  }
  // Attach an interval to its first included point, never to the preceding
  // point or to every rally. Personal observations are opt-in for PDFs.
  if (includeObservations && projection.periods.length) {
    const entries = buckets.flatMap(stage => stage.rows.filter(row => 'number' in row));
    for (const period of projection.periods) {
      const entry = entries[period.start];
      if (!entry) continue;
      const { title, tone } = ongoing[period.key];
      const range = period.end === null ? 'ongoing' : period.end === period.start + 1
        ? '1 point' : `points ${period.start + 1}–${period.end}`;
      entry.labels.push({ measurement: false, tone, text: `${names[period.side]} · ${title} (${range})` });
    }
  }
  const stageData = (index: number) => {
    const { recorded, rows } = buckets[index]!;
    return { rows, points: rows.filter(row => 'number' in row), stats: summarisePoints(recorded) };
  };
  const stages: PointByPointStage[] = score.completedStages.map((result, index) => ({
    title: result.kind === 'match-tie-break' ? 'Match tie-break' : `Set ${index + 1}`,
    score: (result.kind === 'match-tie-break' ? result.points : result.games).join('–'),
    setTieBreak: setTieBreakLabel(result),
    status: 'completed',
    ...stageData(index),
  }));
  const current = score.current;
  if (current && (buckets[current.index]!.rows.length || current.games.some(Boolean) || current.points.some(Boolean))) {
    const { index, phase, games, points } = current;
    const gameScore = points.some(Boolean) ? ` · ${phase === 'set-tie-break' ? 'Tie-break' : 'Points'} ${stagePointLabels(current).join('–')}` : '';
    stages.push({
      title: phase === 'match-tie-break' ? 'Match tie-break' : `Set ${index + 1}`,
      score: phase === 'match-tie-break' ? points.join('–') : games.join('–') + gameScore,
      setTieBreak: '',
      status: score.status === 'in-progress' ? 'in-progress' : score.status === 'suspended' ? 'paused' : 'unfinished',
      ...stageData(index),
    });
  }
  return stages;
}
