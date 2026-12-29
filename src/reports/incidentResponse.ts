import type { MatchProjection } from '../domain/history.ts';
import { indexBehaviour, incidentKeys, type Incident } from '../domain/observations.ts';
import { fact, indexSituations } from '../domain/situations.ts';
import { behaviourScope } from './behaviour.ts';
import { empty } from './pointRates.ts';
import { followingPoints, tallyResponse, type Occurrence } from './situations.ts';

const rates = () => ({ next: empty(), three: empty(), points: [] as Occurrence[] });

function incidentRow(key: Incident) {
  return { key, recorded: rates(), other: rates() };
}
export type IncidentRow = ReturnType<typeof incidentRow>;

export function incidentResponse(projection: MatchProjection, stage: number | null) {
  const { start, end } = behaviourScope(projection, stage);
  const { tags } = indexBehaviour(projection.points, projection.periods);
  return incidentRows(indexSituations(projection), tags, start, end);
}

export function incidentRows(index: Uint32Array, tagsByPoint: ReadonlyMap<number, readonly Incident[]>,
  start = 0, end = index.length) {
  const scope = end < index.length ? 'set' : 'match';
  const losses = incidentKeys.map(incidentRow);
  const wins = incidentKeys.map(incidentRow);
  for (let i = start; i < end; i++) {
    const following = followingPoints(index, i, scope);
    const occurrence = { index: i, following };
    const tags = tagsByPoint.get(i);
    // Compare like results. A point with both frustration and a reset belongs
    // to both rows, but never to both sides of the same comparison.
    for (const row of index[i]! & fact.won ? wins : losses) {
      const group = tags?.includes(row.key) ? row.recorded : row.other;
      group.points.push(occurrence);
      tallyResponse(group, index, i, following);
    }
  }
  const observed = (rows: IncidentRow[]) => rows.filter(row => row.recorded.points.length)
    .sort((a, b) => b.recorded.points.length - a.recorded.points.length);
  return { losses: observed(losses), wins: observed(wins) };
}
