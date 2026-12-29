import type { MatchProjection } from '../domain/history.ts';
import { behaviourScope } from './behaviour.ts';
import { indexSituations } from '../domain/situations.ts';
import { indexBehaviour, incidents, ongoing } from '../domain/observations.ts';
import type { BehaviourFocus, BehaviourPatterns, IncidentPattern, PeriodPattern } from './behaviourPatterns.ts';
import { incidentRows, type IncidentRow } from './incidentResponse.ts';
import { limits, pairedGap, reportSample } from './insightEvidence.ts';
import { periodMetrics, periodRows, type PeriodRow } from './periodPerformance.ts';
import type { Sample } from './trendMetrics.ts';
import { percent } from './trends.ts';

type Pair = readonly [Sample, Sample];
type Comparison = { label: string; samples: Pair; three?: Pair };
export interface BehaviourInsight {
  focus: BehaviourFocus;
  title: string;
  text: string;
  evidence: string;
}
export interface BehaviourTable {
  title: string;
  detail: string;
  columns: readonly [string, string];
  rows: Comparison[];
}

// A printable snapshot contains only counts and labels. Match records, free
// text, opponent observations and the underlying point log stay out of it.
export interface BehaviourAnalysis {
  coverage: string;
  tables: BehaviourTable[];
  insights: BehaviourInsight[];
}

export interface BehaviourOptions {
  includeBehaviourAnalysis?: boolean;
  includeBehaviourInsights?: boolean;
}

export function selectedBehaviour(data: BehaviourAnalysis | undefined, options: BehaviourOptions) {
  if (!data) return {};
  const tables = options.includeBehaviourAnalysis ? data.tables : [];
  const insights = options.includeBehaviourInsights ? data.insights : [];
  return tables.length || insights.length ? { behaviour: { coverage: data.coverage, tables, insights } } : {};
}

export const behaviourCaution = 'An unmarked point means no tag was recorded. The figures alone cannot explain the difference.';

export function behaviourRate(sample: Sample) {
  const rate = percent(sample);
  return rate === null ? '—' : Math.round(rate) + '% (' + sample.count + '/' + sample.total + ')';
}

const gap = 10;
// These thresholds control which comparisons get highlighted. All measured
// results, including small samples, remain available in the tables.
export const behaviourCriteria = {
  match: `At least ${reportSample} results in each group and a gap of ${gap} percentage points or more.`,
  player: `At least ${limits.sample} results in each group and a gap of ${gap} percentage points or more. The difference must recur in at least ${limits.matches} matches and hold up when any one match is removed.`,
};

function difference([first, second]: Pair, matches: Pair[] | null) {
  const minimum = matches ? limits.sample : reportSample;
  if (Math.min(first.total, second.total) < minimum) return 0;
  const a = percent(first)!, b = percent(second)!;
  const distance = Math.abs(a - b);
  if (distance < gap) return 0;
  if (matches) {
    // Use the same recurrence and leave-one-match-out checks as shot insights.
    const series = (sample: Sample, rate: number, side: 0 | 1) => ({
      ...sample, rate, matches: matches.map(pair => ({ ...pair[side], rate: percent(pair[side]) })),
    });
    if (!pairedGap(series(first, a, 0), series(second, b, 1), gap)) return 0;
  }
  return distance;
}

type Metric = typeof periodMetrics[number][0];
const measures: Record<Metric, string> = {
  won: 'points were won', serving: 'service points were won', returning: 'return points were won',
  firstIn: 'first serves went in', doubleFaults: 'recorded service points ended in a double fault',
  winners: 'recorded points ended in a winner by the player', errors: 'recorded points ended in an unforced error by the player',
};
function coverage(metric: Metric, rates: PeriodRow['during']['rates']) {
  const attempts = metric === 'firstIn' || metric === 'doubleFaults' ? rates.serving.total
    : metric === 'winners' || metric === 'errors' ? rates.won.total : rates[metric].total;
  return attempts ? 100 * rates[metric].total / attempts : 0;
}

function analyse(losses: Iterable<IncidentRow | IncidentPattern>, wins: Iterable<IncidentRow | IncidentPattern>,
  periods: Iterable<PeriodRow | PeriodPattern>, scope: string) {
  const tables: BehaviourTable[] = [];
  const candidates: (BehaviourInsight & { distance: number })[] = [];
  for (const [kind, entries] of [['losses', losses], ['wins', wins]] as const) {
    const result = kind === 'losses' ? 'lost' : 'won';
    const rows: Comparison[] = [];
    for (const row of entries) {
      const { key, recorded, other } = row;
      const title = incidents[key].title;
      const matches = 'matches' in row ? row.matches : null;
      const count = 'matches' in row ? row.matches.reduce((n, m) => n + m.occurrences, 0) : row.recorded.points.length;
      const suffix = matches ? ' · ' + matchCount(matches.length) : '';
      rows.push({ label: title + ' (' + count + ')' + suffix, samples: [recorded.next, other.next], three: [recorded.three, other.three] });
      const distance = difference([recorded.next, other.next], matches?.map(m => [m.selected, m.reference]) ?? null);
      if (distance) candidates.push({
        distance, focus: { kind, key }, title: title + ' · after points ' + result,
        text: 'The player won ' + behaviourRate(recorded.next) + ' of points following a tagged ' +
          (kind === 'wins' ? 'win' : 'loss') + ', compared with ' + behaviourRate(other.next) + ' after other ' + kind + '.',
        evidence: matches ? 'Compared across ' + matchCount(matches.length) : count + ' recorded incidents',
      });
    }
    if (rows.length) tables.push({
      title: 'After points ' + result, columns: ['With tag', 'Without tag'], rows,
      detail: 'Points won after each incident compared with other points with the same result. Next 3 counts points in complete groups of three, which can overlap.',
    });
  }
  for (const row of periods) {
    const { key, during, outside } = row;
    const title = ongoing[key].title;
    const matches = 'matches' in row ? row.matches : null;
    const count = 'matches' in row ? row.matches.reduce((n, m) => n + m.occurrences, 0) : row.during.ranges.length;
    const detail = count + (count === 1 ? ' period' : ' periods') + (matches ? ' across ' + matchCount(matches.length) : '');
    const rows: Comparison[] = [];
    for (const [metric, label] of periodMetrics) {
      const a = during.rates[metric], b = outside.rates[metric];
      if (!a.total && !b.total) continue;
      rows.push({ label, samples: [a, b] });
      const ca = coverage(metric, during.rates), cb = coverage(metric, outside.rates);
      if (Math.min(ca, cb) < limits.coverage || Math.abs(ca - cb) > limits.coverageChange) continue;
      const distance = difference([a, b], matches?.map(m => [m.during[metric], m.outside[metric]]) ?? null);
      if (distance) candidates.push({
        distance, focus: { kind: 'periods', key }, title: title + ' · ' + label.toLowerCase(),
        text: (count === 1 ? 'During this period, ' : 'During these periods, ') + behaviourRate(a) + ' of ' + measures[metric] +
          ' compared with ' + behaviourRate(b) + ' outside ' + (count === 1 ? 'it.' : 'them.'),
        evidence: detail,
      });
    }
    tables.push({ title, detail, columns: ['During', 'Outside'], rows });
  }
  // Limit the space given to a single tag even when several metrics qualify.
  const insights: BehaviourInsight[] = [];
  for (const { distance, ...finding } of candidates.sort((a, b) => b.distance - a.distance)) {
    if (insights.some(({ focus }) => focus.key === finding.focus.key &&
      (focus.kind === 'periods') === (finding.focus.kind === 'periods'))) continue;
    insights.push(finding);
    if (insights.length === 3) break;
  }
  return { coverage: scope, tables, insights };
}

function matchCount(n: number) {
  return n + (n === 1 ? ' match' : ' matches');
}

export function matchBehaviourAnalysis(projection: MatchProjection, stage: number | null = null) {
  const { tags, periods } = indexBehaviour(projection.points, projection.periods);
  const scope = stage === null ? 'This match only.' : 'Selected set or tie-break only';
  if (!tags.size && !periods.length) return { coverage: scope, tables: [], insights: [] };
  const { start, end, ranges } = behaviourScope(projection, stage);
  const index = indexSituations(projection);
  const { losses, wins } = incidentRows(index, tags, start, end);
  return analyse(losses, wins, periodRows(index, ranges, start, end), scope);
}

export function playerBehaviourAnalysis(data: BehaviourPatterns) {
  return analyse(data.losses.values(), data.wins.values(), data.periods.values(),
    'Observations in ' + data.observed + ' of ' + data.completed + ' completed matches. Each comparison uses matches containing that tag.');
}
