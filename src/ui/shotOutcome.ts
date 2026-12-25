import type { ShotEnding } from '../domain/pointDecision.ts';
import type { Side } from '../domain/scoring.ts';
import type { IconName } from './Icon.tsx';

// The icon describes the shot. The colour reflects the result for the tracked player.
const outcomeIcons = { winner: 'bolt', 'unforced-error': 'miss', 'forced-error': 'shield' } satisfies Record<ShotEnding, IconName>;
const shotColours = [
  {
    winner: { backgroundColor: '#bcecc9', ink: '#104c30' },
    'unforced-error': { backgroundColor: '#ffd9d5', ink: '#862d2b' },
    'forced-error': { backgroundColor: '#ffe8ba', ink: '#714308' },
  },
  {
    winner: { backgroundColor: '#fbe0d9', ink: '#863a2b' },
    'unforced-error': { backgroundColor: '#ddf2d3', ink: '#31591f' },
    'forced-error': { backgroundColor: '#bfebe0', ink: '#105449' },
  },
] as const;

export function shotOutcome(side: Side, ending: ShotEnding) {
  const { backgroundColor, ink } = shotColours[side][ending];
  return { icon: outcomeIcons[ending], backgroundColor, borderColor: backgroundColor, ink };
}
