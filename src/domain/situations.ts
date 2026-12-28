import { serveOutcomeObserved } from './points.ts';
import type { MatchProjection } from './history.ts';
import { gameWon, setWon, stagesToWin } from './scoring.ts';

// Only four bytes per effective point in the library. Keep the point log and
// personal notes in the original match, and resolve them only for drill-down.
export const fact = {
  won: 1, serving: 1 << 1, knownEnding: 1 << 2, doubleFault: 1 << 3,
  unforced: 1 << 4, disputed: 1 << 5, frustration: 1 << 6,
  breakChance: 1 << 7, breakFaced: 1 << 8, setChance: 1 << 9, setFaced: 1 << 10,
  matchChance: 1 << 11, matchFaced: 1 << 12, deuce: 1 << 13, deciding: 1 << 14,
  tieBreak: 1 << 15, servingForSet: 1 << 16, servingForMatch: 1 << 17,
  firstIn: 1 << 18, firstFault: 1 << 19, serveObserved: 1 << 20,
  newGame: 1 << 21, adjusted: 1 << 22, gameEnd: 1 << 23,
  newSet: 1 << 24, ahead: 1 << 25, behind: 1 << 26, gapTwo: 1 << 27,
  upBreak: 1 << 28, downBreak: 1 << 29, winnerShot: 1 << 30,
} as const;

export function indexSituations({ points, score, adjustments }: Pick<MatchProjection, 'points' | 'score' | 'adjustments'>) {
  const index = new Uint32Array(points.length);
  const required = stagesToWin(score.format);
  let setsWon = 0;
  const playingForMatch = score.format.stages.map((_, i) => {
    if (score.completedStages[i - 1]?.winner === 0) setsWon++;
    return setsWon + 1 >= required;
  });
  const changedGames = new Set<number>();
  for (const change of adjustments) {
    if (change.type !== 'correction') continue;
    const i = change.afterPointCount;
    if (i < index.length) index[i] = fact.adjusted;
    if (change.before.games.some((g, side) => g !== change.after.games[side])) changedGames.add(i);
  }
  // A lead in games can simply be a hold. Count breaks from the actual
  // server on game point. An amended game tally cannot tell us who held.
  let netBreaks: number | null = 0;
  points.forEach((point, i) => {
    const { context, winner, actor, ending, observations: obs, server, stakes: [own, opp] } = point;
    const { stage, games, phase, points: [a, b] } = context;
    const rules = score.format.stages[stage]!;
    const prev = points[i - 1]?.context;
    let flags = index[i]!;
    if (winner === 0) flags |= fact.won;
    if (prev && stage !== prev.stage) {
      flags |= fact.newSet;
      netBreaks = 0;
    }
    if (changedGames.has(i)) netBreaks = null;
    if (actor === 0 && (ending === 'winner' || ending === 'ace')) flags |= fact.winnerShot;
    if (prev && (stage !== prev.stage || phase !== prev.phase || games[0] !== prev.games[0] || games[1] !== prev.games[1])) flags |= fact.newGame;
    if (ending !== 'unknown') flags |= fact.knownEnding;
    if (actor === 0 && ending === 'double-fault') flags |= fact.doubleFault;
    if (actor === 0 && ending === 'unforced-error') flags |= fact.unforced;
    if (obs?.disputed) flags |= fact.disputed;
    if (obs?.playerNotes?.[0].includes('frustration')) flags |= fact.frustration;
    if (own.includes('break')) flags |= fact.breakChance;
    if (opp.includes('break')) flags |= fact.breakFaced;
    if (own.includes('set')) flags |= fact.setChance;
    if (opp.includes('set')) flags |= fact.setFaced;
    if (own.includes('match')) flags |= fact.matchChance;
    if (opp.includes('match')) flags |= fact.matchFaced;
    if (phase !== 'game') flags |= fact.tieBreak;
    else if (rules.kind === 'set') {
      if (a >= 3 && a === b) flags |= rules.deuce === 'advantage' ? fact.deuce : fact.deciding;
      const lead = games[0] - games[1];
      if (lead) flags |= lead > 0 ? fact.ahead : fact.behind;
      if (Math.abs(lead) >= 2) flags |= fact.gapTwo;
      if (netBreaks) flags |= netBreaks > 0 ? fact.upBreak : fact.downBreak;
      if (gameWon(rules, winner === 0 ? [a + 1, b] : [a, b + 1], winner)) {
        flags |= fact.gameEnd;
        if (netBreaks !== null && server !== winner) netBreaks += winner === 0 ? 1 : -1;
      }
      if (server === 0 && setWon(rules, [games[0] + 1, games[1]], 0)) {
        flags |= fact.servingForSet;
        if (playingForMatch[stage]) flags |= fact.servingForMatch;
      }
    }
    if (server === 0) {
      flags |= fact.serving;
      if (obs?.firstServe === 'in') flags |= fact.firstIn;
      if (obs?.firstServe === 'fault') flags |= fact.firstFault;
      if (serveOutcomeObserved(point)) flags |= fact.serveObserved;
    }
    index[i] = flags;
  });
  return index;
}
