import type { PointInput, RecordedPoint, Stroke } from './points.ts';

// Range keys keep old "long" (>15) and "very-long" (>25) observations unambiguous.
export const rallyBands = [
  { key: 'under-5', title: 'Short', range: '1–4' },
  { key: '5-10', title: 'Normal', range: '5–10' },
  { key: '11-15', title: 'Long', range: '11–15' },
  { key: '16-20', title: 'Very long', range: '16–20' },
  { key: '21-plus', title: 'Extremely long', range: '21+' },
] as const;
export type RallyBand = typeof rallyBands[number]['key'];
export const errorDirections = { long: 'Long', wide: 'Wide', net: 'In the net' } as const;
export type ErrorDirection = keyof typeof errorDirections;
export const directionKeys = Object.keys(errorDirections) as ErrorDirection[];

export interface RecordingExtras {
  rallyLength: boolean;
  errorDirection: boolean;
}
export const noExtras: RecordingExtras = { rallyLength: false, errorDirection: false };

export function ownUnforcedError(input: PointInput) {
  return input.type !== 'winner-only' && input.actor === 0 &&
    (input.type === 'double-fault' || (input.type === 'ending' && input.ending === 'unforced-error'));
}

export function questionsForPoint(input: PointInput, extras = noExtras): RecordingExtras {
  return {
    rallyLength: extras.rallyLength && input.type !== 'ace' && input.type !== 'double-fault'
      && input.observations?.returnResult !== 'error',
    errorDirection: extras.errorDirection && ownUnforcedError(input),
  };
}

export function summarisePointDetails(points: readonly RecordedPoint[]) {
  const rallies = Object.fromEntries(rallyBands.map(({ key }) => [key, { won: 0, lost: 0 }])) as Record<RallyBand, { won: number; lost: number }>;
  const emptyErrors = () => ({ long: 0, wide: 0, net: 0 });
  const errors = emptyErrors();
  const byStroke: Partial<Record<Stroke, ReturnType<typeof emptyErrors>>> = {};
  let recordedRallies = 0, ownErrors = 0, recordedErrors = 0;
  for (const { actor, ending, winner, stroke, observations } of points) {
    const length = observations?.rallyLength;
    if (length && length !== 'long' && length !== 'very-long') {
      rallies[length][winner === 0 ? 'won' : 'lost']++;
      recordedRallies++;
    }
    if (actor === 0 && (ending === 'unforced-error' || ending === 'double-fault')) {
      ownErrors++;
      if (observations?.errorDirection) {
        errors[observations.errorDirection]++;
        const counts = byStroke[stroke ?? 'unknown'] ??= emptyErrors();
        counts[observations.errorDirection]++;
        recordedErrors++;
      }
    }
  }
  return { rallies, recordedRallies, totalPoints: points.length, errors, byStroke, ownErrors, recordedErrors };
}
export type PointDetailStats = ReturnType<typeof summarisePointDetails>;
