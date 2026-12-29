import type { Incident, Ongoing } from '../domain/observations.ts';
import type { MatchRecord } from '../storage/model.ts';
import { incidentRows } from './incidentResponse.ts';
import { periodRows } from './periodPerformance.ts';
import { empty, pointRates } from './pointRates.ts';
import type { Sample } from './trendMetrics.ts';
import type { TrendPeriod, TrendWindow } from './trends.ts';

export type BehaviourFocus = { kind: 'losses' | 'wins'; key: Incident } | { kind: 'periods'; key: Ongoing };
export interface BehaviourSelection {
  window: TrendWindow | 'all';
  period: 'recent' | 'previous';
  result: 'losses' | 'wins';
  focus: BehaviourFocus | null;
  page: number;
}

export const initialBehaviour: BehaviourSelection = {
  window: '10m', period: 'recent', result: 'losses', focus: null, page: 0,
};

interface Contribution {
  match: MatchRecord;
  occurrences: number;
  selected: Sample;
  reference: Sample;
}

function incident(key: Incident) {
  return { key, matches: [] as Contribution[], recorded: { next: empty(), three: empty() },
    other: { next: empty(), three: empty() } };
}
type Rates = ReturnType<typeof pointRates>;
type PeriodContribution = Contribution & { during: Rates; outside: Rates };

function period(key: Ongoing) {
  return { key, matches: [] as PeriodContribution[], during: { rates: pointRates() }, outside: { rates: pointRates() } };
}

function pool<K extends string>(target: Record<K, Sample>, samples: Record<NoInfer<K>, Sample>) {
  for (const key of Object.keys(target) as K[]) {
    target[key].count += samples[key].count;
    target[key].total += samples[key].total;
  }
}

// Calculate each match independently. Only matches containing this observation
// contribute to either side of its comparison. Unobserved matches still count
// towards coverage. Pool point counts rather than averaging match percentages.
export function behaviourPatterns({ entries, from, to }: TrendPeriod) {
  const groups = {
    losses: new Map<Incident, ReturnType<typeof incident>>(),
    wins: new Map<Incident, ReturnType<typeof incident>>(),
    periods: new Map<Ongoing, ReturnType<typeof period>>(),
  };
  let observed = 0;
  for (const { match, summary: { situations, behaviour } } of entries) {
    if (!behaviour.tags.size && !behaviour.periods.length) continue;
    observed++;
    if (behaviour.tags.size) {
      const rows = incidentRows(situations, behaviour.tags);
      for (const kind of ['losses', 'wins'] as const) {
        for (const { key, recorded, other } of rows[kind]) {
          const group = groups[kind].get(key) ?? incident(key);
          pool(group.recorded, recorded);
          pool(group.other, other);
          group.matches.push({ match, occurrences: recorded.points.length, selected: recorded.next, reference: other.next });
          groups[kind].set(key, group);
        }
      }
    }
    if (behaviour.periods.length) {
      for (const { key, during, outside } of periodRows(situations, behaviour.periods)) {
        const group = groups.periods.get(key) ?? period(key);
        pool(group.during.rates, during.rates);
        pool(group.outside.rates, outside.rates);
        group.matches.push({ match, occurrences: during.ranges.length, selected: during.rates.won, reference: outside.rates.won,
          during: during.rates, outside: outside.rates });
        groups.periods.set(key, group);
      }
    }
  }
  return { ...groups, from, to, observed, completed: entries.length };
}

export type BehaviourPatterns = ReturnType<typeof behaviourPatterns>;
export type IncidentPattern = ReturnType<typeof incident>;
export type PeriodPattern = ReturnType<typeof period>;
export type BehaviourPattern = IncidentPattern | PeriodPattern;
