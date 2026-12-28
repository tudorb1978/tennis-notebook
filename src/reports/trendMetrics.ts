import { incidents } from '../domain/observations.ts';
import { rallyBands, errorDirections, directionKeys } from '../domain/pointDetails.ts';
import { playerNoteGroups } from '../domain/pointNotes.ts';
import { strokes } from '../domain/points.ts';
import type { matchSummary } from '../storage/validateHistory.ts';
import { servePointResults, strokeMetrics } from './metrics.ts';
import { strokeNames } from './report.ts';

export type TrendSummary = ReturnType<typeof matchSummary>;
export interface Sample { count: number; total: number }
export interface TrendMetric {
  id: string;
  label: string;
  description: string;
  read: (summary: TrendSummary) => Sample;
}

const sample = (count: number, total: number) => ({ count, total });
const result = ({ won, lost }: { won: number; lost: number }) => sample(won, won + lost);
const metric = (id: string, label: string, description: string, read: TrendMetric['read']): TrendMetric =>
  ({ id, label, description, read });

function serve(id: keyof ReturnType<typeof servePointResults>, label: string) {
  return metric(id, label, 'Only points with a known serve number. Double faults count as second serves.',
    ({ stats }) => result(servePointResults(stats.players)[id]));
}

export const metricGroups: { title: string; metrics: TrendMetric[] }[] = [
  { title: 'Results', metrics: [
    metric('points', 'Points won', 'Share of all recorded points won.', ({ stats }) => result(stats.details.allPoints)),
    metric('matches', 'Matches won', 'Completed matches, including standalone tie-breaks.', ({ score }) => sample(Number(score.winner === 0), 1)),
    metric('sets', 'Sets won', 'Completed sets only. Match tie-breaks are excluded.', ({ score }) => {
      const sets = score.completedStages.filter(stage => stage.kind === 'set');
      return sample(sets.filter(set => set.winner === 0).length, sets.length);
    }),
  ] },
  { title: 'Serving', metrics: [
    serve('ownFirst', '1st serve points won'),
    serve('ownSecond', '2nd serve points won'),
    metric('firstIn', 'First serves in', 'First serves in out of all observed first serves.', ({ stats: { players: [p] } }) =>
      sample(p.firstServesIn, p.firstServesObserved)),
    metric('secondIn', 'Second serves in', 'Second serves in out of all observed second serves.', ({ stats: { players: [p] } }) =>
      sample(p.secondServesIn, p.secondServesObserved)),
    metric('doubleFaults', 'Double faults', 'Double faults per 100 observed service outcomes.', ({ stats: { players: [p] } }) =>
      sample(p.doubleFaults, p.serveOutcomesObserved)),
    metric('aces', 'Aces', 'Aces per 100 observed service outcomes.', ({ stats: { players: [p] } }) =>
      sample(p.aces, p.serveOutcomesObserved)),
    metric('serving', 'All service points won', 'Includes points with an unknown serve number.', ({ stats: { players: [p] } }) =>
      sample(p.servicePointsWon, p.servicePoints)),
  ] },
  { title: 'Returning', metrics: [
    serve('facingFirst', 'Points won vs 1st serve'),
    serve('facingSecond', 'Points won vs 2nd serve'),
    metric('returning', 'All return points won', 'All points receiving, including aces and double faults.', ({ stats: { players: [, o] } }) =>
      sample(o.servicePoints - o.servicePointsWon, o.servicePoints)),
    metric('returnsIn', 'Returns in', 'Returns in, including winners, out of observed returns.', ({ stats: { players: [p] } }) =>
      sample(p.returnsIn, p.returnsObserved)),
    metric('returnWinners', 'Return winners', 'Winners out of observed returns.', ({ stats: { players: [p] } }) =>
      sample(p.returnWinners, p.returnsObserved)),
  ] },
  { title: 'Rallies', metrics: [
    metric('serveReturn', 'Serve & return (1–2) won', 'Points won on aces, double faults, missed returns and return winners.',
      ({ stats }) => result(stats.details.serveAndReturn)),
    ...rallyBands.map(band => metric(band.key, `${band.title} (${band.range}) won`, 'Points won in this rally length. Unclassified rallies are excluded.',
      ({ stats }) => result(stats.details.rallies[band.key]))),
  ] },
  { title: 'Pressure', metrics: (['break', 'set', 'match'] as const).flatMap(kind => {
    const label = kind[0]!.toUpperCase() + kind.slice(1) + ' points';
    return [
      metric(kind + '-won', label + ' converted', 'Chances won out of all opportunities.', ({ stats }) => result(stats.players[0].pressurePoints[kind].chances)),
      metric(kind + '-saved', label + ' saved', 'Points saved out of all chances faced.', ({ stats }) => result(stats.players[0].pressurePoints[kind].faced)),
    ];
  }) },
  ...strokeMetrics.map(({ key, fullLabel }) => ({
    title: fullLabel,
    metrics: (['all', ...strokes] as const).map(stroke => metric(key + '-' + stroke,
      stroke === 'all' ? fullLabel : `${stroke === 'unknown' ? 'Unknown stroke' : strokeNames[stroke]} · ${fullLabel.toLowerCase()}`,
      stroke === 'all' || stroke === 'unknown'
        ? 'Per 100 recorded endings. Aces count as winners and double faults as unforced errors.'
        : 'Per 100 points with a known final stroke. Aces count as winners and double faults as unforced errors.',
      ({ stats }) => {
        const shots = stats.players[0].byStroke;
        const count = stroke === 'all' ? strokes.reduce((n, s) => n + shots[s][key], 0) : shots[stroke][key];
        return sample(count, stroke === 'all' || stroke === 'unknown' ? stats.coverage.endings : stats.coverage.strokes);
      })),
  })),
  { title: 'Error direction', metrics: directionKeys.map(key => metric('error-' + key, 'Unforced errors · ' + errorDirections[key],
    key === 'unknown' ? 'Share of unforced errors without a recorded direction.' : 'Share of unforced errors with a known direction.',
    ({ stats: { details } }) => sample(details.errors[key], key === 'unknown' ? details.ownErrors : details.recordedErrors))) },
  ...playerNoteGroups.map(({ title, notes }) => {
    const description = 'Share of recorded points tagged for this player. Untagged points tell us nothing about behaviour.';
    return { title: title + ' observations', metrics: [
      metric(title, title + ' observations', description, ({ noteCounts, pointCount }) => sample(noteCounts.taggedPoints[title], pointCount)),
      ...notes.map(note => metric(note, incidents[note].title, description,
        ({ noteCounts, pointCount }) => sample(noteCounts.mindset[0][note], pointCount))),
    ] };
  }),
];

export function findMetric(id: string) {
  for (const group of metricGroups) {
    const item = group.metrics.find(metric => metric.id === id);
    if (item) return { group, item };
  }
  throw new Error('Unknown trend metric.');
}
