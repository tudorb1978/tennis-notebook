import type { RecordedPoint } from './points.ts';

export const returnStrokes = ['forehand', 'backhand', 'unknown'] as const;
export const serveNumbers = ['first', 'second', 'unknown'] as const;
export type ReturnFilter = 'all' | 'first' | 'second';

function emptyCounts() {
  return { winners: 0, unforced: 0, forced: 0, unclassified: 0, rallies: 0, ralliesWon: 0 };
}
type Counts = ReturnType<typeof emptyCounts>;

function emptyGroup() {
  return { skipped: 0, forehand: emptyCounts(), backhand: emptyCounts(), unknown: emptyCounts() };
}
type Group = ReturnType<typeof emptyGroup>;

export function emptyReturns() {
  return { first: emptyGroup(), second: emptyGroup(), unknown: emptyGroup() };
}
export type ReturnStats = ReturnType<typeof emptyReturns>;

// The receiver's stroke can differ from the final shot of a rally. Never fill
// in a missing stroke from the ending, or count an ace as a return attempt.
export function recordReturn(stats: ReturnStats, point: RecordedPoint) {
  if (point.ending === 'ace' || point.ending === 'double-fault') return;
  const obs = point.observations;
  const group = obs?.firstServe === 'in' ? stats.first : obs?.firstServe === 'fault' ? stats.second : stats.unknown;
  if (!obs || obs.returnResult === 'unknown') {
    group.skipped++;
    return;
  }
  const counts = group[obs.returnStroke === 'other' ? 'unknown' : obs.returnStroke];
  if (obs.returnResult === 'in') {
    counts.rallies++;
    if (point.winner !== point.server) counts.ralliesWon++;
  } else if (obs.returnResult === 'winner') counts.winners++;
  else if (point.ending === 'unforced-error') counts.unforced++;
  else if (point.ending === 'forced-error') counts.forced++;
  else counts.unclassified++;
  return obs.returnResult;
}

function addCounts(total: Counts, part: Counts) {
  for (const key of Object.keys(part) as (keyof Counts)[]) total[key] += part[key];
}

export function addReturnGroup(total: Group, part: Group) {
  total.skipped += part.skipped;
  for (const stroke of returnStrokes) addCounts(total[stroke], part[stroke]);
}

function figures(counts: Counts) {
  const missed = counts.unforced + counts.forced + counts.unclassified;
  const returned = counts.rallies + counts.winners;
  return { ...counts, missed, returned, attempts: returned + missed, won: counts.ralliesWon + counts.winners };
}
export type ReturnFigures = ReturnType<typeof figures>;

export function returnBreakdown(stats: ReturnStats, filter: ReturnFilter) {
  const group = filter === 'all' ? emptyGroup() : stats[filter];
  if (filter === 'all') for (const serve of serveNumbers) addReturnGroup(group, stats[serve]);
  const total = emptyCounts();
  for (const stroke of returnStrokes) addCounts(total, group[stroke]);
  return {
    total: figures(total), skipped: group.skipped,
    forehand: figures(group.forehand), backhand: figures(group.backhand), unknown: figures(group.unknown),
  };
}
