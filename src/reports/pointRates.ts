import type { Sample } from './trendMetrics.ts';
import { fact as f } from '../domain/situations.ts';

export const empty = (): Sample => ({ count: 0, total: 0 });
export function tally(sample: Sample, hit: number) {
  sample.total++;
  if (hit) sample.count++;
}

export function pointRates() {
  return { held: empty(), won: empty(), serving: empty(),
    returning: empty(), firstIn: empty(), doubleFaults: empty(), errors: empty(), winners: empty() };
}

export function recordPointRates(row: ReturnType<typeof pointRates>, flags: number) {
  tally(row.won, flags & f.won);
  if ((flags & f.gameEnd) && (flags & f.serving)) tally(row.held, flags & f.won);
  tally(flags & f.serving ? row.serving : row.returning, flags & f.won);
  if (flags & (f.firstIn | f.firstFault)) tally(row.firstIn, flags & f.firstIn);
  if (flags & f.serveObserved) tally(row.doubleFaults, flags & f.doubleFault);
  if (flags & f.knownEnding) tally(row.winners, flags & f.winnerShot);
  if (flags & f.knownEnding) tally(row.errors, flags & (f.unforced | f.doubleFault));
}
