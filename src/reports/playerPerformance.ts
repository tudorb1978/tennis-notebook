import type { BehaviourAnalysis } from './behaviourAnalysis.ts';
import type { BehaviourSelection } from './behaviourPatterns.ts';
import type { InsightSelection } from './playerInsights.ts';
import type { SituationSelection } from './situations.ts';
import type { TrendSelection } from './trends.ts';
import { poolSummaries } from '../domain/poolSummaries.ts';
import { matchSummary } from '../storage/validateHistory.ts';
import type { MatchScore } from '../domain/scoring.ts';
import type { MatchRecord } from '../storage/model.ts';
import { formatNoteSummary } from './pointNotes.ts';
import { resultLabel } from './report.ts';

export interface EventFinding { id: string; page: number; expanded: boolean }

export interface PerformanceFilters {
  eventFinding?: EventFinding;
  period: 'all' | '1' | '3' | '6' | '12' | 'custom';
  customFrom: string;
  customTo: string;
  filtersOpen: boolean;
  trend?: TrendSelection;
  insights?: InsightSelection;
  situation?: SituationSelection;
  behaviour?: BehaviourSelection;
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
  const summaries = [];
  const results: EventResult[] = [];
  let wins = 0, losses = 0, serverChanges = 0;
  let hasScoreCorrections = false;
  for (const match of matches) {
    if (match.firstServer === null) continue;
    const summary = matchSummary(match);
    summaries.push(summary);
    const { score } = summary;
    if (score.winner === 0) wins++;
    if (score.winner === 1) losses++;
    hasScoreCorrections ||= summary.hasScoreCorrections;
    serverChanges += summary.serverChanges;
    if (eventName) results.push({
      id: match.id, date: match.date, round: match.round, opponent: match.players[1].name,
      score: resultLabel(score), outcome: outcome(score), points: summary.pointCount,
    });
  }
  const matchCount = summaries.length;
  const { stats, noteCounts } = poolSummaries(summaries);
  const names = [name, 'Opponents'] as const;
  return {
    name, names, scope, eventName, results, matchCount, pointCount: stats.coverage.points,
    wins, losses, undecided: matchCount - wins - losses, stats,
    noteSummary: formatNoteSummary(noteCounts, names),
    hasScoreCorrections, serverChanges,
  };
}

export type PlayerPerformanceReport = ReturnType<typeof playerPerformance> & { behaviour?: BehaviourAnalysis };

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
