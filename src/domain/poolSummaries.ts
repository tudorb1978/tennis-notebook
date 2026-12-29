import { countPointNotes, type NoteCounts } from './pointNotes.ts';
import { addReturnGroup, serveNumbers } from './returns.ts';
import { rallyBands } from './pointDetails.ts';
import { strokes, summarisePoints } from './points.ts';

interface Summary {
  stats: ReturnType<typeof summarisePoints>;
  noteCounts: NoteCounts;
}

// Only add numeric counters. Rates must use the pooled denominator, even
// when a player changed recording mode halfway through a tournament.
function add<K extends PropertyKey>(total: Record<K, number>, part: Record<K, number>) {
  for (const key of Object.keys(part) as K[]) total[key] += part[key];
}

export function poolSummaries(matches: readonly Summary[]): Summary {
  const stats = summarisePoints([]);
  const noteCounts = countPointNotes([]);
  const details = stats.details;
  for (const match of matches) {
    add(stats.coverage, match.stats.coverage);
    for (const side of [0, 1] as const) {
      const total = stats.players[side];
      const part = match.stats.players[side];
      const { byStroke, pressurePoints, returns, ...counters } = part;
      add<keyof typeof counters>(total, counters);
      for (const serve of serveNumbers) addReturnGroup(total.returns[serve], returns[serve]);
      for (const stroke of strokes) add(total.byStroke[stroke], byStroke[stroke]);
      for (const kind of ['break', 'set', 'match'] as const) {
        add(total.pressurePoints[kind].chances, pressurePoints[kind].chances);
        add(total.pressurePoints[kind].faced, pressurePoints[kind].faced);
      }
      add(noteCounts.mindset[side], match.noteCounts.mindset[side]);
    }

    const part = match.stats.details;
    add(details.allPoints, part.allPoints);
    add(details.serveAndReturn, part.serveAndReturn);
    add(details.unknownRallies, part.unknownRallies);
    for (const { key } of rallyBands) add(details.rallies[key], part.rallies[key]);
    details.totalPoints += part.totalPoints;
    details.recordedRallies += part.recordedRallies;
    details.ownErrors += part.ownErrors;
    details.recordedErrors += part.recordedErrors;
    add(details.errors, part.errors);
    for (const stroke of strokes) {
      const errors = part.byStroke[stroke];
      if (!errors) continue;
      const existing = details.byStroke[stroke];
      if (existing) add(existing, errors);
      else details.byStroke[stroke] = { ...errors };
    }
    add(details.faultCounts.first, part.faultCounts.first);
    add(details.faultCounts.second, part.faultCounts.second);
    if (part.serveFaults) details.serveFaults = details.faultCounts;

    add(noteCounts.taggedPoints, match.noteCounts.taggedPoints);
    add(noteCounts.rallies, match.noteCounts.rallies);
    const calls = match.noteCounts.callTallies;
    for (const key of Object.keys(calls) as (keyof typeof calls)[]) {
      add(noteCounts.callTallies[key], calls[key]);
    }
  }
  return { stats, noteCounts };
}
