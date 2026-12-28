import { emptyObservations, type PointInput } from '../../src/domain/points.ts';
import { presets } from '../../src/domain/presets.ts';
import { emptyDraft, type StartedMatchRecord } from '../../src/storage/model.ts';

// Six games per match, each at 40–30 or 30–40. Of the 20 points won and 16
// lost, 4/12 short and 9/12 long rallies are won. Rotate the order each day.
export function shotLibrary() {
  const createdAt = '2026-11-01T09:00:00Z';
  const player = { id: 'demo-zoe-5c2', name: 'Zoe (demo)', createdAt };
  const matches = Array.from({ length: 10 }, (_, index): StartedMatchRecord => {
    const date = '2026-11-' + (10 + index);
    const timestamp = date + 'T10:00:00Z';
    const opponent = ['Sam', 'Alex', 'Jess', 'Lou', 'Charlie'][index % 5]!;
    let won = index, lost = index;
    function input(i: number): PointInput {
      const winGame = ![1, 3].includes(Math.floor(i / 6));
      const win = [0, 2, 4, 5].includes(i % 6) === winGame;
      const n = win ? won++ % 20 : lost++ % 16;
      const short = n < (win ? 4 : 8);
      const long = n >= (win ? 11 : 13);
      const bands = ['11-15', '16-20', '21-plus'] as const;
      const observations = { ...emptyObservations(),
        rallyLength: short ? 'under-5' as const : long ? bands[n % 3]! : '5-10' as const };
      if (win) return {
        type: 'ending', actor: n < 12 ? 0 : 1, ending: n < 12 ? 'winner' : 'unforced-error',
        stroke: n % 3 ? 'forehand' : 'backhand', observations,
      };
      if (n >= 10) return {
        type: 'ending', actor: n < 14 ? 0 : 1, ending: n < 14 ? 'forced-error' : 'winner',
        stroke: 'forehand', observations,
      };
      return {
        type: 'ending', actor: 0, ending: 'unforced-error', stroke: n < 8 ? 'backhand' : 'forehand',
        observations: { ...observations, errorDirection: n < 6 ? 'net' : n % 2 ? 'wide' : 'long' },
      };
    }
    return {
      id: 'zoe-' + index, createdAt: timestamp, updatedAt: timestamp, date, schemaVersion: 1, revision: 1,
      players: [{ id: player.id, name: player.name }, { id: null, name: opponent }],
      group: 'Autumn practice', round: '', venue: '', surface: '', conditions: '', mode: 'detailed',
      format: presets['fast4-single'], firstServer: 0, draft: emptyDraft(),
      events: Array.from({ length: 36 }, (_, i) => ({ type: 'point', id: 'p' + i, input: input(i) })),
    };
  });
  return { application: 'tennis-tracker', schemaVersion: 1, exportedAt: '2026-11-20T12:00:00Z', players: [player], matches };
}
