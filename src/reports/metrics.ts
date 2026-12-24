import { strokes } from '../domain/points.ts';
import type { PlayerStats, StrokeCounts } from '../domain/points.ts';
import { strokeNames } from './report.ts';

export const strokeMetrics = [
  { key: 'winners', label: 'W', fullLabel: 'Winners' },
  { key: 'unforcedErrors', label: 'UFE', fullLabel: 'Unforced errors' },
  { key: 'forcedErrors', label: 'FE', fullLabel: 'Forced errors' },
] as const;

const counts = [
  { label: 'Points won', key: 'pointsWon' },
  { label: 'Aces', key: 'aces' },
  { label: 'Double faults', key: 'doubleFaults' },
] as const;

const rates = [
  { label: 'First serves in', count: 'firstServesIn', total: 'firstServesObserved' },
  { label: 'Second serves in', count: 'secondServesIn', total: 'secondServesObserved' },
  { label: 'Returns in', count: 'returnsIn', total: 'returnsObserved' },
] as const;

export function observedRate(count: number, total: number) {
  // Multiply first so a half-percent such as 23/40 rounds up reliably.
  return total === 0 ? null : { count, total, percent: Math.round(100 * count / total) };
}

export function countRows(players: readonly PlayerStats[]) {
  return counts.map(({ label, key }) => ({ label, values: players.map(player => player[key]) }));
}

export function rateRows(players: readonly PlayerStats[]) {
  return rates.map(({ label, count, total }) => ({
    label, values: players.map(player => observedRate(player[count], player[total])),
  }));
}

export function formattedRates(players: readonly PlayerStats[], missing: string) {
  return rateRows(players).map(({ label, values }) => ({
    label, values: values.map(rate => rate ? `${rate.percent}% (${rate.count}/${rate.total})` : missing),
  }));
}

export function strokeValues(counts: StrokeCounts) {
  return strokeMetrics.map(({ key }) => counts[key]);
}

export function strokeRows(players: readonly PlayerStats[]) {
  const totals = players.map(() => ({ winners: 0, unforcedErrors: 0, forcedErrors: 0 }));
  const rows = [];
  for (const stroke of strokes) {
    const values = players.map(player => player.byStroke[stroke]);
    if (!values.some(row => strokeValues(row).some(Boolean))) continue;
    values.forEach((row, i) => {
      for (const { key } of strokeMetrics) totals[i]![key] += row[key];
    });
    rows.push({ stroke, label: strokeNames[stroke], values });
  }
  return [...rows, { stroke: 'total', label: 'Total', values: totals }];
}
