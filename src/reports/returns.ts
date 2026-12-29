import type { PlayerStats } from '../domain/points.ts';
import { returnBreakdown, returnStrokes, type ReturnFigures, type ReturnFilter } from '../domain/returns.ts';
import { observedRate } from './metrics.ts';
import { strokeNames } from './report.ts';

export const returnFilters = [
  { value: 'all', label: 'All serves' },
  { value: 'first', label: 'First serve' },
  { value: 'second', label: 'Second serve' },
] as const;

export const returnExplanation = 'Aces, double faults and unrecorded returns are excluded. Outright winners count as successful returns. Rally win rate covers only points where play continued.';
export const strokeExplanation = 'Attempts show each stroke’s share. The receiver’s stroke can differ from the intended serve direction.';

export function returnReport(player: PlayerStats) {
  const { returns } = player;
  const all = returnBreakdown(returns, 'all');
  const first = returnBreakdown(returns, 'first');
  const second = returnBreakdown(returns, 'second');
  const unknownServe = all.total.attempts - first.total.attempts - second.total.attempts;
  return { all, first, second, unknownServe };
}
type Report = ReturnType<typeof returnReport>;

export function returnCoverage(reports: Report[], names: readonly string[], filter: ReturnFilter) {
  return reports.map((r, index) => {
    const notes = [];
    if (r[filter].skipped) notes.push(`${r[filter].skipped} unrecorded`);
    if (filter === 'all' && r.unknownServe) notes.push(`${r.unknownServe} with unknown serve number (all serves only)`);
    return notes.length ? `${names[index]} · ${notes.join(', ')}` : '';
  }).filter(Boolean).join('   ·   ');
}

export function strokeColumns(group: Report[ReturnFilter]) {
  return returnStrokes.filter(key => key !== 'unknown' || group.unknown.attempts)
    .map(key => ({ name: key === 'unknown' ? 'Unknown' : strokeNames[key], figures: group[key] }));
}

export function returnRate(count: number, total: number) {
  const rate = observedRate(count, total);
  return rate ? `${count} (${rate.percent}%)` : '—';
}

export function returnRows(columns: ReturnFigures[], groupAttempts?: number) {
  const row = (label: string, value: (c: ReturnFigures) => string | number) =>
    ({ label, values: columns.map(value) });
  const metric = (label: string, key: keyof ReturnFigures) => row(label, c => returnRate(c[key], c.attempts));
  return [
    row('Attempts', c => groupAttempts ? returnRate(c.attempts, groupAttempts) : c.attempts || '—'),
    metric('Returns in', 'returned'),
    metric('Return winners', 'winners'),
    metric('Missed returns', 'missed'),
    metric('Unforced errors', 'unforced'),
    metric('Forced errors', 'forced'),
    metric('Unclassified misses', 'unclassified'),
    metric('Points won', 'won'),
    metric('Rallies started', 'rallies'),
    row('Rallies won', c => returnRate(c.ralliesWon, c.rallies)),
  ];
}
