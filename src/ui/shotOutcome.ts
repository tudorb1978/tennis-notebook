import type { ShotEnding } from '../domain/pointDecision.ts';
import type { IconName } from './Icon.tsx';

// Keep the same rows and visual cues for both players and every recording screen.
export const outcomeOrder = ['unforced-error', 'winner', 'forced-error'] as const;
const outcomes = {
  'unforced-error': { icon: 'miss', backgroundColor: '#ffd9d5', ink: '#862d2b' },
  winner: { icon: 'bolt', backgroundColor: '#bcecc9', ink: '#104c30' },
  'forced-error': { icon: 'shield', backgroundColor: '#ffe8ba', ink: '#714308' },
} satisfies Record<ShotEnding, { icon: IconName; backgroundColor: string; ink: string }>;

export function shotOutcome(ending: ShotEnding) {
  const outcome = outcomes[ending];
  return { ...outcome, borderColor: outcome.backgroundColor };
}
