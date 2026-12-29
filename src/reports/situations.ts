import { empty, tally, pointRates, recordPointRates } from './pointRates.ts';
import type { MomentumKey } from './momentum.ts';
import type { TrendWindow } from './trends.ts';
import { fact as f } from '../domain/situations.ts';
import type { Sample } from './trendMetrics.ts';

export const recovery = {
  doubleFault: { title: 'Double fault', label: 'After a double fault', flag: f.doubleFault, compare: 'Other known losses on serve' },
  unforced: { title: 'Unforced error', label: 'After an unforced error', flag: f.unforced, compare: 'Other known losses' },
  missedBreak: { title: 'Missed break point', label: 'After a missed break point', flag: f.breakChance, compare: 'Other losses on return' },
  broken: { title: 'Serve broken', label: 'After losing serve', flag: f.breakFaced, compare: 'Other losses on serve' },
  lostTieBreak: { title: 'Lost set tie-break', label: 'After losing a set tie-break', flag: f.tieBreak, compare: 'After other lost sets' },
  disputed: { title: 'Disputed call', label: 'After a disputed call', flag: f.disputed, compare: 'Other points' },
  frustration: { title: 'Frustration noted', label: 'After frustration', flag: f.frustration, compare: 'Other points' },
} as const;

const stakes = f.breakChance | f.breakFaced | f.setChance | f.setFaced | f.matchChance | f.matchFaced;
export const pressure = {
  stakes: { title: 'All pressure points', flag: stakes },
  breakChance: { title: 'Break points to convert', flag: f.breakChance },
  breakFaced: { title: 'Break points faced', flag: f.breakFaced },
  setChance: { title: 'Set points to convert', flag: f.setChance },
  setFaced: { title: 'Set points faced', flag: f.setFaced },
  matchChance: { title: 'Match points to convert', flag: f.matchChance },
  matchFaced: { title: 'Match points faced', flag: f.matchFaced },
  deuce: { title: 'Deuce', flag: f.deuce },
  deciding: { title: 'Deciding points at deuce', flag: f.deciding },
  tieBreak: { title: 'Tie-breaks', flag: f.tieBreak },
  servingForSet: { title: 'Serving for the set', flag: f.servingForSet },
  servingForMatch: { title: 'Serving for the match', flag: f.servingForMatch },
} as const;

export interface SituationSelection {
  view: 'recovery' | 'pressure' | 'momentum';
  momentum: MomentumKey;
  trigger: keyof typeof recovery;
  context: keyof typeof pressure;
  sameGame: boolean;
  window: TrendWindow | 'all';
  page: number;
}
export const initialSituation: SituationSelection = {
  window: '4w', momentum: 'loss3', view: 'recovery', trigger: 'doubleFault', context: 'stakes', sameGame: false, page: 0,
};

function counters() {
  return { occurrences: 0, next: empty(), three: empty(), ...pointRates() };
}

type Trigger = SituationSelection['trigger'];
function eligible(flags: number, trigger: Trigger) {
  if (trigger === 'disputed' || trigger === 'frustration') return true;
  if (flags & f.won) return false;
  switch (trigger) {
    case 'doubleFault': return !!(flags & f.serving) && !!(flags & f.knownEnding);
    case 'unforced': return !!(flags & f.knownEnding);
    case 'missedBreak': return !(flags & (f.serving | f.tieBreak));
    case 'lostTieBreak': return true; // The following point must open another set.
    case 'broken': return !!(flags & f.serving) && !(flags & f.tieBreak);
  }
}

// Keep each response within one match. A score adjustment may hide intervening
// points. A change to the service order alone does not break the sequence.
export function followingPoints(index: Uint32Array, i: number, scope: 'match' | 'set' | 'game') {
  const boundary = f.adjusted | (scope === 'game' ? f.newGame : scope === 'set' ? f.newSet : 0);
  let n = 0;
  while (n < 3 && i + n + 1 < index.length) {
    const next = index[i + n + 1]!;
    if (next & boundary || (scope === 'game' && ((next ^ index[i]!) & f.serving))) break;
    n++;
  }
  return n;
}

export function tallyResponse(row: { next: Sample; three: Sample }, index: Uint32Array, i: number, length: number) {
  if (length) tally(row.next, index[i + 1]! & f.won);
  // Count all three outcomes only when the full window was observed.
  if (length === 3) for (let j = 1; j <= 3; j++) tally(row.three, index[i + j]! & f.won);
}

export interface Occurrence { index: number; following: number; response?: number }
export function analyseSituations(indices: readonly Uint32Array[], selection: SituationSelection, includePoints = false) {
  const chosen = counters();
  const other = counters();
  const matches: { index: number; occurrences: number; score: Sample }[] = [];
  const points: Occurrence[] = [];
  const { view, trigger, context, sameGame } = selection;
  const isRecovery = view === 'recovery';
  const flag = isRecovery ? recovery[trigger].flag : pressure[context].flag;
  const score = isRecovery ? chosen.next : chosen.won;
  indices.forEach((index, matchIndex) => {
    const { occurrences } = chosen;
    const { count, total } = score;
    index.forEach((flags, i) => {
      const selected = !!(flags & flag);
      const row = selected ? chosen : other;
      if (isRecovery) {
        if (!eligible(flags, trigger)) return;
        if (trigger === 'lostTieBreak' && !((index[i + 1] ?? 0) & f.newSet)) return;
        if (sameGame && (flags & f.tieBreak)) return;
        const length = followingPoints(index, i, sameGame ? 'game' : 'match');
        if (selected && includePoints) points.push({ index: i, following: length });
        row.occurrences++;
        tallyResponse(row, index, i, length);
      } else {
        // Compare break chances with other return points, and service
        // situations with other service points. Each point enters a group once.
        if (context === 'breakChance' && (flags & f.serving)) return;
        if ((context === 'breakFaced' || context === 'servingForSet' || context === 'servingForMatch') && !(flags & f.serving)) return;
        row.occurrences++;
        if (selected && includePoints) points.push({ index: i, following: 0 });
        recordPointRates(row, flags);
      }
    });
    if (chosen.occurrences > occurrences) matches.push({
      index: matchIndex, occurrences: chosen.occurrences - occurrences,
      score: { count: score.count - count, total: score.total - total },
    });
  });
  return { chosen, other, matches, points };
}
