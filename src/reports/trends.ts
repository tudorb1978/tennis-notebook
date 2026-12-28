import type { MatchRecord } from '../storage/model.ts';
import { matchSummary } from '../storage/validateHistory.ts';
import type { Sample, TrendMetric, TrendSummary } from './trendMetrics.ts';
import { resultLabel } from './report.ts';

export const windows = [
  { value: '5m', label: '5 matches' }, { value: '10m', label: '10 matches' },
  { value: '4w', label: '4 weeks' }, { value: '12w', label: '12 weeks' },
  { value: '26w', label: '26 weeks' }, { value: '52w', label: '52 weeks' },
] as const;
export type TrendWindow = typeof windows[number]['value'];
export interface TrendSelection {
  window: TrendWindow;
  metricId: string;
  period: 'recent' | 'previous';
  matchId?: string;
}

interface Entry { match: MatchRecord; summary: TrendSummary }
function daysBefore(date: string, days: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() - days);
  return result.toISOString().slice(0, 10);
}

export function buildPeriod(entries: Entry[], from = entries[0]?.match.date, to = entries.at(-1)?.match.date) {
  return { entries, from, to };
}

export function trendPeriods(matches: readonly MatchRecord[], playerId: string, window: TrendWindow | 'all') {
  const completed: Entry[] = [];
  for (const match of matches) {
    if (match.firstServer === null || match.players[0].id !== playerId) continue;
    const summary = matchSummary(match);
    if (summary.score.status === 'completed') completed.push({ match, summary });
  }
  completed.sort(({ match: a }, { match: b }) =>
    a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const end = completed.at(-1)?.match.date;
  if (!end) return null;
  if (window === 'all') return { recent: buildPeriod(completed), previous: buildPeriod([]) };
  const n = parseInt(window, 10);
  if (window.endsWith('m')) return {
    recent: buildPeriod(completed.slice(-n)), previous: buildPeriod(completed.slice(-2 * n, -n)),
  };
  // Inclusive, adjacent calendar windows anchored to the last match day.
  const start = daysBefore(end, n * 7 - 1);
  const prior = daysBefore(start, n * 7);
  return {
    recent: buildPeriod(completed.filter(e => e.match.date >= start), start, end),
    previous: buildPeriod(completed.filter(e => e.match.date >= prior && e.match.date < start), prior, daysBefore(start, 1)),
  };
}

export function percent({ count, total }: Sample) {
  return total ? 100 * count / total : null;
}
export function rateLabel(value: number | null) {
  return value === null ? '—' : `${Math.round(value * 10) / 10}%`;
}

export type TrendPeriod = ReturnType<typeof buildPeriod>;

export function combineSamples(samples: Sample[]) {
  // Pool opportunities, never the match percentages.
  const pooled = samples.reduce((sum, row) => ({
    count: sum.count + row.count, total: sum.total + row.total,
  }), { count: 0, total: 0 });
  return { ...pooled, rate: percent(pooled) };
}

export function trendSeries(period: TrendPeriod, metric: Pick<TrendMetric, 'read'>) {
  let contributing = 0, points = 0, serves = 0, endings = 0, strokes = 0, rallies = 0, directions = 0, errors = 0;
  const matches = period.entries.map(({ match, summary }) => {
    const sample = metric.read(summary);
    if (sample.total) contributing++;
    const { stats, score } = summary;
    points += stats.coverage.points;
    serves += stats.players[0].firstServesObserved + stats.players[1].firstServesObserved;
    endings += stats.coverage.endings;
    strokes += stats.coverage.strokes;
    rallies += stats.details.recordedRallies;
    directions += stats.details.recordedErrors;
    errors += stats.details.ownErrors;
    return {
      id: match.id, opponent: match.players[1].name, date: match.date, event: match.group, round: match.round,
      score: resultLabel(score), won: score.winner === 0, ...sample, rate: percent(sample),
    };
  });
  return {
    from: period.from, to: period.to, matches, contributing, ...combineSamples(matches),
    coverage: { points, serves, endings, strokes, rallies, directions, errors },
  };
}
export type TrendSeries = ReturnType<typeof trendSeries>;
