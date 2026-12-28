import { errorDirections, type RallyBand } from '../domain/pointDetails.ts';
import { strokeNames } from './report.ts';
import type { Insight } from './playerInsights.ts';
import { changed, evidence, limits, pairedGap, recurring, sufficient, type Coverage } from './insightEvidence.ts';
import type { Sample, TrendSummary } from './trendMetrics.ts';
import { rateLabel, type TrendPeriod } from './trends.ts';

const shots = ['forehand', 'backhand', 'volley', 'overhead'] as const;
const outcomes = [
  ['winners', 'Winners', 'Which patterns set up the chance to finish with this shot?'],
  ['unforcedErrors', 'Unforced errors', 'Which targets would give this shot more margin?'],
  ['forcedErrors', 'Forced errors', 'Which situations put this shot under pressure, and what could we practise?'],
] as const;
const strokeCoverage: Coverage = ({ stats: { coverage } }) => ({ count: coverage.strokes, total: coverage.points });

// A stroke is recorded only when it ends a point. We can measure the
// distribution of endings, never the success rate per attempted stroke.
function shotCount(summary: TrendSummary, key: typeof outcomes[number][0]) {
  const strokes = summary.stats.players[0].byStroke;
  return shots.reduce((n, shot) => n + strokes[shot][key], strokes.other[key]);
}

function directionInsights(period: TrendPeriod) {
  const cards: Insight[] = [];
  // Prefer a finding tied to a specific stroke. Fall back to all known
  // non-serve strokes when individual samples are too small.
  for (const shot of [...shots, 'all'] as const) {
    if (shot === 'all' && cards.length) break;
    const included = shot === 'all' ? [...shots, 'other'] as const : [shot];
    function count({ stats }: TrendSummary, direction: keyof typeof errorDirections) {
      return included.reduce((sum, key) => sum + (stats.details.byStroke[key]?.[direction] ?? 0), 0);
    }
    const coverage: Coverage = summary => {
      const total = shot === 'all' ? shotCount(summary, 'unforcedErrors') : summary.stats.players[0].byStroke[shot].unforcedErrors;
      return { count: total - count(summary, 'unknown'), total };
    };
    for (const direction of ['net', 'wide', 'long'] as const) {
      const read = (summary: TrendSummary) => ({ count: count(summary, direction), total: coverage(summary).count });
      const recent = evidence(period, { read }, coverage, errorDirections[direction]);
      if (!sufficient(recent) || recent.rate < 60 || !recurring(recent, r => r > 50)) continue;
      const where = direction === 'net' ? 'into the net' : direction;
      const subject = shot === 'all' ? 'non-serve' : shot;
      cards.push({
        id: `direction-${shot}-${direction}`, area: 'Error direction', group: 'focus', recent,
        title: `${shot === 'all' ? 'Shots' : strokeNames[shot] + 's'} ${direction === 'net' ? 'in the net' : 'going ' + direction}`,
        observation: `${recent.count} of ${recent.total} ${subject} unforced errors with a known direction went ${where} (${rateLabel(recent.rate)}).`,
        question: shot === 'all' ? `Which shots tend to go ${where}, and what could we practise?`
          : `When the ${shot} goes ${where}, which targets could give it more margin?`,
        coverageLabel: 'Error direction',
        explanation: 'Only this player’s unforced errors with a recorded stroke and direction count. Serve faults are separate. We highlight a direction at 60% or more.',
      });
    }
  }
  return cards;
}

export function shotInsights(period: TrendPeriod, prior: TrendPeriod | null) {
  const cards: Insight[] = [];
  const coverage = evidence(period, { read: strokeCoverage }, strokeCoverage, 'Stroke');
  if (!sufficient(coverage)) return cards;

  for (const [key, outcome, question] of outcomes) {
    const label = outcome.toLowerCase();
    // Check stroke identification for this outcome as well as for the
    // match overall. Unknown errors may be concentrated on just one side.
    const identified: Coverage = summary => {
      const count = shotCount(summary, key);
      return { count, total: count + summary.stats.players[0].byStroke.unknown[key] };
    };
    const known = evidence(period, { read: identified }, identified, 'Known stroke');
    if (known.coverage !== null && known.coverage < limits.coverage) continue;
    if (key === 'unforcedErrors') cards.push(...directionInsights(period));
    // Two evenly split strokes should not generate near-identical findings.
    const shares = shots.map(shot => ({ shot, count: period.entries.reduce((sum, { summary }) =>
      sum + summary.stats.players[0].byStroke[shot][key], 0) })).sort((a, b) => b.count - a.count);
    const [first, second] = shares;
    if (first && first.count > (second?.count ?? 0)) {
      const { shot } = first;
      const read = (summary: TrendSummary) => ({
        count: summary.stats.players[0].byStroke[shot][key], total: shotCount(summary, key),
      });
      const recent = evidence(period, { read }, identified, strokeNames[shot]);
      if (sufficient(recent) && recent.rate >= 45 && recurring(recent, r => r >= 35)) cards.push({
        id: `shot-${key}-${shot}`, area: 'Shot making', group: key === 'winners' ? 'strength' : key === 'unforcedErrors' ? 'focus' : 'pattern',
        title: `${strokeNames[shot]} ${label}`, recent, question, coverageLabel: 'Known stroke',
        observation: `The ${shot} accounted for ${recent.count} of ${recent.total} ${label} with a known non-serve stroke (${rateLabel(recent.rate)}).`,
        explanation: `We highlight a stroke at 45% or more of this player’s ${label}. Only the last shot is recorded, so we can’t tell how often each stroke was attempted.`,
      });
    }

    if (!prior) continue;
    const previousKnown = evidence(prior, { read: identified }, identified, 'Known stroke');
    if (previousKnown.coverage !== null && previousKnown.coverage < limits.coverage) continue;
    if (previousKnown.coverage !== null && known.coverage !== null &&
      Math.abs(previousKnown.coverage - known.coverage) > limits.coverageChange) continue;
    const read = (summary: TrendSummary) => ({ count: shotCount(summary, key), total: summary.stats.coverage.strokes });
    const recent = evidence(period, { read }, strokeCoverage, 'Recent');
    const before = evidence(prior, { read }, strokeCoverage, 'Previous');
    if (!sufficient(recent) || !sufficient(before) || !changed(recent, before, 5)) continue;
    const up = recent.rate > before.rate;
    cards.push({
      id: `shot-change-${key}`, area: 'Shot making', group: key === 'forcedErrors' ? 'pattern'
        : up === (key === 'winners') ? 'improving' : 'focus',
      title: `Non-serve ${label}`, recent, comparison: before, trend: true, coverageLabel: 'Final stroke',
      observation: `Among points with a known final stroke, the share ending in this player’s non-serve ${label} ${up ? 'rose' : 'fell'} from ${rateLabel(before.rate)} to ${rateLabel(recent.rate)}.`,
      explanation: 'We count non-serve endings of this type as a share of all points with a known final stroke. We highlight changes of at least five percentage points.',
      question: `Which patterns of play might explain the change in ${label}?`,
    });
  }
  return cards;
}

// Aces, double faults, missed returns and return winners have their own
// 1–2 shot category. They provide no evidence about longer rallies.
const rallyCoverage: Coverage = ({ stats: { details: d } }) => {
  const early = d.serveAndReturn.won + d.serveAndReturn.lost;
  return { count: d.recordedRallies - early, total: d.totalPoints - early };
};

function rallyRate(period: TrendPeriod, bands: readonly RallyBand[], label: string) {
  const read = ({ stats }: TrendSummary) => bands.reduce<Sample>((sum, band) => {
    const row = stats.details.rallies[band];
    return { count: sum.count + row.won, total: sum.total + row.won + row.lost };
  }, { total: 0, count: 0 });
  return evidence(period, { read }, rallyCoverage, label);
}

const lengths = [
  ['short', '3–4 shots', ['under-5']],
  ['normal', '5–10 shots', ['5-10']],
  ['long', '11+ shots', ['11-15', '16-20', '21-plus']],
] as const;
const rallyNote = 'The 11+ group combines all rallies over ten shots. Coverage excludes known one- and two-shot endings. Unknown lengths stay out of win rates.';

export function rallyInsights(period: TrendPeriod, prior: TrendPeriod | null) {
  const cards: Insight[] = [];
  const short = rallyRate(period, lengths[0][2], lengths[0][1]);
  const long = rallyRate(period, lengths[2][2], lengths[2][1]);
  if (sufficient(short) && sufficient(long) && pairedGap(short, long, 12)) {
    const better = long.rate > short.rate ? 'long' : 'short';
    cards.push({
      id: 'rally-gap', area: 'Rally length', group: 'pattern', title: `Higher win rate in ${better} rallies`,
      recent: short, comparison: long, coverageLabel: 'Rally length',
      observation: `Won ${rateLabel(short.rate)} of rallies lasting 3–4 shots and ${rateLabel(long.rate)} of rallies lasting 11 shots or more.`,
      question: 'What changes in the way points are played when a rally gets longer?',
      explanation: `The gap was ${Math.abs(short.rate - long.rate).toFixed(1)} percentage points. We highlight gaps of 12 points or more. ${rallyNote}`,
    });
  }
  const compared = cards.length > 0;
  for (const [id, label, bands] of lengths) {
    const recent = rallyRate(period, bands, 'Recent');
    if (!sufficient(recent)) continue;
    const before = prior && rallyRate(prior, bands, 'Previous');
    const change = before && sufficient(before) && changed(recent, before, 8);
    const strong = recent.rate >= 60;
    const base = {
      id: `rally-${id}`, area: 'Rally length', title: `Rallies of ${label}`, recent, coverageLabel: 'Rally length',
      question: id === 'short' ? 'Which patterns could we practise for the first few shots after the serve?'
        : 'How does the player decide when to stay patient and when to attack?',
    } as const;
    if (change) {
      const up = recent.rate > before.rate;
      cards.push({
        ...base, comparison: before, trend: true, group: up ? 'improving' : 'focus',
        observation: `The share of these rallies won ${up ? 'rose' : 'fell'} from ${rateLabel(before.rate)} to ${rateLabel(recent.rate)}.`,
        explanation: `We highlight changes of at least eight percentage points. ${rallyNote}`,
      });
    } else if ((!compared || id === 'normal') && (strong || recent.rate <= 40)
      && recurring(recent, r => strong ? r > 50 : r < 50)) {
      cards.push({
        ...base, group: strong ? 'strength' : 'focus',
        observation: `Won ${recent.count} of ${recent.total} rallies lasting ${label} (${rateLabel(recent.rate)}).`,
        explanation: `We highlight win rates of at least 60% or at most 40%. ${rallyNote}`,
      });
    }
  }
  return cards;
}
