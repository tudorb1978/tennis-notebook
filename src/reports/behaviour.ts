import type { MatchProjection } from '../domain/history.ts';
import { ongoingKeys, type ObservationPeriod } from '../domain/observations.ts';
import { countPointNotes, playerNoteGroups } from '../domain/pointNotes.ts';

export function behaviourScope({ points, periods }: Pick<MatchProjection, 'points' | 'periods'>, stage: number | null) {
  const start = stage === null ? 0 : Math.max(0, points.findIndex(p => p.context.stage === stage));
  const scope = stage === null ? points : points.filter(p => p.context.stage === stage);
  const end = start + scope.length;
  // Period boundaries count completed points. A period can cross a set
  // boundary, so intersect it with this set before counting its points.
  const ranges: ObservationPeriod[] = [];
  for (const period of periods) {
    const first = Math.max(period.start, start);
    const last = Math.min(period.end ?? points.length, end);
    if (last <= first) continue;
    ranges.push({ ...period, start: first, end: period.end === null && last === points.length ? null : last });
  }
  return { start, end, scope, ranges };
}

export function behaviourSummary(projection: Pick<MatchProjection, 'points' | 'periods'>, stage: number | null) {
  const { scope, ranges } = behaviourScope(projection, stage);
  const { mindset } = countPointNotes(scope);
  const incidents = playerNoteGroups.flatMap(group => group.notes)
    .filter(key => mindset[0][key] || mindset[1][key])
    .map(key => ({ key, values: [mindset[0][key], mindset[1][key]] as const }));

  const players = ([0, 1] as const).map(side => {
    const rows = ongoingKeys.flatMap(key => {
      const matches = ranges.filter(p => p.side === side && p.key === key);
      const covered = matches.reduce((sum, p) => sum + (p.end ?? projection.points.length) - p.start, 0);
      return matches.length ? [{ key, occurrences: matches.length, covered }] : [];
    });
    return { side, rows };
  });
  return { incidents, players, ranges, pointCount: scope.length };
}
