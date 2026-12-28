import type { Sample, TrendMetric, TrendSummary } from './trendMetrics.ts';
import { percent, trendSeries, type TrendPeriod } from './trends.ts';

// These are editorial filters for deciding what to surface, not significance
// tests or performance targets for junior players.
export const limits = { sample: 30, matches: 3, coverage: 70, coverageChange: 15, support: 60, cards: 6 };

export type Coverage = (summary: TrendSummary) => Sample;

export function evidence(period: TrendPeriod, metric: Pick<TrendMetric, 'read'>, coverage: Coverage, label: string) {
  const series = trendSeries(period, metric);
  const observed = { count: 0, total: 0 };
  for (const { summary } of period.entries) {
    const sample = coverage(summary);
    observed.count += sample.count;
    observed.total += sample.total;
  }
  return {
    label, observed, coverage: percent(observed), from: period.from, to: period.to,
    count: series.count, total: series.total, rate: series.rate, matches: series.matches,
  };
}
export type Evidence = ReturnType<typeof evidence>;
export type Measured = Evidence & { rate: number; coverage: number };

export function sufficient(data: Evidence): data is Measured {
  return data.total >= limits.sample && data.rate !== null
    && data.coverage !== null && data.coverage >= limits.coverage
    && data.matches.filter(m => m.total >= 3).length >= limits.matches;
}

function without(data: Measured, match: Sample) {
  return 100 * (data.count - match.count) / (data.total - match.total);
}

// Require the pattern to recur and survive removing any one match. Tiny
// samples still contribute to the pooled percentage, never a deciding vote.
export function recurring(data: Measured, test: (rate: number) => boolean) {
  let support = 0;
  for (const match of data.matches) {
    if (!test(without(data, match))) return false;
    if (match.total >= 3 && match.rate !== null && test(match.rate)) support++;
  }
  return support >= limits.matches && 100 * support >= limits.support * data.matches.filter(m => m.total).length;
}

// Compare two groups of points within the same matches. Removing a
// match removes both sides of that comparison together.
export function pairedGap(a: Measured, b: Measured, minimum: number) {
  const sign = Math.sign(a.rate - b.rate);
  if (Math.abs(a.rate - b.rate) < minimum) return false;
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
