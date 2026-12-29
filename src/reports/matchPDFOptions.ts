import type { MatchFormat } from '../domain/scoring.ts';
import type { BehaviourOptions } from './behaviourAnalysis.ts';

export interface MatchPDFExtras extends BehaviourOptions {
  includeObservations: boolean;
  includeInsights: boolean;
  includeMomentum: boolean;
}

export const matchPDFOptions = [
  { variant: 'summary', title: 'Match stats summary', description: 'Overall statistics for both players.' },
  { variant: 'match-and-sets', title: 'Match & set stats summaries', description: 'Match summary plus stats for each set and any deciding tie-break.' },
  { variant: 'point-by-point', title: 'Point by point', description: 'Scores, shots and adjustments in the order they happened.' },
  { variant: 'combined', title: 'Full combined report', description: 'All statistics and the full point log.' },
] as const;

export type MatchPDFVariant = typeof matchPDFOptions[number]['variant'];

export function availableMatchPDFs(format: MatchFormat) {
  return matchPDFOptions.filter(option => option.variant !== 'match-and-sets' || format.stages.length > 1);
}
