import type { MatchProjection } from '../domain/history.ts';
import type { StrokeCounts } from '../domain/points.ts';
import { other, type Side } from '../domain/scoring.ts';
import { limits, reportSample } from './insightEvidence.ts';
import { strokeTotals } from './metrics.ts';
import { rateLabel } from './trends.ts';

type Names = readonly [string, string];
type Stats = MatchProjection['stats'];
type Counts = readonly [StrokeCounts, StrokeCounts];
type Row = { label: string; values: readonly string[]; leader?: Side | null };
type Battle = { title: string; verdict: string; rows: Row[]; note: string };

export const signed = (n: number) => n > 0 ? '+' + n : String(n).replace('-', '−');
export const enough = (observed: number, possible: number) =>
  possible > 0 && 100 * observed >= limits.coverage * possible;

function leader(difference: number): Side | null {
  return difference > 0 ? 0 : difference < 0 ? 1 : null;
}

// The coaching guide applies to first serves in, never to points won on serve.
export function firstServeRating(percent: number) {
  if (percent > 80) return 'Very good';
  if (percent >= 75) return 'Good';
  if (percent >= 65) return 'Average';
  return percent <= 55 ? 'Very low' : 'Low';
}

function firstServe(players: Stats['players'], names: Names) {
  if (!players.every(p => p.firstServesObserved >= reportSample && enough(p.firstServesObserved, p.servicePoints))) return null;
  const rates = players.map(p => 100 * p.firstServesIn / p.firstServesObserved);
  // Subtract before rounding. Different sample sizes can yield equal rates.
  const gap = Math.round((rates[0]! - rates[1]!) * 10) / 10;
  const best = leader(gap);
  const verdict = best === null ? 'The first serve percentages were level.'
    : `${names[best]} led the first serve battle by ${Math.abs(gap)} percentage ${Math.abs(gap) === 1 ? 'point' : 'points'}.`;
  const first = { label: 'First serve %', values: rates.map(rateLabel), leader: best };
  const rows: Row[] = [
    { ...first, values: players.map((p, i) => `${first.values[i]} (${p.firstServesIn}/${p.firstServesObserved})`) },
    { label: 'Guide', values: rates.map(firstServeRating) },
  ];
  for (const order of ['first', 'second'] as const) {
    rows.push({ label: order === 'first' ? 'Won on 1st serve' : 'Won on 2nd serve', values: players.map(p => {
      const won = p[`${order}ServePointsWon`];
      const total = won + p[`${order}ServePointsLost`];
      return total ? `${rateLabel(100 * won / total)} (${won}/${total})` : '—';
    }) });
  }
  let effect = '';
  if (best !== null) {
    const p = players[best];
    const firstCount = p.firstServePointsWon + p.firstServePointsLost;
    const secondCount = p.secondServePointsWon + p.secondServePointsLost;
    if (Math.min(firstCount, secondCount) >= reportSample) {
      effect = `${names[best]} won ${rateLabel(100 * p.firstServePointsWon / firstCount)} of first serve points and ${rateLabel(100 * p.secondServePointsWon / secondCount)} on second serve.`;
    }
  }
  const battle: Battle = {
    title: 'First serve battle', verdict: [verdict, effect].filter(Boolean).join(' '), rows,
    note: 'First serve guide · Very low up to 55%, low below 65%, average from 65%, good from 75%, very good above 80%.',
  };
  return { first, battle, gap: Math.abs(gap), verdict };
}

// Use the same point-ending counts as the shot breakdown. The shot that
// caused a forced error is unknown, so it never earns a winner here.
function shotBalance(counts: Counts, names: Names, forehand: boolean) {
  const balance = counts.map(c => c.winners - c.unforcedErrors);
  const gap = balance[0]! - balance[1]!;
  const best = leader(gap);
  const fewer = leader(counts[1].unforcedErrors - counts[0].unforcedErrors);
  const difference = Math.abs(counts[0].unforcedErrors - counts[1].unforcedErrors);
  const error = (n: number) => `${forehand ? 'forehand ' : ''}unforced error${n === 1 ? '' : 's'}`;
  const errors = !counts[0].unforcedErrors && !counts[1].unforcedErrors ? `Neither player made ${forehand ? 'a forehand' : 'an'} unforced error.`
    : fewer === null ? `Both players made ${counts[0].unforcedErrors} ${error(counts[0].unforcedErrors)}.`
    : `${names[fewer]} made ${difference} fewer ${error(difference)} than ${names[other(fewer)]}.`;
  const label = forehand ? 'forehand balance' : 'shotmaking balance';
  const result = best === null ? `The ${label} was level at ${signed(balance[0]!)}.`
    : `${names[best]} led on ${label} (${signed(balance[best]!)} vs ${signed(balance[other(best)]!)}).`;
  const verdict = best !== null && best === fewer
    ? `${names[best]} made ${difference} fewer ${error(difference)} and led the ${label} ${signed(balance[best]!)} to ${signed(balance[other(best)]!)}.`
    : errors + ' ' + result;
  // Explain whether extra winners covered the extra errors, even for a tie.
  let tradeOff = '';
  if (!forehand && fewer !== null) {
    const risk = other(fewer);
    const extra = counts[risk].winners - counts[fewer].winners;
    if (extra > 0) {
      const outcome = extra === difference ? 'exactly offset' : extra > difference ? 'more than offset' : 'didn’t cover';
      tradeOff = `${names[risk]}’s ${extra} extra winner${extra === 1 ? '' : 's'} ${outcome} the ${difference} extra ${error(difference)}.`;
    }
  }
  const errorRow = { label: 'Unforced errors', values: counts.map(c => String(c.unforcedErrors)), leader: fewer };
  const balanceRow = { label: 'Balance', values: balance.map(signed), leader: best };
  const rows = [
    { label: 'Winners', values: counts.map(c => String(c.winners)) },
    errorRow, balanceRow,
  ];
  return { errors, result, verdict, tradeOff, gap: Math.abs(gap), errorRow, balanceRow, rows };
}

export function coachingBattles({ players, coverage }: Stats, names: Names) {
  const battles: Battle[] = [];
  const overview: Row[] = [];
  const serve = firstServe(players, names);
  if (serve) {
    battles.push(serve.battle);
    overview.push(serve.first);
  }

  const known = enough(coverage.endings, coverage.points);
  const overall = known ? shotBalance([strokeTotals(players[0]), strokeTotals(players[1])], names, false) : null;
  if (overall) {
    const { errors, result, tradeOff, errorRow, balanceRow, rows } = overall;
    overview.push(errorRow, { ...balanceRow, label: 'Shot balance' });
    battles.push({
      title: 'Unforced errors battle', verdict: errors, rows: [
        errorRow, { label: 'Double faults', values: players.map(p => String(p.doubleFaults)) },
      ],
      note: `Double faults count as unforced errors. Endings recorded for ${coverage.endings} of ${coverage.points} points.`,
    }, {
      title: 'Shotmaking quality battle', verdict: [result, tradeOff].filter(Boolean).join(' '), rows,
      note: 'Balance = winners minus unforced errors across all strokes. Aces count as winners.',
    });
  }

  const shots = [players[0].byStroke.forehand, players[1].byStroke.forehand] as const;
  const forehand = enough(coverage.strokes, coverage.points)
    && shots.reduce((n, s) => n + s.winners + s.unforcedErrors, 0) >= reportSample
    ? shotBalance(shots, names, true) : null;
  if (forehand) {
    overview.push({ ...forehand.errorRow, label: 'Forehand unforced errors' }, { ...forehand.balanceRow, label: 'Forehand balance' });
    battles.push({
      title: 'Forehand battle', verdict: forehand.verdict, rows: forehand.rows,
      note: `Forehand winners minus forehand unforced errors. The last stroke was recorded for ${coverage.strokes} of ${coverage.points} points.`,
    });
  }

  // A forehand is part of the overall balance. These are comparisons of
  // overlapping groups, not independent votes for who should have won.
  const headline = serve && (serve.gap >= 10 || !overall) ? serve.verdict
    : forehand && overall && forehand.gap >= Math.max(4, overall.gap) ? forehand.verdict
    : overall ? overall.tradeOff || overall.verdict : '';
  const balanceNote = overall || forehand ? 'Balance = winners minus unforced errors.' : null;
  return { battles, overview, headline, balanceNote };
}
