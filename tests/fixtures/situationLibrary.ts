import { shotLibrary } from './shotLibrary.ts';
import type { PointInput } from '../../src/domain/points.ts';
import type { StartedMatchRecord } from '../../src/storage/model.ts';

// Synthetic FAST4 sequences with deliberately clear patterns. Every game
// goes from 40–0 or 0–40 to a deciding point. Games two and four are lost.
export function situationLibrary() {
  const base = shotLibrary();
  const player = { ...base.players[0]!, id: 'demo-riley-5c3', name: 'Riley (demo)' };
  const matches = base.matches.map((match, day): StartedMatchRecord => {
    function input(i: number): PointInput {
      const game = Math.floor(i / 7);
      const point = i % 7;
      if (point < 3 || (point === 6 && game !== 1 && game !== 3)) {
        return { type: 'ending', actor: 0, ending: 'winner', stroke: 'forehand' };
      }
      const lastLoss = point === (game === 1 || game === 3 ? 6 : 5);
      return { type: 'ending', actor: 0, ending: lastLoss ? 'unforced-error' : 'forced-error', stroke: 'backhand' };
    }
    return {
      ...match, id: 'riley-' + day, players: [player, match.players[1]],
      events: Array.from({ length: 42 }, (_, i) => ({ type: 'point', id: 'p' + i, input: input(i) })),
    };
  });
  return { ...base, players: [player], matches };
}
