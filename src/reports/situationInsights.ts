import { evidence, type InsightPeriod, pairedGap, sufficient } from './insightEvidence.ts';
import { analyseMomentum } from './momentum.ts';
import type { Insight } from './playerInsights.ts';
import { analyseSituations, initialSituation, type SituationSelection } from './situations.ts';
import type { Sample, TrendSummary } from './trendMetrics.ts';
import { rateLabel } from './trends.ts';

type Pair = { left: Sample; right: Sample; coverage: Sample };
type Comparison = {
  id: string;
  area: 'Pressure' | 'Recovery' | 'Momentum';
  title: string;
  situation: SituationSelection;
  labels: [string, string];
  describe: (a: string, b: string) => string;
  explanation: string;
  coverageLabel: string;
  read: (summary: TrendSummary) => Pair;
};

const pressures = [
  ['breakChance', 'Break points converted', 'Break chances', 'Other returns', 'of break points on return', 'of other return points'],
  ['breakFaced', 'Break points saved', 'Break points faced', 'Other service points', 'of break points faced', 'of other service points'],
  ['stakes', 'Break, set and match points', 'Pressure points', 'Other points', 'of pressure points', 'of other points'],
  ['tieBreak', 'Tie-breaks', 'Tie-break points', 'Regular points', 'of tie-break points', 'of points in regular games'],
] as const;

const responses = [
  ['unforced', 'After an unforced error', 'Unforced error', 'Other losses', 'an unforced error', 'other losses with a known ending'],
  ['doubleFault', 'After a double fault', 'Double fault', 'Other service losses', 'a double fault', 'other known losses on serve'],
  ['missedBreak', 'After a missed break point', 'Missed break point', 'Other return losses', 'a missed break point', 'other points lost on return'],
  ['broken', 'After losing serve', 'Serve broken', 'Other service losses', 'losing serve', 'other points lost on serve'],
] as const;

const boundary = 'Only the very next point counts. Sequences stop at score adjustments and match boundaries.';

function pressurePairs(): Comparison[] {
  return pressures.map(([context, title, left, right, a, b]) => ({
    situation: { ...initialSituation, view: 'pressure', context },
    id: `pressure-${context}`, area: 'Pressure', title, labels: [left, right],
    describe: (first, second) => `Won ${first} ${a} and ${second} ${b}.`,
    coverageLabel: 'Eligible points with a score',
    explanation: context === 'stakes' ? 'Each break, set or match point counts once, even if several apply.'
      : context === 'tieBreak' ? 'Includes set and match tie-breaks. Regular games exclude all tie-breaks.'
      : 'Each opportunity counts separately, using the actual server recorded for the point.',
    read({ situations }) {
      const { chosen, other } = analyseSituations([situations], { ...initialSituation, view: 'pressure', context });
      const total = chosen.won.total + other.won.total;
      return { left: chosen.won, right: other.won, coverage: { count: total, total } };
    },
  }));
}

function recoveryPairs(): Comparison[] {
  return responses.map(([trigger, title, left, right, a, b]) => {
    const needsEnding = trigger === 'unforced' || trigger === 'doubleFault';
    return {
      situation: { ...initialSituation, trigger },
      id: `recovery-${trigger}`, area: 'Recovery', title, labels: [left, right],
      describe: (first, second) => `After ${a}, the player won the next point ${first} of the time, compared with ${second} after ${b}.`,
      explanation: boundary + (trigger === 'unforced' ? ' Double faults are separate from unforced errors.'
        : needsEnding ? '' : ' This comparison excludes losses in tie-breaks.'),
      coverageLabel: needsEnding ? 'Losses with a known ending' : 'Losses with a next point',
      read({ situations, stats }) {
        const { chosen, other } = analyseSituations([situations], { ...initialSituation, trigger });
        const occurrences = chosen.occurrences + other.occurrences;
        const server = stats.players[0];
        const losses = trigger === 'doubleFault' ? server.servicePoints - server.servicePointsWon : stats.details.allPoints.lost;
        const coverage = needsEnding ? { count: occurrences, total: losses }
          : { count: chosen.next.total + other.next.total, total: occurrences };
        return { left: chosen.next, right: other.next, coverage };
      },
    };
  });
}

function momentumPairs(): Comparison[] {
  // Both comparisons use the same run and game boundaries as Situations.
  const cache = new Map<Uint32Array, ReturnType<typeof analyseMomentum>>();
  function rows(index: Uint32Array) {
    const cached = cache.get(index);
    if (cached) return cached;
    const result = analyseMomentum([index], 'loss3');
    cache.set(index, result);
    return result;
  }
  return [{
    situation: { ...initialSituation, view: 'momentum', momentum: 'loss3' },
    id: 'momentum-runs', area: 'Momentum', title: 'After three points in a row',
    labels: ['After 3 losses', 'After 3 wins'],
    describe: (lost, won) => `After losing three points in a row, the player won the next point ${lost} of the time, compared with ${won} after winning three in a row.`,
    explanation: `Each run counts once, when it first reaches three points. ${boundary}`,
    coverageLabel: 'Runs with a next point',
    read({ situations }) {
      const { row } = rows(situations);
      const lost = row('loss3'), won = row('win3');
      return { left: lost.score, right: won.score, coverage: {
        count: lost.score.total + won.score.total, total: lost.occurrences + won.occurrences,
      } };
    },
  }, {
    situation: { ...initialSituation, view: 'momentum', momentum: 'ahead' },
    id: 'momentum-score', area: 'Momentum', title: 'Ahead or behind in the set',
    labels: ['Ahead in games', 'Behind in games'],
    describe: (ahead, behind) => `Won ${ahead} of points when ahead in games and ${behind} when behind.`,
    explanation: 'The game score before each point determines the group. Level scores and tie-breaks are excluded.',
    coverageLabel: 'Eligible points with a score',
    read({ situations }) {
      const { row } = rows(situations);
      const left = row('ahead').score, right = row('behind').score;
      const total = left.total + right.total;
      return { left, right, coverage: { count: total, total } };
    },
  }];
}

const comparisons = { pressure: pressurePairs, recovery: recoveryPairs, momentum: momentumPairs };

export function situationInsights({ stages: _stages, ...period }: InsightPeriod, topic: keyof typeof comparisons) {
  const cards: Insight[] = [];
  for (const spec of comparisons[topic]()) {
    // Evidence reads both sides and recording coverage independently. Run
    // the underlying Situations calculation only once per match and pair.
    const samples = new Map(period.entries.map(({ summary }) => [summary, spec.read(summary)]));
    const coverage = (s: TrendSummary) => samples.get(s)!.coverage;
    const side = (key: 'left' | 'right', label: string) =>
      evidence(period, { read: s => samples.get(s)![key] }, coverage, label);
    const recent = side('left', spec.labels[0]);
    const comparison = side('right', spec.labels[1]);
    if (!sufficient(recent) || !sufficient(comparison) || !pairedGap(recent, comparison, 12)) continue;
    const gap = Math.round(Math.abs(recent.rate - comparison.rate) * 10) / 10;
    cards.push({
      situation: spec.situation, id: spec.id, title: spec.title, area: spec.area, group: 'pattern', recent, comparison,
      coverageLabel: spec.coverageLabel,
      observation: spec.describe(rateLabel(recent.rate), rateLabel(comparison.rate)),
      explanation: `${spec.explanation} The gap was ${gap} percentage points. We highlight gaps of at least 12 percentage points.`,
    });
  }
  return cards;
}
