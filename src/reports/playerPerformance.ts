import { replayMatch } from '../domain/history.ts';
import { summarisePoints } from '../domain/points.ts';
import type { RecordedPoint } from '../domain/points.ts';
import type { MatchScore } from '../domain/scoring.ts';
import type { MatchRecord } from '../storage/model.ts';
import { pointNoteSummary } from './pointNotes.ts';
import { resultLabel } from './report.ts';

export interface PerformanceFilters {
  period: 'all' | '1' | '3' | '6' | '12' | 'custom';
  customFrom: string;
  customTo: string;
  filtersOpen: boolean;
}

interface EventResult {
  id: string;
  date: string;
  round: string;
  opponent: string;
  score: string;
  outcome: string;
  points: number;
}

function outcome(score: MatchScore) {
  if (score.status === 'suspended') return 'Paused';
  if (score.status === 'in-progress') return 'In progress';
  if (score.status === 'abandoned') return 'Abandoned';
  const result = score.winner === 0 ? 'Won' : 'Lost';
  return score.status === 'retired' ? result + ' (ret.)' : result;
}

export function playerPerformance(matches: readonly MatchRecord[], name: string, scope: string, eventName: string | null = null) {
  const points: RecordedPoint[] = [];
  const results: EventResult[] = [];
  let matchCount = 0, wins = 0, losses = 0, serverChanges = 0;
  let hasScoreCorrections = false;
  for (const match of matches) {
    if (match.firstServer === null) continue;
    const projection = replayMatch(match.format, match.firstServer, match.events);
    const { score } = projection;
    matchCount++;
    if (score.winner === 0) wins++;
    if (score.winner === 1) losses++;
    hasScoreCorrections ||= projection.hasScoreCorrections;
    serverChanges += projection.adjustments.filter(entry => entry.type === 'server-change').length;
    for (const point of projection.points) points.push(point);
    if (eventName) results.push({
      id: match.id, date: match.date, round: match.round, opponent: match.players[1].name,
      score: resultLabel(score), outcome: outcome(score), points: projection.points.length,
    });
  }
  // Pool observations before calculating rates, so short matches and missing serves don't skew percentages.
  const stats = summarisePoints(points);
  const names = [name, 'Opponents'] as const;
  return {
    name, names, scope, eventName, results, matchCount, pointCount: points.length,
    wins, losses, undecided: matchCount - wins - losses, stats,
    noteSummary: pointNoteSummary(points, names),
    hasScoreCorrections, serverChanges,
  };
}

export type PlayerPerformanceReport = ReturnType<typeof playerPerformance>;

export function performanceCountLabels(report: PlayerPerformanceReport): [string, string] {
  return [
    `${report.matchCount} ${report.matchCount === 1 ? 'match' : 'matches'} · ${report.pointCount} recorded ${report.pointCount === 1 ? 'point' : 'points'}`,
    `${report.wins} won · ${report.losses} lost · ${report.undecided} without a result`,
  ];
}

export function performanceNotice({ hasScoreCorrections, serverChanges }: PlayerPerformanceReport) {
  return [
    hasScoreCorrections ? 'Some match scores were adjusted. Statistics use recorded points only.' : '',
    serverChanges ? `Service order changed ${serverChanges === 1 ? 'once' : serverChanges + ' times'}.` : '',
  ].filter(Boolean).join(' ');
}
