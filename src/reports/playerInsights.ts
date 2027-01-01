import { situationInsights } from './situationInsights.ts';
import { shotInsights, rallyInsights } from './shotInsights.ts';
import { changed, evidence, limits, pairedGap, recurring, sufficient, type Coverage, type InsightPeriod, type Measured } from './insightEvidence.ts';
import { findMetric, type TrendMetric } from './trendMetrics.ts';
import type { MatchRecord } from '../storage/model.ts';
import { matchSummary } from '../storage/validateHistory.ts';
import type { SituationSelection } from './situations.ts';
import { buildPeriod, rateLabel, type TrendPeriod, type TrendWindow } from './trends.ts';

export const topics = [
  { value: 'serve', label: 'Serve & return' }, { value: 'shots', label: 'Shots & errors' },
  { value: 'rallies', label: 'Rally length' }, { value: 'pressure', label: 'Pressure' },
  { value: 'recovery', label: 'Recovery' }, { value: 'momentum', label: 'Momentum' },
  { value: 'all', label: 'All topics' },
] as const;
type Topic = typeof topics[number]['value'];
export interface InsightSelection {
  topic?: Topic;
  window: TrendWindow;
  open?: string;
  previous?: boolean;
  page?: number;
}
export const initialInsights: InsightSelection = { window: '10m' };
export const groups = {
  strength: 'Strengths', focus: 'Areas to work on', improving: 'Improvements', pattern: 'Interesting patterns',
} as const;
type Area = 'Serving' | 'Returning' | 'Shot making' | 'Error direction' | 'Rally length' | 'Pressure' | 'Recovery' | 'Momentum';
export interface Insight {
  id: string;
  group: keyof typeof groups;
  area: Area;
  title: string;
  coverageLabel: string;
  observation: string;
  explanation: string;
  recent: Measured;
  comparison?: Measured;
  trend?: boolean;
  situation?: SituationSelection;
}

const allService: Coverage = ({ stats: { players: [p] } }) => ({ count: p.servicePoints, total: p.servicePoints });
const allReturn: Coverage = ({ stats: { players: [, o] } }) => ({ count: o.servicePoints, total: o.servicePoints });
const ownNumber: Coverage = ({ stats: { players: [p] } }) => ({ count: p.firstServesObserved, total: p.servicePoints });
const oppNumber: Coverage = ({ stats: { players: [, o] } }) => ({ count: o.firstServesObserved, total: o.servicePoints });
const serviceOutcomes: Coverage = ({ stats: { players: [p] } }) => ({ count: p.serveOutcomesObserved, total: p.servicePoints });
const returns: Coverage = ({ stats: { players: [p, o] } }) =>
  ({ count: p.returnsObserved, total: o.servicePoints - o.aces - o.doubleFaults });

const measures = [
  ['firstIn', 'First serves in', 'Serving', ownNumber],
  ['doubleFaults', 'Double faults', 'Serving', serviceOutcomes],
  ['ownFirst', 'Points won on first serve', 'Serving', ownNumber],
  ['ownSecond', 'Points won on second serve', 'Serving', ownNumber],
  ['returnsIn', 'Returns in play', 'Returning', returns],
  ['returnWinners', 'Return winners', 'Returning', returns],
  ['facingFirst', 'Points won against first serves', 'Returning', oppNumber],
  ['facingSecond', 'Points won against second serves', 'Returning', oppNumber],
  ['serving', 'Points won on serve', 'Serving', allService],
  ['returning', 'Points won on return', 'Returning', allReturn],
] as const;
const serveNote = 'Only points with a known serve number count. Double faults count as second-serve points.';
const returnNote = 'Return attempts exclude aces and double faults. Only recorded returns count.';

export function playerInsights(recent: TrendPeriod, previous: TrendPeriod, window: TrendWindow, topic: Topic = 'all'): Insight[] {
  if (recent.entries.length < limits.matches) return [];
  const comparable = previous.entries.length >= limits.matches
    && (!window.endsWith('m') || previous.entries.length === parseInt(window, 10));
  return findInsights(recent, comparable ? previous : null, topic);
}

type ReportSource =
  | { kind: 'match'; match: MatchRecord; stages: NonNullable<InsightPeriod['stages']> }
  | { kind: 'event'; matches: readonly MatchRecord[] };

// Event stats already select the exact event, player and date range. Include
// the same played points here, even for a retirement or a match still in play.
export function reportInsights(source: ReportSource): Insight[] {
  const matches = source.kind === 'match' ? [source.match] : source.matches;
  const entries = matches.flatMap(match => {
    if (match.firstServer === null) return [];
    const summary = matchSummary(match);
    return summary.pointCount ? [{ match, summary }] : [];
  });
  if (!entries.length) return [];
  const period: InsightPeriod = {
    ...buildPeriod(entries), report: source.kind,
    ...(source.kind === 'match' && { stages: source.stages }),
  };
  return findInsights(period, null, 'all');
}

function findInsights(recent: InsightPeriod, prior: TrendPeriod | null, topic: Topic): Insight[] {
  const byTopic = topics.flatMap(({ value }) => {
    if (value === 'all' || (topic !== 'all' && value !== topic)) return [];
    switch (value) {
      case 'serve': return [serveInsights(recent, prior)];
      case 'shots': return [shotInsights(recent, prior)];
      case 'rallies': return [rallyInsights(recent, prior)];
      default: return [situationInsights(recent, value)];
    }
  });

  // Reserve one place per topic before filling the six-card overview.
  // Within a topic, prioritise period changes, then distinct areas.
  const chosen = new Set<Insight>();
  for (const findings of byTopic) {
    const first = findings.find(card => card.trend) ?? findings[0];
    if (first) chosen.add(first);
  }
  const cards = byTopic.flat();
  const ranked = [...cards.filter(c => c.trend), ...cards.filter(c => !c.trend)];
  for (const area of new Set(ranked.map(card => card.area))) {
    chosen.add(ranked.find(card => card.area === area)!);
  }
  for (const key of Object.keys(groups)) {
    const first = ranked.find(card => card.group === key);
    if (first) chosen.add(first);
  }
  return [...new Set([...chosen, ...ranked])].slice(0, limits.cards);
}

function serveInsights(recent: InsightPeriod, previous: TrendPeriod | null) {
  const cards: Insight[] = [];
  function read(id: string, coverage: Coverage, label: string) {
    return evidence(recent, findMetric(id).item, coverage, label);
  }

  for (const serving of [true, false]) {
    const area = serving ? 'Serving' : 'Returning';
    const coverage = serving ? ownNumber : oppNumber;
    const first = read(serving ? 'ownFirst' : 'facingFirst', coverage, 'First serve');
    const second = read(serving ? 'ownSecond' : 'facingSecond', coverage, 'Second serve');
    if (!sufficient(first) || !sufficient(second) || !pairedGap(first, second, 12)) continue;
    const best = first.rate > second.rate ? 'first' : 'second';
    cards.push({
      id: serving ? 'serve-gap' : 'return-gap', area, group: 'pattern',
      coverageLabel: 'Serve number',
      title: serving ? `Higher win rate on ${best} serve` : `Higher win rate against ${best} serves`,
      observation: serving
        ? `Won ${rateLabel(first.rate)} of points on first serve and ${rateLabel(second.rate)} on second serve.`
        : `Won ${rateLabel(first.rate)} of points against first serves and ${rateLabel(second.rate)} against second serves.`,
      explanation: `The gap was ${Math.abs(first.rate - second.rate).toFixed(1)} percentage points. We highlight gaps of 12 points or more. ${serveNote}`,
      recent: first, comparison: second,
    });
  }

  for (const [id, title, area, coverage] of measures) {
    const metric = findMetric(id).item;
    const now = evidence(recent, metric, coverage, 'Recent');
    if (!sufficient(now)) continue;
    const coverageLabel = coverage === returns ? 'Return attempts' : coverage === serviceOutcomes ? 'Service outcomes'
      : coverage === ownNumber || coverage === oppNumber ? 'Serve number' : 'Recorded points';
    const isDouble = id === 'doubleFaults';
    const threshold = isDouble || id === 'returnWinners' ? 4 : 8;
    const before = previous
      ? evidence(previous, metric, coverage, 'Previous') : null;
    if (before && sufficient(before) && changed(now, before, threshold)) {
      const up = now.rate > before.rate;
      const improving = up !== isDouble;
      cards.push({
        id, title, area, coverageLabel, trend: true, recent: now, comparison: before,
        group: id === 'returnWinners' ? 'pattern' : improving ? 'improving' : 'focus',
        observation: `${title} ${up ? 'rose' : 'fell'} from ${rateLabel(before.rate)} to ${rateLabel(now.rate)}.`,
        explanation: `${metric.description} A change of at least ${threshold} percentage points is needed for this comparison.`,
      });
      continue;
    }

    if (id === 'serving' || id === 'returning') {
      const strong = now.rate >= 60;
      if ((strong || now.rate <= 40) && recurring(now, r => strong ? r > 50 : r < 50)) {
        cards.push({
          id, title, area, coverageLabel, recent: now, group: strong ? 'strength' : 'focus',
          observation: `Won ${now.count} of ${now.total} points ${id === 'serving' ? 'on serve' : 'on return'} (${rateLabel(now.rate)}).`,
          explanation: 'All recorded points in this role count, including aces and double faults. This highlights a share of 60% or more, or 40% or less.',
        });
      }
    } else if (isDouble && (!recent.report || now.count >= 3) && now.rate >= 10 && recurring(now, r => r >= 8)) {
      cards.push({
        id, title, area, coverageLabel, recent: now, group: 'focus',
        observation: `${now.count} of ${now.total} known service outcomes were double faults (${rateLabel(now.rate)}).`,
        explanation: 'Shown when at least one in ten recorded service outcomes was a double fault.',
      });
    } else if (id === 'returnsIn' && now.rate <= 75 && recurring(now, r => r <= 80)) {
      cards.push({
        id, area, coverageLabel, recent: now, group: 'focus', title: 'Returns in play',
        observation: `Put ${now.count} of ${now.total} recorded returns in play (${rateLabel(now.rate)}). The other ${now.total - now.count} were missed.`,
        explanation: `${returnNote} Shown when at least one in four returns was missed.`,
      });
    }
  }
  // Prefer a specific pattern in the faults over another overall win rate.
  const directions = (read('firstIn', ownNumber, 'Recent').coverage ?? 0) >= limits.coverage
    ? faultPatterns(recent) : [];
  return [...directions, ...cards];
}

function faultPatterns(period: TrendPeriod) {
  const cards: Insight[] = [];
  for (const order of ['first', 'second'] as const) {
    const coverage: Coverage = ({ stats }) => {
      const { long, wide, net, unknown } = stats.details.faultCounts[order];
      const known = long + wide + net;
      return { count: known, total: known + unknown + stats.details.faultCounts[order]['complete-miss'] };
    };
    for (const direction of ['long', 'wide', 'net'] as const) {
      const label = direction === 'net' ? 'in the net' : direction;
      const metric: TrendMetric = {
        id: `${order}-${direction}`, label, description: 'Share of faults with a recorded direction.',
        read: summary => ({ count: summary.stats.details.faultCounts[order][direction], total: coverage(summary).count }),
      };
      const sample = evidence(period, metric, coverage, 'Recent');
      if (!sufficient(sample) || sample.rate < 60 || !recurring(sample, r => r > 50)) continue;
      const title = order === 'first' ? 'First-serve faults' : 'Second-serve faults';
      cards.push({
        id: metric.id, title, coverageLabel: 'Fault direction', area: 'Serving', group: 'focus', recent: sample,
        observation: `${sample.count} of ${sample.total} ${order}-serve faults with a recorded direction went ${label} (${rateLabel(sample.rate)}).`,
        explanation: 'Shown when at least 60% of known fault directions are the same. Faults without a direction are excluded.',
      });
    }
  }
  return cards;
}
