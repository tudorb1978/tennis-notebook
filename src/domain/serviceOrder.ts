import { other, tieBreakServer } from './scoring.ts';
import type { CurrentStage, Side } from './scoring.ts';

/** Keep the scoring sequence intact while following a reversed on-court service order. */
export function effectiveServer(scheduled: Side, switched = false, override?: Side | null): Side {
  return override ?? (switched ? other(scheduled) : scheduled);
}

export const serverReasons = {
  'new-set': 'New set',
  'set-tie-break': 'Set tie-break',
  'match-tie-break': 'Match tie-break',
  'score-adjustment': 'Score adjustment',
  manual: 'Manual switch',
} as const;
export type ServerReason = keyof typeof serverReasons;
export type ServerCheck = { id: string; reason: Exclude<ServerReason, 'manual'> };

export function checkAfterPoint(id: string, before: CurrentStage, after: CurrentStage | null): ServerCheck | null {
  if (!after || (before.index === after.index && before.phase === after.phase)) return null;
  return { id, reason: after.phase === 'game' ? 'new-set' : after.phase };
}

// Moving the score can cross games or tie-break turns. Reconstruct the normal
// rotation first so only a departure from that order counts as a switch.
export function scheduledAfterAdjustment(before: CurrentStage, after: CurrentStage): Side {
  const games = (stage: CurrentStage) => stage.games[0] + stage.games[1];
  const base = before.tieBreakFirstServer ?? before.server;
  const next = games(before) % 2 === games(after) % 2 ? base : other(base);
  return after.phase === 'game' ? next : tieBreakServer(next, after.points[0] + after.points[1]);
}
