import type { MatchProjection } from '../domain/history.ts';
import { incidents, ongoingKeys, type Incident, type ObservationPeriod } from '../domain/observations.ts';
import type { Side } from '../domain/scoring.ts';
import type { MomentumPoint } from './momentumChart.ts';

export function incidentTone(key: Incident) {
  const tone = incidents[key].tone;
  return tone === 'severe' ? 'negative' : tone;
}

// Point numbers stay match-wide even when zooming into a set. Keep the original
// range for the detail card and clip only the part drawn on the chart.
export function behaviourTimeline(projection: Pick<MatchProjection, 'points' | 'periods'>,
  momentum: MomentumPoint[], stage: number | null, side: Side) {
  const data = stage === null ? momentum : momentum.filter(entry => entry.stage === stage);
  const first = data[0]?.point.number ?? 1;
  const last = first + data.length - 1;
  const markers = data.flatMap(entry => {
    const keys = projection.points[entry.point.number - 1]!.observations?.incidents?.[side];
    return keys?.length ? [{ entry, keys, tones: [...new Set(keys.map(incidentTone))] }] : [];
  });
  const stops = new Set(markers.map(m => m.entry.point.number));
  const tracks = ongoingKeys.flatMap(key => {
    const bands = projection.periods.flatMap(period => {
      if (period.key !== key || period.side !== side) return [];
      const from = Math.max(first, period.start + 1);
      const to = Math.min(last, period.end ?? last);
      if (from > to) return [];
      stops.add(from);
      return [{ from, to, period }];
    });
    return bands.length ? [{ key, bands }] : [];
  });
  const sections = data.flatMap((entry, i) => i && data[i - 1]!.stage === entry.stage
    ? [] : [{ stage: entry.stage, offset: i }]);
  return { data, first, last, markers, tracks, sections, stops: data.filter(e => stops.has(e.point.number)) };
}

export type BehaviourTimelineData = ReturnType<typeof behaviourTimeline>;

export function observationsAt(chart: BehaviourTimelineData, number: number) {
  const periods: ObservationPeriod[] = [];
  for (const { bands } of chart.tracks) {
    const band = bands.find(b => b.from <= number && number <= b.to);
    if (band) periods.push(band.period);
  }
  const keys = chart.markers.find(m => m.entry.point.number === number)?.keys ?? [];
  return { keys, periods };
}

// Gaps snap to the nearest edge. A tap inside a band selects the actual
// point under the finger, even if several periods overlap on other tracks.
export function nearestBandPoint(bands: readonly { from: number; to: number }[], number: number) {
  let best = Infinity;
  for (const band of bands) {
    const hit = Math.max(band.from, Math.min(number, band.to));
    if (Math.abs(hit - number) < Math.abs(best - number)) best = hit;
  }
  return best;
}
