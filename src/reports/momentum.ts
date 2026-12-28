import { fact as f } from '../domain/situations.ts';
import { empty, pointRates, recordPointRates, tally } from './pointRates.ts';
import type { Sample } from './trendMetrics.ts';

export const thresholds = [2, 3, 4, 5, 7] as const;
function isThreshold(length: number): length is typeof thresholds[number] {
  return thresholds.some(n => n === length);
}

export const games = {
  hold: 'Serving after breaking',
  breakBack: 'Returning after losing serve',
  afterWin: 'First game after winning a set',
  afterLoss: 'First game after losing a set',
  afterTieBreak: 'First game after losing a tie-break',
} as const;
export const positions = {
  ahead: 'Ahead', level: 'Level', behind: 'Behind',
  farAhead: 'Ahead by 2+ games', farBehind: 'Behind by 2+ games',
  upBreak: 'Up a break or more', downBreak: 'Down a break or more',
} as const;
type Run = `${'win' | 'loss'}${typeof thresholds[number]}`;
export type MomentumKey = Run | keyof typeof games | keyof typeof positions;
export function momentumGroup(key: MomentumKey) {
  if (key in games) return 'games';
  if (key in positions) return 'position';
  return 'streaks';
}

function counter() {
  return { occurrences: 0, score: empty() };
}

export function analyseMomentum(indices: readonly Uint32Array[], selected: MomentumKey, includePoints = false) {
  const rows = new Map<MomentumKey, ReturnType<typeof counter>>();
  function row(key: MomentumKey) {
    let current = rows.get(key);
    if (!current) {
      current = counter();
      rows.set(key, current);
    }
    return current;
  }
  const longest = { win: 0, loss: 0 };
  const overall = empty();
  const chosen = row(selected);
  const rates = pointRates();
  const regular = pointRates();
  const matches: { index: number; occurrences: number; score: Sample }[] = [];
  const points: { index: number; following: number; response?: number }[] = [];

  indices.forEach((index, matchIndex) => {
    const { occurrences } = chosen;
    const { count, total } = chosen.score;
    // Only retain the selected sequences, and only in a single match report.
    function record(key: MomentumKey, start: number, end: number, outcome: number | undefined, sequence = false) {
      const current = row(key);
      current.occurrences++;
      if (outcome !== undefined) tally(current.score, outcome & f.won);
      if (key !== selected) return;
      if (!sequence) recordPointRates(rates, index[start]!);
      if (includePoints) points.push({ index: start, following: end - start,
        ...(sequence && outcome !== undefined ? { response: end - start } : {}) });
    }

    let length = 0;
    let gameStart = 0;
    index.forEach((flags, i) => {
      const prev = index[i - 1];
      const won = flags & f.won;
      tally(overall, won);
      if (flags & (f.newGame | f.adjusted)) gameStart = i;
      length = prev !== undefined && !(flags & f.adjusted) && (prev & f.won) === won ? length + 1 : 1;
      const side = won ? 'win' : 'loss';
      longest[side] = Math.max(longest[side], length);

      // A run reaches each threshold once. Its next point can continue the
      // run, end it, or be missing because the match ended or the score jumped.
      if (isThreshold(length)) {
        const next = index[i + 1];
        const observed = next !== undefined && !(next & f.adjusted);
        record(`${side}${length}`, i - length + 1, observed ? i + 1 : i, observed ? next : undefined, true);
      }

      if (flags & f.tieBreak) return;
      recordPointRates(regular, flags);
      record(flags & f.ahead ? 'ahead' : flags & f.behind ? 'behind' : 'level', i, i, flags);
      if (flags & f.gapTwo) record(flags & f.ahead ? 'farAhead' : 'farBehind', i, i, flags);
      if (flags & f.upBreak) record('upBreak', i, i, flags);
      if (flags & f.downBreak) record('downBreak', i, i, flags);

      if (!(flags & f.gameEnd) || !gameStart) return;
      const first = index[gameStart]!;
      if (first & f.adjusted) return;
      const before = index[gameStart - 1]!;
      const game = (key: keyof typeof games) => record(key, gameStart - 1, i, flags, true);
      if (first & f.newSet) {
        game(before & f.won ? 'afterWin' : 'afterLoss');
        if ((before & f.tieBreak) && !(before & f.won)) game('afterTieBreak');
      } else if (before & f.gameEnd) {
        // A server change can put the same player on serve twice. Only
        // include an actual opportunity to consolidate or break back.
        if ((before & f.won) && !(before & f.serving) && (flags & f.serving)) game('hold');
        if (!(before & f.won) && (before & f.serving) && !(flags & f.serving)) game('breakBack');
      }
    });
    if (chosen.occurrences > occurrences) matches.push({
      index: matchIndex, occurrences: chosen.occurrences - occurrences,
      score: { count: chosen.score.count - count, total: chosen.score.total - total },
    });
  });
  return { row: (key: MomentumKey) => rows.get(key) ?? counter(), longest, overall, regular, rates, matches, points };
}
