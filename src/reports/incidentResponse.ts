import type { MatchProjection } from '../domain/history.ts';
import { incidentKeys, type Incident } from '../domain/observations.ts';
import { indexSituations } from '../domain/situations.ts';
import { empty } from './pointRates.ts';
import { followingPoints, tallyResponse, type Occurrence } from './situations.ts';

const rates = () => ({ next: empty(), three: empty(), points: [] as Occurrence[] });

function incidentRow(key: Incident) {
  return { key, recorded: rates(), other: rates() };
}
export type IncidentRow = ReturnType<typeof incidentRow>;

export function incidentResponse(projection: MatchProjection, stage: number | null) {
  const index = indexSituations(projection);
  const losses = incidentKeys.map(incidentRow);
  const wins = incidentKeys.map(incidentRow);
  projection.points.forEach((point, i) => {
    if (stage !== null && point.context.stage !== stage) return;
    const following = followingPoints(index, i, stage === null ? 'match' : 'set');
    const occurrence = { index: i, following };
    const tags = point.observations?.incidents?.[0];
    // Compare like results. A point with both frustration and a reset belongs
    // to both rows, but never to both sides of the same comparison.
    for (const row of point.winner === 0 ? wins : losses) {
      const group = tags?.includes(row.key) ? row.recorded : row.other;
      group.points.push(occurrence);
      tallyResponse(group, index, i, following);
    }
  });
  const observed = (rows: IncidentRow[]) => rows.filter(row => row.recorded.points.length)
    .sort((a, b) => b.recorded.points.length - a.recorded.points.length);
  return { losses: observed(losses), wins: observed(wins) };
}
