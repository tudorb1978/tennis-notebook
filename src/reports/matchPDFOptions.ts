import type { MatchFormat } from '../domain/scoring.ts';

export const matchPDFOptions = [
  { variant: 'summary', title: 'Match stats summary', description: 'Overall stats and match notes.' },
  { variant: 'match-and-sets', title: 'Match & set stats summaries', description: 'Match summary plus stats for each set and any deciding tie-break.' },
  { variant: 'point-by-point', title: 'Point by point', description: 'Scores, shots and notes for every point, with stats after each set.' },
  { variant: 'combined', title: 'Full combined report', description: 'All stats, match notes, observations and the full point log.' },
] as const;

export type MatchPDFVariant = typeof matchPDFOptions[number]['variant'];

export function availableMatchPDFs(format: MatchFormat) {
  return matchPDFOptions.filter(option => option.variant !== 'match-and-sets' || format.stages.length > 1);
}
