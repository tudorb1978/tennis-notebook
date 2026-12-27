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
export const errorDirections = { long: 'Long', wide: 'Wide', net: 'In the net', unknown: 'Unknown' } as const;
export type ErrorDirection = keyof typeof errorDirections;
export const directionKeys = Object.keys(errorDirections) as ErrorDirection[];

export interface RecordingExtras {
  rallyLength: boolean;
  errorDirection: boolean;
  serveFaults?: boolean;
}
export const noExtras: RecordingExtras = { rallyLength: false, errorDirection: false };

// Only the original preferences carry over when another match is added to this event.
export function activeExtras({ extras = noExtras, skippedExtras = noExtras }: {
  extras?: RecordingExtras; skippedExtras?: RecordingExtras;
}): RecordingExtras {
  return {
    ...(extras.serveFaults && { serveFaults: true }),
    errorDirection: extras.errorDirection && !skippedExtras.errorDirection,
    rallyLength: extras.rallyLength && !skippedExtras.rallyLength,
  };
}

// Turning a prompt back on in Recording cancels just that match-only skip.
export function updateExtras(selected: RecordingExtras, skipped = noExtras) {
  return {
    extras: {
      ...(selected.serveFaults && { serveFaults: true }),
      errorDirection: selected.errorDirection || skipped.errorDirection,
      rallyLength: selected.rallyLength || skipped.rallyLength,
    },
    skippedExtras: {
      errorDirection: skipped.errorDirection && !selected.errorDirection,
      rallyLength: skipped.rallyLength && !selected.rallyLength,
    },
  };
}

export function ownUnforcedError(input: PointInput) {
  return input.type !== 'winner-only' && input.actor === 0 &&
    (input.type === 'double-fault' || (input.type === 'ending' && input.ending === 'unforced-error'));
}

export function questionsForPoint(input: PointInput, extras = noExtras): RecordingExtras {
  return {
    rallyLength: extras.rallyLength && input.type !== 'ace' && input.type !== 'double-fault'
      && input.observations?.returnResult !== 'error' && input.observations?.returnResult !== 'winner',
    errorDirection: extras.errorDirection && ownUnforcedError(input)
      && !(input.type === 'double-fault' && input.observations?.errorDirection),
  };
}

export function summarisePointDetails(points: readonly RecordedPoint[]) {
  const rallies = Object.fromEntries(rallyBands.map(({ key }) => [key, { won: 0, lost: 0 }])) as Record<RallyBand, { won: number; lost: number }>;
  const aces = { won: 0, lost: 0 };
  const doubleFaults = { won: 0, lost: 0 };
  const missedReturns = { won: 0, lost: 0 };
  const unknownRallies = { won: 0, lost: 0 };
  const allPoints = { won: 0, lost: 0 };
  const emptyErrors = (): Record<ErrorDirection, number> => ({ long: 0, wide: 0, net: 0, unknown: 0 });
  const errors = emptyErrors();
  const faults = { first: emptyErrors(), second: emptyErrors() };
  let trackedFaults = false;
  const byStroke: Partial<Record<Stroke, ReturnType<typeof emptyErrors>>> = {};
  let ownErrors = 0;
  for (const { actor, ending, winner, stroke, observations, server } of points) {
    if (server === 0 && observations?.firstServe === 'fault') {
      // Once tracking starts, keep all observed faults in the denominator, including skipped directions.
      trackedFaults ||= observations.firstFaultDirection != null;
      faults.first[observations.firstFaultDirection ?? 'unknown']++;
      if (ending === 'double-fault') faults.second[observations.errorDirection ?? 'unknown']++;
    }
    const length = observations?.rallyLength;
    const result = winner === 0 ? 'won' : 'lost';
    // A known serve or return ending takes precedence over an estimate left on an edited point.
    if (ending === 'ace') aces[result]++;
    else if (ending === 'double-fault') doubleFaults[result]++;
    else if (observations?.returnResult === 'error') missedReturns[result]++;
    else if (observations?.returnResult === 'winner') rallies['under-5'][result]++;
    else if (length && length !== 'long' && length !== 'very-long') rallies[length][result]++;
    else unknownRallies[result]++; // Legacy estimates span several current bands.
    allPoints[result]++;
    if (actor === 0 && (ending === 'unforced-error' || ending === 'double-fault')) {
      ownErrors++;
      // A missing direction still counts towards the stroke and the player's total.
      const direction = observations?.errorDirection ?? 'unknown';
      const counts = byStroke[stroke ?? 'unknown'] ??= emptyErrors();
      counts[direction]++;
      errors[direction]++;
    }
  }
  const recordedErrors = ownErrors - errors.unknown;
  const recordedRallies = points.length - unknownRallies.won - unknownRallies.lost;
  return { aces, doubleFaults, missedReturns, rallies, unknownRallies, allPoints, recordedRallies, totalPoints: points.length,
    errors, byStroke, ownErrors, recordedErrors,
    serveFaults: trackedFaults ? faults : null };
}
export type PointDetailStats = ReturnType<typeof summarisePointDetails>;
