import { errorTypeKeys, errorTypes, rallyBands, serveFaultKeys, type ErrorType } from '../domain/pointDetails.ts';
import type { PointDetailStats } from '../domain/pointDetails.ts';
import { strokes } from '../domain/points.ts';
import type { PlayerStats, StrokeCounts, summarisePoints } from '../domain/points.ts';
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
  { label: 'Return winners', key: 'returnWinners' },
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

export function countRows(players: readonly PlayerStats[], missing = '—') {
  return counts.map(({ label, key }) => ({
    label, values: players.map(player => {
      if (key === 'pointsWon') return player.pointsWon;
      const observed = key === 'returnWinners' ? player.returnsObserved : player.serveOutcomesObserved;
      return observed ? player[key] : missing;
    }),
  }));
}

export function coverageLabel({ players, coverage }: ReturnType<typeof summarisePoints>) {
  const { points, endings, strokes } = coverage;
  if (!points) return 'No points recorded.';
  const serves = players[0].serveOutcomesObserved + players[1].serveOutcomesObserved;
  const returns = players[0].returnsObserved + players[1].returnsObserved;
  if (!serves && !endings) return 'No serve, return or shot outcomes recorded.';
  return [
    `Serve outcomes ${serves}/${points}`,
    `Returns observed ${returns}`,
    `Endings ${endings}/${points}`,
    endings ? `Strokes ${strokes}/${endings}` : '',
  ].filter(Boolean).join(' · ');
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

// Counters belong to the actual server. All report rows use our player's perspective.
export function servePointResults(players: readonly [PlayerStats, PlayerStats]) {
  const [own, opponent] = players;
  return {
    ownFirst: { label: 'Own 1st serve', won: own.firstServePointsWon, lost: own.firstServePointsLost },
    ownSecond: { label: 'Own 2nd serve', won: own.secondServePointsWon, lost: own.secondServePointsLost },
    facingFirst: { label: 'Opp. 1st serve', won: opponent.firstServePointsLost, lost: opponent.firstServePointsWon },
    facingSecond: { label: 'Opp. 2nd serve', won: opponent.secondServePointsLost, lost: opponent.secondServePointsWon },
  };
}

export function servePointTable(name: string, players: readonly [PlayerStats, PlayerStats]) {
  const results = Object.values(servePointResults(players));
  const known = results.reduce((sum, row) => sum + row.won + row.lost, 0);
  if (!known) return null;
  const total = players[0].pointsWon + players[1].pointsWon;
  return {
    title: `Points by serve · ${name}`,
    detail: `Serve number known for ${known} of ${total} points. Double faults count as second serves.`,
    columns: ['Won', 'Lost'] as const,
    rows: results.map(({ label, won, lost }) => {
      const attempts = won + lost;
      const win = attempts ? Math.round(1000 * won / attempts) : 0;
      const cell = (count: number, tenths: number) => attempts ? `${tenths / 10}% (${count}/${attempts})` : '—';
      return { label, values: [cell(won, win), cell(lost, 1000 - win)] };
    }),
  };
}

export function strokeValues(counts: StrokeCounts) {
  return strokeMetrics.map(({ key }) => counts[key]);
}

export function strokeTotals(player: PlayerStats): StrokeCounts {
  const total = { winners: 0, unforcedErrors: 0, forcedErrors: 0 };
  for (const stroke of strokes) {
    for (const { key } of strokeMetrics) total[key] += player.byStroke[stroke][key];
  }
  return total;
}

export function strokeRows(players: readonly PlayerStats[]) {
  const rows = [];
  for (const stroke of strokes) {
    const values = players.map(player => player.byStroke[stroke]);
    if (!values.some(row => strokeValues(row).some(Boolean))) continue;
    rows.push({ stroke, label: strokeNames[stroke], values });
  }
  return [...rows, { stroke: 'total', label: 'Total', values: players.map(strokeTotals) }];
}

function shareOfTotal(count: number, total: number) {
  return `${Math.round(1000 * count / total) / 10}%`;
}

export function pointDetailTables(stats: PointDetailStats, section: 'serve' | 'other' | 'all' = 'all') {
  const tables: { title: string; detail: string; label: string; columns: string[]; rows: (string | number)[][]; footerRows: number; footnote?: string }[] = [];
  // Keep the usual table compact when the extra miss types haven't occurred.
  const heading = (key: ErrorType) => key === 'net' ? 'Net' : errorTypes[key];
  if (section !== 'other' && stats.serveFaults) {
    const faults = stats.serveFaults;
    const keys = serveFaultKeys.filter(key => key !== 'complete-miss' || faults.first[key] || faults.second[key]);
    const first = keys.map(key => faults.first[key]);
    const second = keys.map(key => faults.second[key]);
    const rows = (label: string, counts: number[]) => {
      const total = counts.reduce((sum, count) => sum + count, 0);
      return [
        [label, ...counts, total],
        [label === 'Total' ? '% of faults' : label + ' %', ...counts.map(count => total ? shareOfTotal(count, total) : '—'), ''],
      ];
    };
    tables.push({
      title: 'Serve faults by type', label: 'Serve', columns: [...keys.map(heading), 'Total'],
      detail: 'Percentages include unknown faults. Second faults are double faults.',
      rows: [...rows('First', first), ...rows('Second', second), ...rows('Total', first.map((count, i) => count + second[i]!))],
      footerRows: 2,
    });
  }
  if (section === 'serve') return tables;
  if (stats.recordedRallies) {
    const rallyRow = (label: string, { won, lost }: PointDetailStats['allPoints']) => {
      const total = won + lost;
      const winRate = observedRate(won, total);
      return [label, won, lost, winRate ? `${winRate.percent}%` : '—', total, shareOfTotal(total, stats.totalPoints)];
    };
    tables.push({
      title: 'Points by rally length', label: 'Category', columns: ['Won', 'Lost', 'Win %', 'Total', 'Share'],
      detail: `${stats.recordedRallies} of ${stats.totalPoints} points classified. Share includes all points.`,
      rows: [
        rallyRow('Serve & return (1–2)*', stats.serveAndReturn),
        ...rallyBands.map(({ key, title, range }) => rallyRow(`${title} (${range})`, stats.rallies[key])),
        rallyRow('Unknown rally length', stats.unknownRallies),
        rallyRow('Total', stats.allPoints),
      ], footerRows: 1,
      footnote: '* Includes aces, double faults, missed returns and return winners.',
    });
  }
  if (stats.ownErrors) {
    const keys = errorTypeKeys.filter(key => (key !== 'complete-miss' && key !== 'lack-of-effort') || stats.errors[key]);
    const typeCounts = (errors: PointDetailStats['errors']) => keys.map(key => errors[key]);
    const values = (errors: PointDetailStats['errors']) => {
      const counts = typeCounts(errors);
      const total = counts.reduce((sum, count) => sum + count, 0);
      return [...counts, total, shareOfTotal(total, stats.ownErrors)];
    };
    const rows = strokes.flatMap(stroke => {
      const counts = stats.byStroke[stroke];
      return counts ? [[strokeNames[stroke], ...values(counts)]] : [];
    });
    tables.push({
      title: 'Unforced errors by type', label: 'Stroke', columns: [...keys.map(heading), 'Total', 'Share'],
      detail: `Type known for ${stats.recordedErrors} of ${stats.ownErrors} unforced errors. Share includes all unforced errors.`,
      rows: [
        ...rows,
        ['Total', ...values(stats.errors)],
        ['% by type', ...typeCounts(stats.errors).map(count => shareOfTotal(count, stats.ownErrors)), '', ''],
      ], footerRows: 2,
    });
  }
  return tables;
}
