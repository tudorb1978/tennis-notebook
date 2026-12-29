import type { MatchProjection } from '../domain/history.ts';
import { ongoingKeys, type ObservationPeriod } from '../domain/observations.ts';
import { indexSituations } from '../domain/situations.ts';
import { behaviourScope } from './behaviour.ts';
import { pointRates, recordPointRates } from './pointRates.ts';

export interface PerformanceRange {
  start: number;
  end: number;
  active: boolean;
  won: number;
}

function group() {
  return { rates: pointRates(), ranges: [] as PerformanceRange[] };
}

export function periodPerformance(projection: MatchProjection, stage: number | null) {
  const { start, end, ranges } = behaviourScope(projection, stage);
  return periodRows(indexSituations(projection), ranges, start, end);
}

export function periodRows(index: Uint32Array, ranges: readonly ObservationPeriod[], start = 0, end = index.length) {

  function add(target: ReturnType<typeof group>, from: number, to: number, active = false) {
    if (from >= to) return;
    const before = target.rates.won.count;
    for (let i = from; i < to; i++) recordPointRates(target.rates, index[i]!);
    target.ranges.push({ start: from, end: to, active, won: target.rates.won.count - before });
  }

  return ongoingKeys.flatMap(key => {
    const periods = ranges.filter(p => p.side === 0 && p.key === key);
    if (!periods.length) return [];
    const during = group();
    const outside = group();
    // Replay keeps periods of one behaviour ordered and disjoint. The gaps
    // include any other observations. Pool actual points, not period averages.
    let cursor = start;
    for (const period of periods) {
      add(outside, cursor, period.start);
      cursor = period.end ?? end;
      add(during, period.start, cursor, period.end === null);
    }
    add(outside, cursor, end);
    return [{ key, during, outside }];
  }).sort((a, b) => b.during.rates.won.total - a.during.rates.won.total);
}

export type PeriodRow = ReturnType<typeof periodPerformance>[number];

export const periodMetrics = [
  ['won', 'Points won'], ['serving', 'Service points won'], ['returning', 'Return points won'],
  ['firstIn', 'First serves in'], ['doubleFaults', 'Double faults'],
  ['winners', 'Winners'], ['errors', 'Unforced errors'],
] as const;
