import { matchesFilter, type PointByPointEntry, type PointByPointStage, type PointFilter,
  type ScoreAdjustmentEntry, type ServerChangeEntry } from './pointByPoint.ts';

export const windowSize = 5;
type Change = ScoreAdjustmentEntry | ServerChangeEntry;
export interface MomentumPoint {
  point: PointByPointEntry;
  stage: number;
  changes: Change[];
  start: number;
  balance: number;
}

export function buildMomentumChart(stages: readonly Pick<PointByPointStage, 'rows'>[]) {
  const timeline: MomentumPoint[] = [];
  let changes: Change[] = [];
  let start = 0;
  let balance = 0;
  stages.forEach(({ rows }, stage) => {
    for (const row of rows) {
      if ('reason' in row) {
        changes.push(row);
        // An adjusted scoreboard can skip points. Never infer their winners.
        // A change of server alone leaves the sequence intact.
        if ('scoreAfter' in row) {
          start = timeline.length;
          balance = 0;
        }
        continue;
      }
      const index = timeline.length;
      if (index - start === windowSize) {
        balance -= timeline[start]!.point.winnerSide === 0 ? 1 : -1;
        start++;
      }
      balance += row.winnerSide === 0 ? 1 : -1;
      timeline.push({ point: row, stage, changes, start, balance });
      changes = [];
    }
  });
  return timeline;
}

// Zoom and navigation change which points can be selected, never their values.
export function chartStops(data: readonly MomentumPoint[], filter: PointFilter) {
  return data.filter(entry => matchesFilter(entry.point, filter));
}

export function nearestStop(stops: readonly MomentumPoint[], number: number) {
  return stops.reduce((best, entry) =>
    Math.abs(entry.point.number - number) < Math.abs(best.point.number - number) ? entry : best);
}

export function pointAtOffset(data: readonly MomentumPoint[], x: number, width: number) {
  const i = Math.floor(x * data.length / width);
  return data[Math.max(0, Math.min(data.length - 1, i))]!;
}
