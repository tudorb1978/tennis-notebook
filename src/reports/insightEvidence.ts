import type { PointByPointStage } from './pointByPoint.ts';
import type { Sample, TrendMetric, TrendSummary } from './trendMetrics.ts';
import { percent, trendSeries, type TrendPeriod } from './trends.ts';

// These are editorial filters for deciding what to surface, not significance
// tests or performance targets for junior players.
export const limits = { sample: 30, matches: 3, coverage: 70, coverageChange: 15, support: 60, cards: 6 };

// A report describes the points actually recorded in its scope. A player
// insight additionally needs evidence that the finding recurs across matches.
export const reportSample = 8;
export type InsightPeriod = TrendPeriod & {
  report?: 'match' | 'event';
  stages?: readonly Pick<PointByPointStage, 'title' | 'stats'>[];
};

export type Coverage = (summary: TrendSummary) => Sample;

export function evidence(period: InsightPeriod, metric: Pick<TrendMetric, 'read'>, coverage: Coverage, label: string) {
  const series = trendSeries(period, metric);
  const observed = { count: 0, total: 0 };
  for (const { summary } of period.entries) {
    const sample = coverage(summary);
    observed.count += sample.count;
    observed.total += sample.total;
  }
  const entry = period.entries[0];
  // Only the serve, shot and rally metrics read set statistics. Sequences
  // can cross set boundaries and use the full point index instead.
  const sets = entry && period.stages && period.stages.length > 1
    ? period.stages.map(({ title, stats }) => ({ title, ...metric.read({ ...entry.summary, stats }) }))
    : undefined;
  return {
    ...(period.report && { report: period.report }),
    ...(sets && { sets }),
    label: period.report && label === 'Recent' ? (period.report === 'match' ? 'This match' : 'This event') : label, observed, coverage: percent(observed), from: period.from, to: period.to,
    count: series.count, total: series.total, rate: series.rate, matches: series.matches,
  };
}
export type Evidence = ReturnType<typeof evidence>;
export type Measured = Evidence & { rate: number; coverage: number };

export function sufficient(data: Evidence): data is Measured {
  if (data.rate === null || data.coverage === null || data.coverage < limits.coverage) return false;
  if (data.report) return data.total >= reportSample;
  return data.total >= limits.sample && data.matches.filter(m => m.total >= 3).length >= limits.matches;
}

function without(data: Sample, match: Sample) {
  return 100 * (data.count - match.count) / (data.total - match.total);
}

// Require the pattern to recur and survive removing any one match. Tiny
// samples still contribute to the pooled percentage, never a deciding vote.
export function recurring(data: Measured, test: (rate: number) => boolean) {
  if (data.report) return test(data.rate);
  let support = 0;
  for (const match of data.matches) {
    if (!test(without(data, match))) return false;
    if (match.total >= 3 && match.rate !== null && test(match.rate)) support++;
  }
  return support >= limits.matches && 100 * support >= limits.support * data.matches.filter(m => m.total).length;
}

// Compare two groups of points within the same matches. Removing a
// match removes both sides of that comparison together.
type PairedSeries = Sample & {
  report?: 'match' | 'event';
  rate: number;
  matches: (Sample & { rate: number | null })[];
};
export function pairedGap(a: PairedSeries, b: PairedSeries, minimum: number) {
  const sign = Math.sign(a.rate - b.rate);
  if (Math.abs(a.rate - b.rate) < minimum) return false;
  if (a.report && b.report) return true;
  let support = 0, contributing = 0;
  for (const [index, left] of a.matches.entries()) {
    const right = b.matches[index]!;
    if (left.total + right.total === 0) continue;
    contributing++;
    if (sign * (without(a, left) - without(b, right)) < minimum / 2) return false;
    if (left.total >= 3 && right.total >= 3 && left.rate !== null && right.rate !== null
      && sign * (left.rate - right.rate) > 0) support++;
  }
  return support >= limits.matches && 100 * support >= limits.support * contributing;
}

export function changed(recent: Measured, previous: Measured, minimum: number) {
  if (Math.abs(recent.coverage - previous.coverage) > limits.coverageChange) return false;
  const delta = recent.rate - previous.rate;
  const direction = Math.sign(delta);
  return Math.abs(delta) >= minimum
    && recurring(recent, rate => direction * (rate - previous.rate) >= minimum / 2)
    && recurring(previous, rate => direction * (recent.rate - rate) >= minimum / 2);
}
