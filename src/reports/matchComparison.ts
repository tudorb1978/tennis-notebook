import type { MatchProjection } from '../domain/history.ts';
import { other, type Side } from '../domain/scoring.ts';
import type { PlayerStats } from '../domain/points.ts';
import { limits, reportSample } from './insightEvidence.ts';
import { strokeNames } from './report.ts';
import { percent, rateLabel } from './trends.ts';
import type { Sample } from './trendMetrics.ts';

type Names = readonly [string, string];
type Row = { label: string; values: readonly string[] };
type Difference = Row & {
  family: 'stroke' | 'serve' | 'return' | 'pressure' | 'rally';
  leader: Side;
  weight: number;
  sentence: string;
};

function signed(n: number) {
  return n > 0 ? '+' + n : String(n).replace('-', '−');
}

const enough = (observed: number, possible: number) =>
  possible > 0 && 100 * observed >= limits.coverage * possible;

// Compare two players within one completed match. The point groups overlap,
// so rank the contrasts for readability and never add them to explain a score.
export function matchComparison({ score, points, stats, hasScoreCorrections }: MatchProjection, names: Names) {
  if (score.status !== 'completed' || score.winner === null || points.length < 2 * reportSample) return null;
  const winner = score.winner, loser = other(winner);
  const { players, coverage, details } = stats;
  const findings: Difference[] = [];
  if (enough(coverage.strokes, coverage.points)) {
    for (const shot of ['forehand', 'backhand', 'volley', 'overhead'] as const) {
      const both = players.map(p => p.byStroke[shot]);
      const balances = both.map(s => s.winners - s.unforcedErrors);
      const gap = balances[0]! - balances[1]!;
      const endings = both.map(s => s.winners + s.unforcedErrors);
      if (Math.abs(gap) < 4 || Math.min(...endings) < 3 || endings[0]! + endings[1]! < reportSample) continue;
      const leader = gap > 0 ? 0 : 1;
      const opponent = other(leader);
      const title = strokeNames[shot];
      findings.push({
        label: title, family: 'stroke', leader, weight: Math.abs(gap),
        values: both.map((s, i) => `${s.winners} − ${s.unforcedErrors} = ${signed(balances[i]!)}`),
        sentence: `${names[leader]} had the better ${shot} balance (winners minus unforced errors), ${signed(balances[leader]!)} against ${signed(balances[opponent]!)} for ${names[opponent]}.`,
      });
    }
  }

  // A percentage gap carries more weight with more opportunities. Use the
  // smaller sample so that an uneven number of serves cannot inflate it.
  function compare(family: Difference['family'], label: string, verb: string, samples: Sample[]) {
    const size = Math.min(...samples.map(s => s.total));
    if (size < reportSample) return;
    const rates = samples.map(s => percent(s)!);
    const gap = rates[0]! - rates[1]!;
    const weight = Math.abs(gap) * size / 100;
    if (Math.abs(gap) < 12 || weight < 3) return;
    const leader = gap > 0 ? 0 : 1;
    const opponent = other(leader);
    findings.push({
      family, label, leader, weight,
      values: samples.map((s, i) => `${s.count}/${s.total} (${rateLabel(rates[i]!)})`),
      sentence: `${names[leader]} ${verb.replace('%', rateLabel(rates[leader]!))}, compared with ${rateLabel(rates[opponent]!)} for ${names[opponent]}.`,
    });
  }
  const service = (p: PlayerStats) => ({ count: p.servicePointsWon, total: p.servicePoints });
  if (players.every(p => enough(p.firstServesObserved, p.servicePoints))) {
    for (const which of ['first', 'second'] as const) {
      compare('serve', which === 'first' ? 'First serve points won' : 'Second serve points won',
        `won % of points on ${which} serve`, players.map(p => {
          const count = p[`${which}ServePointsWon`];
          return { count, total: count + p[`${which}ServePointsLost`] };
        }));
    }
  }
  if (!findings.some(f => f.family === 'serve')) {
    compare('serve', 'Service points won', 'won % of service points', players.map(service));
  }
  if (players.every((p, i) => {
    const server = players[i === 0 ? 1 : 0];
    return enough(p.returnsObserved, server.servicePoints - server.aces - server.doubleFaults);
  })) {
    compare('return', 'Returns in play', 'put % of recorded returns in play',
      players.map(p => ({ count: p.returnsIn, total: p.returnsObserved })));
  }

  function shared(family: 'pressure' | 'rally', label: string, description: string, won: number, lost: number) {
    compare(family, label, `won % of ${description}`, [won, lost].map(count => ({ count, total: won + lost })));
  }
  // A point can be a break, set and match point at once.
  const pressure = points.filter(p => p.stakes[0].length || p.stakes[1].length);
  const won = pressure.filter(p => p.winner === 0).length;
  shared('pressure', 'Pressure points won', 'break, set and match points', won, pressure.length - won);
  const early = details.serveAndReturn.won + details.serveAndReturn.lost;
  if (enough(details.recordedRallies - early, points.length - early)) {
    const r = details.rallies;
    shared('rally', '3–4 shots', 'rallies lasting 3–4 shots', r['under-5'].won, r['under-5'].lost);
    shared('rally', '5–10 shots', 'rallies lasting 5–10 shots', r['5-10'].won, r['5-10'].lost);
    const longer = (side: 'won' | 'lost') => r['11-15'][side] + r['16-20'][side] + r['21-plus'][side];
    shared('rally', '11+ shots', 'rallies lasting 11 shots or more', longer('won'), longer('lost'));
  }

  findings.sort((a, b) => b.weight - a.weight);
  const first = findings[0];
  if (!first) return null;
  const second = findings.find(f => f.leader !== first.leader)
    ?? findings.find(f => f.family !== first.family);
  const last = score.completedStages.at(-1);
  const tie = last?.kind === 'match-tie-break' ? last.points : last?.tieBreakPoints;
  const mixed = first.leader !== winner || players[winner].pointsWon <= players[loser].pointsWon;
  const context = hasScoreCorrections ? 'The score was adjusted. These comparisons use recorded points only.'
    : tie ? `${names[winner]} won the deciding tie-break ${tie[winner]}–${tie[loser]}.`
    : mixed ? `${names[winner]} won the match, but the numbers were mixed.`
    : first.family === 'stroke' ? `The ${first.label.toLowerCase()} looks like a key difference in ${names[winner]}’s win.`
    : '';
  const followUp = second?.family === 'stroke' && first.family === 'stroke'
    ? second.sentence.replace(' (winners minus unforced errors)', '') : second?.sentence;
  const summary = [context, first.sentence, followUp].filter(Boolean).join(' ');
  const rows: Row[] = [{ label: 'Points won', values: players.map(p => String(p.pointsWon)) }];
  for (const item of findings) rows.push({ label: item.label, values: item.values });
  const explanation = [
    findings.some(f => f.family === 'stroke') && `For each stroke, the balance is winners minus unforced errors. The final stroke was recorded on ${coverage.strokes} of ${coverage.points} points.`,
    findings.some(f => f.family === 'pressure') && 'A break, set or match point counts once even when several apply.',
    'These comparisons can include the same point more than once across rows.',
  ].filter(Boolean).join(' ');
  return { names, summary, rows, explanation };
}
export type MatchComparison = NonNullable<ReturnType<typeof matchComparison>>;
